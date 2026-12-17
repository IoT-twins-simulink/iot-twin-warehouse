//! 全局状态与「打印」中枢
//!
//! 每条数据都会经过 push_log()，同时完成：
//!   1. println! 打印到启动终端
//!   2. 追加写入 <app_data_dir>/iot_data.log（超过 5 MB 自动轮转，保留 3 份）
//!   3. 存入 2000 条环形缓冲，供前端 poll_logs 增量拉取（防止事件丢失）
//!   4. 通过 iot://log 事件实时推送到 WebView
//!   5. 交给告警规则引擎（alerts.rs）与历史库（history.rs）

use serde::Serialize;
use std::collections::VecDeque;
use std::fs::File;
use std::io::Write;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager};

pub const EVENT_LOG: &str = "iot://log";
pub const EVENT_STATUS: &str = "iot://status";
pub const EVENT_ALERT: &str = "iot://alert";

const MAX_LOGS: usize = 2000;
const MAX_ALERTS: usize = 200;
/// 单个日志文件上限 5 MB
const LOG_MAX_BYTES: u64 = 5 * 1024 * 1024;
/// 轮转保留份数：iot_data.1.log ~ iot_data.3.log
const LOG_KEEP: usize = 3;

#[derive(Clone, Serialize)]
pub struct LogEntry {
    pub id: u64,
    pub ts: String,
    pub source: String,
    pub direction: String,
    pub text: String,
}

#[derive(Clone, Serialize)]
pub struct IotStatus {
    pub ws_connected: bool,
    pub tcp_connected: bool,
    pub serial_connected: bool,
    pub ws_url: String,
    pub tcp_addr: String,
    pub serial_port: String,
    pub log_path: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AlertEntry {
    pub id: u64,
    #[serde(default)]
    pub rule_id: String,
    pub ts: String,
    pub level: String,
    pub device: String,
    pub zone: String,
    pub metric: String,
    pub value: Option<f64>,
    pub message: String,
    #[serde(default)]
    pub action: String,
    #[serde(default)]
    pub acked: bool,
}

#[derive(Default)]
pub struct AppState {
    pub logs: Mutex<VecDeque<LogEntry>>,
    next_id: AtomicU64,
    next_alert_id: AtomicU64,

    pub ws_connected: AtomicBool,
    pub tcp_connected: AtomicBool,
    pub serial_connected: AtomicBool,

    pub ws_url: Mutex<String>,
    pub tcp_addr: Mutex<String>,
    pub serial_port: Mutex<String>,
    pub log_path: Mutex<String>,
    pub log_file: Mutex<Option<File>>,
    pub log_size: Mutex<u64>,

    /// 任务运行标志：stop() 置 false，后台循环据此退出 / 停止重连
    pub ws_run: AtomicBool,
    pub tcp_run: AtomicBool,
    pub serial_run: AtomicBool,

    /// 任务代号：避免旧任务退出时误清新任务的句柄
    pub ws_gen: AtomicU64,
    pub tcp_gen: AtomicU64,
    pub serial_gen: AtomicU64,

    pub ws_tx: Mutex<Option<tokio::sync::mpsc::UnboundedSender<String>>>,
    pub tcp_tx: Mutex<Option<tokio::sync::mpsc::UnboundedSender<String>>>,
    pub serial_tx: Mutex<Option<std::sync::mpsc::Sender<String>>>,

    pub alerts: Mutex<VecDeque<AlertEntry>>,
}

impl AppState {
    pub fn status(&self) -> IotStatus {
        IotStatus {
            ws_connected: self.ws_connected.load(Ordering::SeqCst),
            tcp_connected: self.tcp_connected.load(Ordering::SeqCst),
            serial_connected: self.serial_connected.load(Ordering::SeqCst),
            ws_url: self.ws_url.lock().map(|s| s.clone()).unwrap_or_default(),
            tcp_addr: self.tcp_addr.lock().map(|s| s.clone()).unwrap_or_default(),
            serial_port: self.serial_port.lock().map(|s| s.clone()).unwrap_or_default(),
            log_path: self.log_path.lock().map(|s| s.clone()).unwrap_or_default(),
        }
    }

    pub fn logs_since(&self, since: u64) -> Vec<LogEntry> {
        match self.logs.lock() {
            Ok(q) => q.iter().filter(|e| e.id > since).cloned().collect(),
            Err(_) => Vec::new(),
        }
    }

    pub fn alerts_recent(&self, limit: usize) -> Vec<AlertEntry> {
        match self.alerts.lock() {
            Ok(q) => q.iter().rev().take(limit).cloned().collect(),
            Err(_) => Vec::new(),
        }
    }

    pub fn clear_alerts(&self) {
        if let Ok(mut q) = self.alerts.lock() {
            q.clear();
        }
    }

    pub fn ack_alert(&self, id: u64) -> bool {
        if let Ok(mut q) = self.alerts.lock() {
            for item in q.iter_mut() {
                if item.id == id {
                    item.acked = true;
                    return true;
                }
            }
        }
        false
    }

