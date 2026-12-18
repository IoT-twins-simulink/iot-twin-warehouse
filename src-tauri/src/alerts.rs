//! V6.0 动态告警与联动规则引擎（12 条规则 + 热更新 + 确认处置 + 单测覆盖）

use crate::history::canonical_metric;
use crate::state::{self, AlertEntry, AppState};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AlertRule {
    pub id: String,
    pub name: String,
    pub metric: String,
    pub label: String,
    pub level: String,
    pub zone: String,
    pub action: String,
    pub min: Option<f64>,
    pub max: Option<f64>,
    pub enabled: bool,
    pub hold_ms: u64,
    pub cooldown_ms: u64,
    #[serde(default)]
    pub trigger_count: u64,
}

#[derive(Clone, Debug)]
pub struct RuleState {
    pub since: Instant,
    pub last_emit: Option<Instant>,
}

#[derive(Clone, Debug)]
pub struct AlertDraft {
    pub rule_id: String,
    pub device: String,
    pub zone: String,
    pub metric: String,
    pub value: Option<f64>,
    pub level: String,
    pub message: String,
    pub action: String,
}

static RULE_STATE: OnceLock<Mutex<HashMap<String, RuleState>>> = OnceLock::new();
static RULES_STORE: OnceLock<Mutex<Vec<AlertRule>>> = OnceLock::new();

fn states() -> &'static Mutex<HashMap<String, RuleState>> {
    RULE_STATE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn default_rules() -> Vec<AlertRule> {
    let r = |id: &str, name: &str, metric: &str, label: &str, min: Option<f64>, max: Option<f64>, level: &str, zone: &str, action: &str, hold_ms: u64| AlertRule {
        id: id.into(),
        name: name.into(),
        metric: metric.into(),
        label: label.into(),
        level: level.into(),
        zone: zone.into(),
        action: action.into(),
        min,
        max,
        enabled: true,
        hold_ms,
        cooldown_ms: 30_000,
        trigger_count: 0,
    };
    vec![
        r("R01", "A区高温排风", "temp", "库区温度", Some(0.0), Some(30.0), "P1", "A", "启动排风扇与新风降温", 3000),
        r("R02", "B区冷链超温闭环", "cold", "冷链温度", Some(2.0), Some(8.0), "P0", "B", "关闭冷库平移门 + 加密制冷", 3000),
        r("R03", "A区湿度越限调节", "humidity", "库内湿度", Some(20.0), Some(80.0), "P2", "A", "联动加湿/除湿机组", 3000),
        r("R04", "F区烟雾火警联动", "smoke", "烟雾浓度", None, Some(1.0), "P0", "F", "声光爆闪 + 喷淋启动 + 门禁应急全开", 0),
        r("R05", "火焰探测应急", "flame", "火焰信号", None, Some(1.0), "P0", "F", "紧急消防喷淋 + 产线急停", 0),
        r("R06", "燃气/LPG 泄漏排烟", "gas", "可燃气体", None, Some(50.0), "P0", "F", "排烟天窗与强排风机全速启动", 0),
        r("R07", "D区非法刷卡锁定", "access_fail", "异常刷卡", None, Some(3.0), "P1", "D", "电磁锁锁定 + 蜂鸣声光告警", 0),
        r("R08", "紧急疏散门禁全开", "emergency", "疏散指令", None, Some(1.0), "P0", "D", "全区自动门与摆臂闸机强制常开", 0),
        r("R09", "PM2.5 超标净化", "pm25", "PM2.5", None, Some(75.0), "P1", "A", "空气净化与新风系统提速", 3000),
        r("R10", "CO2 浓度超标换气", "co2", "CO2 浓度", None, Some(1000.0), "P1", "A", "联动顶棚排风换气", 3000),
        r("R11", "冷链低温防冻保护", "cold_low", "冷链防冻", Some(2.0), None, "P1", "B", "启动冷库辅助加热防冻", 3000),
        r("R12", "液位异常联动", "level", "液位", Some(10.0), Some(90.0), "P2", "P", "水泵启停与液位保护联动", 3000),
    ]
}

fn rules_store() -> &'static Mutex<Vec<AlertRule>> {
    RULES_STORE.get_or_init(|| Mutex::new(default_rules()))
}

pub fn get_rules() -> Vec<AlertRule> {
    rules_store().lock().map(|g| g.clone()).unwrap_or_else(|_| default_rules())
}

pub fn set_rules(next: Vec<AlertRule>) {
    if let Ok(mut g) = rules_store().lock() {
        let counts: HashMap<String, u64> = g.iter().map(|r| (r.id.clone(), r.trigger_count)).collect();
        *g = next
            .into_iter()
            .map(|mut r| {
                if r.trigger_count == 0 {
                    if let Some(c) = counts.get(&r.id) {
                        r.trigger_count = *c;
                    }
                }
                r
            })
            .collect();
    }
}

pub fn ack_alert(st: &Arc<AppState>, id: u64) -> bool {
    st.ack_alert(id)
}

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

