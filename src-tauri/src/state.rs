//! 全局状态与「打印」中枢
//!
//! 每条数据都会经过 push_log()，同时完成四件事：
//!   1. println! 打印到启动终端
//!   2. 追加写入 <app_data_dir>/iot_data.log
//!   3. 存入 2000 条环形缓冲，供前端 poll_logs 增量拉取（防止事件丢失）
//!   4. 通过 iot://log 事件实时推送到 WebView

use serde::Serialize;
use std::collections::VecDeque;
use std::fs::File;
use std::io::Write;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::{mpsc, oneshot};

pub const EVENT_LOG: &str = "iot://log";
pub const EVENT_STATUS: &str = "iot://status";
const MAX_LOGS: usize = 2000;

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
    pub serial_connected: bool,
    pub ws_url: String,
    pub serial_port: String,
    pub log_path: String,
}

#[derive(Default)]
pub struct AppState {
    pub logs: Mutex<VecDeque<LogEntry>>,
    next_id: AtomicU64,
    pub ws_connected: AtomicBool,
    pub serial_connected: AtomicBool,
    pub ws_url: Mutex<String>,
    pub serial_port: Mutex<String>,
    pub log_path: Mutex<String>,
    pub log_file: Mutex<Option<File>>,
    /// 任务代号：避免旧任务退出时误清新任务的句柄
    pub ws_gen: AtomicU64,
    pub serial_gen: AtomicU64,
    pub ws_stop: Mutex<Option<oneshot::Sender<()>>>,
    pub ws_tx: Mutex<Option<mpsc::UnboundedSender<String>>>,
    pub serial_stop: Mutex<Option<std::sync::mpsc::Sender<()>>>,
    pub serial_tx: Mutex<Option<std::sync::mpsc::Sender<String>>>,
}

impl AppState {
    pub fn status(&self) -> IotStatus {
        IotStatus {
            ws_connected: self.ws_connected.load(Ordering::SeqCst),
            serial_connected: self.serial_connected.load(Ordering::SeqCst),
            ws_url: self.ws_url.lock().map(|s| s.clone()).unwrap_or_default(),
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
    match std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
    {
        Ok(file) => {
            if let Ok(mut guard) = state.log_file.lock() {
                *guard = Some(file);
            }
            if let Ok(mut guard) = state.log_path.lock() {
                *guard = path.to_string_lossy().to_string();
            }
        }
        Err(e) => eprintln!("[IOT] 无法创建日志文件：{}", e),
    }
}

/// 统一日志入口：终端打印 + 落盘 + 缓冲 + 事件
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

    // 2) 落盘
    if let Ok(mut guard) = state.log_file.lock() {
        if let Some(file) = guard.as_mut() {
            let _ = writeln!(file, "[{}][{}][{}] {}", ts, source, direction, text);
            let _ = file.flush();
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

    // 5) 告警遥测（JSON 含 alarm 字段）→ 系统通知，演示时不用盯着面板也有感知
    if direction == "RX" && text.contains("alarm") {
        use tauri_plugin_notification::NotificationExt;
        let body: String = text.chars().take(120).collect();
        let _ = app
            .notification()
            .builder()
            .title("IoT 告警 · 智慧仓储中心")
            .body(format!("[{}] {}", source, body))
            .show();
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