    pub fn push_alert(&self, mut alert: AlertEntry) -> AlertEntry {
        alert.id = self.next_alert_id.fetch_add(1, Ordering::SeqCst) + 1;
        if let Ok(mut q) = self.alerts.lock() {
            q.push_back(alert.clone());
            while q.len() > MAX_ALERTS {
                q.pop_front();
            }
        }
        alert
    }
}

/* ---------------- 日志文件：打开 + 轮转 ---------------- */

fn open_log_file(path: &std::path::Path) -> Option<File> {
    match std::fs::OpenOptions::new().create(true).append(true).open(path) {
        Ok(f) => Some(f),
        Err(e) => {
            eprintln!("[IOT] 无法打开日志文件：{}", e);
            None
        }
    }
}

fn rotate_logs(path: &std::path::Path, state: &Arc<AppState>) {
    // 先释放当前句柄，Windows 下才允许改名
    if let Ok(mut guard) = state.log_file.lock() {
        *guard = None;
    }
    let dir = path.parent().unwrap_or(std::path::Path::new("."));
    let target = |i: usize| dir.join(format!("iot_data.{}.log", i));

    for i in (1..=LOG_KEEP).rev() {
        let dst = target(i);
        if dst.exists() {
            if i == LOG_KEEP {
                let _ = std::fs::remove_file(&dst);
            } else {
                let _ = std::fs::rename(&dst, target(i + 1));
            }
        }
    }
    let _ = std::fs::rename(path, target(1));

    let file = open_log_file(path);
    let size = std::fs::metadata(path).map(|m| m.len()).unwrap_or(0);
    if let Ok(mut guard) = state.log_file.lock() {
        *guard = file;
    }
    if let Ok(mut guard) = state.log_size.lock() {
        *guard = size;
    }
}

/// 初始化日志文件（应用数据目录下的 iot_data.log）
pub fn init_log_file(app: &AppHandle, state: &Arc<AppState>) {
    let dir = match app.path().app_data_dir() {
        Ok(d) => d,
        Err(e) => {
            eprintln!("[IOT] 无法解析应用数据目录：{}", e);
            return;
        }
    };
    if let Err(e) = std::fs::create_dir_all(&dir) {
        eprintln!("[IOT] 无法创建日志目录：{}", e);
        return;
    }
    let path = dir.join("iot_data.log");
    if let Some(file) = open_log_file(&path) {
        let size = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
        if let Ok(mut guard) = state.log_file.lock() {
            *guard = Some(file);
        }
        if let Ok(mut guard) = state.log_size.lock() {
            *guard = size;
        }
        if let Ok(mut guard) = state.log_path.lock() {
            *guard = path.to_string_lossy().to_string();
        }
    }
}

/* ---------------- 打印中枢 ---------------- */

fn is_data_source(source: &str) -> bool {
    matches!(source, "WS" | "TCP" | "SERIAL" | "DEMO")
}

/// 统一日志入口：终端打印 + 落盘（含轮转）+ 缓冲 + 事件 + 告警/历史
pub fn push_log(
    app: &AppHandle,
    state: &Arc<AppState>,
    source: &str,
    direction: &str,
    text: impl Into<String>,
) {
    let text = text.into();
    let ts = chrono::Local::now().format("%H:%M:%S%.3f").to_string();
    let id = state.next_id.fetch_add(1, Ordering::SeqCst) + 1;

    // 1) 终端打印
    println!("[{}][{}][{}] {}", ts, source, direction, text);

    // 2) 落盘（先按大小轮转）
    let need_rotate = state
        .log_size
        .lock()
        .map(|s| *s >= LOG_MAX_BYTES)
        .unwrap_or(false);
    if need_rotate {
        let path = state
            .log_path
            .lock()
            .map(|s| std::path::PathBuf::from(s.clone()))
            .unwrap_or_default();
        if !path.as_os_str().is_empty() {
            rotate_logs(&path, state);
        }
    }
    let line = format!("[{}][{}][{}] {}\n", ts, source, direction, text);
    if let Ok(mut guard) = state.log_file.lock() {
        if let Some(file) = guard.as_mut() {
            let _ = file.write_all(line.as_bytes());
            let _ = file.flush();
            if let Ok(mut size) = state.log_size.lock() {
                *size += line.len() as u64;
            }
        }
    }

    // 3) 环形缓冲
    if let Ok(mut q) = state.logs.lock() {
        q.push_back(LogEntry {
            id,
            ts: ts.clone(),
            source: source.to_string(),
            direction: direction.to_string(),
            text: text.clone(),
        });
        while q.len() > MAX_LOGS {
            q.pop_front();
        }
    }

    // 4) 实时事件
    let _ = app.emit(
        EVENT_LOG,
        LogEntry {
            id,
            ts,
            source: source.to_string(),
            direction: direction.to_string(),
            text: text.clone(),
        },
    );

    // 5) 数据帧 → 告警规则 + 历史库
    if direction == "RX" && is_data_source(source) {
        crate::alerts::evaluate(app, state, &text);
        crate::history::record(&text);
    }
}

pub fn emit_status(app: &AppHandle, state: &Arc<AppState>) {
    let _ = app.emit(EVENT_STATUS, state.status());
}

/// 二进制数据转 HEX 预览（最多 96 字节）
pub fn hex(bytes: &[u8]) -> String {
    let n = bytes.len().min(96);
    let mut out = String::with_capacity(n * 3);
    for b in &bytes[..n] {
        out.push_str(&format!("{:02X} ", b));
    }
    if bytes.len() > n {
        out.push('…');
    }
    out.trim_end().to_string()
}