fn should_fire_in_map(
    map: &mut HashMap<String, RuleState>,
    key: &str,
    breach: bool,
    now: Instant,
    hold: Duration,
    cooldown: Duration,
) -> bool {
    if !breach {
        map.remove(key);
        return false;
    }
    let entry = map.entry(key.to_string()).or_insert(RuleState { since: now, last_emit: None });
    if now.duration_since(entry.since) < hold {
        return false;
    }
    match entry.last_emit {
        Some(last) if now.duration_since(last) < cooldown => false,
        _ => {
            entry.last_emit = Some(now);
            true
        }
    }
}

fn extract_metric(v: &Value, target: &str) -> Option<f64> {
    let obj = v.as_object()?;
    for (k, val) in obj {
        if canonical_metric(k) == target {
            if let Some(n) = num(val) {
                if n.is_finite() {
                    return Some(n);
                }
            }
        }
    }
    None
}

/// 纯函数规则评估：与 Tauri AppHandle 解耦，方便单元/集成测试直接驱动
pub fn evaluate_rules_pure(
    rules: &mut [AlertRule],
    state_map: &mut HashMap<String, RuleState>,
    v: &Value,
    now: Instant,
) -> Vec<AlertDraft> {
    let mut drafts = Vec::new();
    if !v.is_object() {
        return drafts;
    }
    let device = str_of(v, &["device", "dev", "deviceId", "id"]);
    let zone = str_of(v, &["zone", "area", "zoneId"]);

    for rule in rules.iter_mut() {
        if !rule.enabled {
            continue;
        }
        let lookup = if rule.metric == "cold_low" { "cold" } else { rule.metric.as_str() };
        let Some(val) = extract_metric(v, lookup) else { continue };
        let hold = Duration::from_millis(rule.hold_ms);
        let cooldown = Duration::from_millis(rule.cooldown_ms);
        let z_eff = if zone.is_empty() { rule.zone.clone() } else { zone.clone() };
        let dev_eff = if device.is_empty() { format!("{}-NODE", rule.zone) } else { device.clone() };

        let high_key = format!("{}|{}|{}|high", device, rule.id, rule.metric);
        let low_key = format!("{}|{}|{}|low", device, rule.id, rule.metric);

        if let Some(max) = rule.max {
            if val > max {
                if should_fire_in_map(state_map, &high_key, true, now, hold, cooldown) {
                    rule.trigger_count = rule.trigger_count.saturating_add(1);
                    drafts.push(AlertDraft {
                        rule_id: rule.id.clone(),
                        device: dev_eff,
                        zone: z_eff,
                        metric: lookup.to_string(),
                        value: Some(val),
                        level: rule.level.clone(),
                        message: format!("{} 超过上限 {}（当前 {}）", rule.label, fmt_value(Some(max)), fmt_value(Some(val))),
                        action: rule.action.clone(),
                    });
                }
                state_map.remove(&low_key);
                continue;
            }
        }
        if let Some(min) = rule.min {
            if val < min {
                if should_fire_in_map(state_map, &low_key, true, now, hold, cooldown) {
                    rule.trigger_count = rule.trigger_count.saturating_add(1);
                    drafts.push(AlertDraft {
                        rule_id: rule.id.clone(),
                        device: dev_eff,
                        zone: z_eff,
                        metric: lookup.to_string(),
                        value: Some(val),
                        level: rule.level.clone(),
                        message: format!("{} 低于下限 {}（当前 {}）", rule.label, fmt_value(Some(min)), fmt_value(Some(val))),
                        action: rule.action.clone(),
                    });
                }
                state_map.remove(&high_key);
                continue;
            }
        }
        state_map.remove(&high_key);
        state_map.remove(&low_key);
    }

    let alarm = match v.get("alarm") {
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_f64().unwrap_or(0.0) != 0.0,
        Some(Value::String(s)) => {
            let s = s.trim().to_lowercase();
            !s.is_empty() && !matches!(s.as_str(), "0" | "false" | "none" | "normal" | "ok")
        }
        _ => false,
    };
    let status = str_of(v, &["status", "state"]).to_lowercase();
    let status_bad = matches!(status.as_str(), "alarm" | "error" | "fault" | "offline" | "critical");
    if alarm || status_bad {
        let level = match v.get("level").and_then(|x| x.as_str()) {
            Some("P0") => "P0",
            Some("P2") => "P2",
            _ => "P1",
        };
        let msg = str_of(v, &["message", "msg"])
            .if_empty_then(|| if status_bad { format!("设备状态异常：{}", status) } else { "设备主动上报告警".to_string() });
        let key = format!("{}|explicit|{}", device, msg);
        if should_fire_in_map(state_map, &key, true, now, Duration::ZERO, Duration::from_secs(30)) {
            let val = v.get("value").and_then(num);
            let matched = rules.iter().find(|r| !zone.is_empty() && r.zone == zone && r.enabled);
            drafts.push(AlertDraft {
                rule_id: matched.map(|r| r.id.clone()).unwrap_or_else(|| "EXT".into()),
                device: if device.is_empty() { "未知设备".into() } else { device.clone() },
                zone: if zone.is_empty() { matched.map(|r| r.zone.clone()).unwrap_or_default() } else { zone.clone() },
                metric: "alarm".into(),
                value: val,
                level: level.into(),
                message: msg,
                action: matched.map(|r| r.action.clone()).unwrap_or_else(|| "定位核查并确认告警状态".into()),
            });
        }
    } else {
        let key_prefix = format!("{}|explicit|", device);
        state_map.retain(|k, _| !k.starts_with(&key_prefix));
    }

    state_map.retain(|_, s| now.duration_since(s.since) < Duration::from_secs(600));
    drafts
}

