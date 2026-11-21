//! 告警规则引擎
//!
//! 对每一帧 JSON 遥测做阈值判断：
//!   · 连续越限 >= 3 秒才触发（避免毛刺）
//!   · 同一 (设备, 指标, 方向) 30 秒内只报一次（去重）
//!   · 分级 P0 / P1 / P2，P0/P1 同时弹系统通知
//!
//! 结果写入 AppState.alerts 环形缓冲，并广播 `iot://alert` 事件。

use crate::state::{self, AlertEntry, AppState};
use serde_json::Value;
use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

const HOLD: Duration = Duration::from_secs(3);
const COOLDOWN: Duration = Duration::from_secs(30);

struct RuleState {
    since: Instant,
    last_emit: Option<Instant>,
}

static RULE_STATE: OnceLock<Mutex<HashMap<String, RuleState>>> = OnceLock::new();

fn states() -> &'static Mutex<HashMap<String, RuleState>> {
    RULE_STATE.get_or_init(|| Mutex::new(HashMap::new()))
}

struct Rule {
    metric: &'static str,
    aliases: &'static [&'static str],
    label: &'static str,
    level: &'static str,
    min: Option<f64>,
    max: Option<f64>,
}

const RULES: &[Rule] = &[
    Rule { metric: "temp", aliases: &["temp", "temperature", "temp_a", "t"], label: "库区温度", level: "P1", min: Some(0.0), max: Some(30.0) },
    Rule { metric: "cold", aliases: &["cold", "temp_b", "cold_temp"], label: "冷链温度", level: "P1", min: Some(2.0), max: Some(8.0) },
    Rule { metric: "humidity", aliases: &["humidity", "hum", "rh"], label: "库内湿度", level: "P2", min: Some(20.0), max: Some(80.0) },
    Rule { metric: "pm25", aliases: &["pm25", "pm2_5", "pm"], label: "PM2.5", level: "P1", min: None, max: Some(75.0) },
    Rule { metric: "co2", aliases: &["co2", "CO2"], label: "CO2 浓度", level: "P1", min: None, max: Some(1000.0) },
    Rule { metric: "level", aliases: &["level", "liquid"], label: "液位", level: "P2", min: Some(10.0), max: Some(90.0) },
];

fn num(v: &Value) -> Option<f64> {
    v.as_f64().or_else(|| v.as_str().and_then(|s| s.parse::<f64>().ok()))
}

fn str_of(v: &Value, keys: &[&str]) -> String {
    for k in keys {
        if let Some(s) = v.get(*k).and_then(|x| x.as_str()) {
            if !s.is_empty() {
                return s.to_string();
            }
        }
    }
    String::new()
}

fn fmt_value(v: Option<f64>) -> String {
    match v {
        Some(n) if n.fract() == 0.0 => format!("{:.0}", n),
        Some(n) => format!("{:.1}", n),
        None => "-".to_string(),
    }
}

/// 判断该键是否应当触发（持续越限 + 冷却）
fn should_fire_with(key: &str, breach: bool, now: Instant, hold: Duration) -> bool {
    let mut map = match states().lock() {
        Ok(m) => m,
        Err(_) => return false,
    };
    if !breach {
        map.remove(key);
        return false;
    }
    let entry = map.entry(key.to_string()).or_insert(RuleState { since: now, last_emit: None });
    if now.duration_since(entry.since) < hold {
        return false;
    }
    match entry.last_emit {
        Some(last) if now.duration_since(last) < COOLDOWN => false,
        _ => {
            entry.last_emit = Some(now);
            true
        }
    }
}

/// 阈值规则：需要连续越限 HOLD 才触发，避免毛刺
fn should_fire(key: &str, breach: bool, now: Instant) -> bool {
    should_fire_with(key, breach, now, HOLD)
}

/// 设备主动上报的告警：立即触发（仍受 30 秒冷却去重）
fn should_fire_now(key: &str, breach: bool, now: Instant) -> bool {
    should_fire_with(key, breach, now, Duration::ZERO)
}