fn fire(app: &AppHandle, st: &Arc<AppState>, d: AlertDraft) {
    let ts = chrono::Local::now().format("%H:%M:%S%.3f").to_string();
    let alert = st.push_alert(AlertEntry {
        id: 0,
        rule_id: d.rule_id,
        ts,
        level: d.level.clone(),
        device: d.device.clone(),
        zone: d.zone,
        metric: d.metric.clone(),
        value: d.value,
        message: d.message.clone(),
        action: d.action,
        acked: false,
    });
    let _ = app.emit(state::EVENT_ALERT, alert);

    state::push_log(
        app,
        st,
        "ALERT",
        "WARN",
        format!(
            "[{}] {} · {}={} · {}",
            d.level,
            d.device,
            d.metric,
            fmt_value(d.value),
            d.message
        ),
    );

    if d.level != "P2" {
        use tauri_plugin_notification::NotificationExt;
        let _ = app
            .notification()
            .builder()
            .title(format!("{} 告警 · 智慧数字工厂", d.level))
            .body(format!("{} · {}={} · {}", d.device, d.metric, fmt_value(d.value), d.message))
            .show();
    }
}

pub fn evaluate(app: &AppHandle, st: &Arc<AppState>, text: &str) {
    let Ok(v) = serde_json::from_str::<Value>(text) else { return };
    let now = Instant::now();
    let drafts = {
        let Ok(mut rules) = rules_store().lock() else { return };
        let Ok(mut map) = states().lock() else { return };
        evaluate_rules_pure(&mut rules, &mut map, &v, now)
    };
    for d in drafts {
        fire(app, st, d);
    }
}

pub fn reset() {
    if let Ok(mut map) = states().lock() {
        map.clear();
    }
    if let Ok(mut rules) = rules_store().lock() {
        for r in rules.iter_mut() {
            r.trigger_count = 0;
        }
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

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn hold_duration_prevents_transient_spikes() {
        let mut rules = default_rules();
        let mut map = HashMap::new();
        let t0 = Instant::now();
        let payload = json!({ "device": "TEMP-A01", "zone": "A", "temp": 33.5 });

        let d1 = evaluate_rules_pure(&mut rules, &mut map, &payload, t0);
        assert!(d1.is_empty(), "should not fire immediately at 0s");

        let d2 = evaluate_rules_pure(&mut rules, &mut map, &payload, t0 + Duration::from_secs(2));
        assert!(d2.is_empty(), "should not fire at 2s (<3s hold)");

        let d3 = evaluate_rules_pure(&mut rules, &mut map, &payload, t0 + Duration::from_secs(4));
        assert_eq!(d3.len(), 1);
        assert_eq!(d3[0].rule_id, "R01");
        assert_eq!(d3[0].level, "P1");

        // Within 30s cooldown: must deduplicate
        let d4 = evaluate_rules_pure(&mut rules, &mut map, &payload, t0 + Duration::from_secs(10));
        assert!(d4.is_empty(), "must deduplicate during cooldown");
    }

    #[test]
    fn explicit_alarm_fires_immediately_and_respects_level() {
        let mut rules = default_rules();
        let mut map = HashMap::new();
        let t0 = Instant::now();
        let payload = json!({ "device": "COLD-B01", "zone": "B", "alarm": true, "level": "P0", "message": "冷链异常" });

        let d1 = evaluate_rules_pure(&mut rules, &mut map, &payload, t0);
        assert_eq!(d1.len(), 1);
        assert_eq!(d1[0].level, "P0");
        assert_eq!(d1[0].message, "冷链异常");
    }

    #[test]
    fn disabled_rule_does_not_fire() {
        let mut rules = default_rules();
        rules[0].enabled = false;
        let mut map = HashMap::new();
        let t0 = Instant::now();
        let payload = json!({ "device": "TEMP-A01", "zone": "A", "temp": 35.0 });

        assert!(evaluate_rules_pure(&mut rules, &mut map, &payload, t0).is_empty());
        assert!(evaluate_rules_pure(&mut rules, &mut map, &payload, t0 + Duration::from_secs(5)).is_empty());
    }
}