fn fire(
    app: &AppHandle,
    st: &Arc<AppState>,
    device: &str,
    zone: &str,
    metric: &str,
    value: Option<f64>,
    level: &str,
    message: String,
) {
    let ts = chrono::Local::now().format("%H:%M:%S%.3f").to_string();
    let alert = st.push_alert(AlertEntry {
        id: 0,
        ts: ts.clone(),
        level: level.to_string(),
        device: device.to_string(),
        zone: zone.to_string(),
        metric: metric.to_string(),
        value,
        message: message.clone(),
    });
    let _ = app.emit(state::EVENT_ALERT, alert);

    state::push_log(
        app,
        st,
        "ALERT",
        "WARN",
        format!(
            "[{}] {} · {}={} · {}",
            level,
            if device.is_empty() { "未知设备" } else { device },
            metric,
            fmt_value(value),
            message
        ),
    );

    if level != "P2" {
        use tauri_plugin_notification::NotificationExt;
        let _ = app
            .notification()
            .builder()
            .title(format!("{} 告警 · 智慧仓储中心", level))
            .body(format!("{} · {}={} · {}", device, metric, fmt_value(value), message))
            .show();
    }
}

/// 对一帧 JSON 遥测执行规则判断
pub fn evaluate(app: &AppHandle, st: &Arc<AppState>, text: &str) {
    let v: Value = match serde_json::from_str(text) {
        Ok(v) => v,
        Err(_) => return,
    };
    if !v.is_object() {
        return;
    }

    let device = str_of(&v, &["device", "dev", "deviceId", "id"]);
    let zone = str_of(&v, &["zone", "area", "zoneId"]);
    let now = Instant::now();

    /* 1) 数值阈值规则 */
    for rule in RULES {
        let mut found: Option<f64> = None;
        for alias in rule.aliases {
            if let Some(val) = v.get(*alias).and_then(num) {
                found = Some(val);
                break;
            }
        }
        let Some(val) = found else { continue };

        if let Some(max) = rule.max {
            if val > max {
                let key = format!("{}|{}|high", device, rule.metric);
                if should_fire(&key, true, now) {
                    fire(
                        app, st, &device, &zone, rule.metric, Some(val), rule.level,
                        format!("{} 超过上限 {}（当前 {}）", rule.label, fmt_value(Some(max)), fmt_value(Some(val))),
                    );
                }
                continue;
            }
        }
        if let Some(min) = rule.min {
            if val < min {
                let key = format!("{}|{}|low", device, rule.metric);
                if should_fire(&key, true, now) {
                    fire(
                        app, st, &device, &zone, rule.metric, Some(val), rule.level,
                        format!("{} 低于下限 {}（当前 {}）", rule.label, fmt_value(Some(min)), fmt_value(Some(val))),
                    );
                }
                continue;
            }
        }
        /* 正常：清掉两个方向的状态 */
        should_fire(&format!("{}|{}|high", device, rule.metric), false, now);
        should_fire(&format!("{}|{}|low", device, rule.metric), false, now);
    }

    /* 2) 显式告警字段：alarm / status / level */
    let alarm = match v.get("alarm") {
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_f64().unwrap_or(0.0) != 0.0,
        Some(Value::String(s)) => {
            let s = s.trim().to_lowercase();
            !s.is_empty() && !matches!(s.as_str(), "0" | "false" | "none" | "normal" | "ok")
        }
        _ => false,
    };
    let status = str_of(&v, &["status", "state"]).to_lowercase();
    let status_bad = matches!(status.as_str(), "alarm" | "error" | "fault" | "offline" | "critical");
    if alarm || status_bad {
        let level = match v.get("level").and_then(|x| x.as_str()) {
            Some("P0") => "P0",
            Some("P2") => "P2",
            _ => "P1",
        };
        let msg = str_of(&v, &["message", "msg"])
            .if_empty_then(|| if status_bad { format!("设备状态异常：{}", status) } else { "设备主动上报告警".to_string() });
        let key = format!("{}|explicit|{}", device, msg);
        if should_fire_now(&key, true, now) {
            let val = v.get("value").and_then(num);
            fire(app, st, &device, &zone, "alarm", val, level, msg);
        }
    } else {
        let key_prefix = format!("{}|explicit|", device);
        if let Ok(mut map) = states().lock() {
            map.retain(|k, _| !k.starts_with(&key_prefix));
        }
    }

    /* 3) 简单清理：超过 10 分钟未更新的状态丢弃 */
    if let Ok(mut map) = states().lock() {
        map.retain(|_, s| now.duration_since(s.since) < Duration::from_secs(600));
    }
}

/// 清空规则状态（切换演示/实时数据源时调用）
pub fn reset() {
    if let Ok(mut map) = states().lock() {
        map.clear();
    }
}

trait IfEmpty {
    fn if_empty_then(self, f: impl FnOnce() -> String) -> String;
}
impl IfEmpty for String {
    fn if_empty_then(self, f: impl FnOnce() -> String) -> String {
        if self.trim().is_empty() { f() } else { self }
    }
}
