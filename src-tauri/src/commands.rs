//! 前端可调用的 Tauri command
//!
//! 所有命令都是同步 fn：耗时任务交给 async_runtime / 独立线程，
//! 命令立即返回，避免阻塞 WebView 主线程与 3D 渲染。

use crate::state::{self, AppState};
use crate::{alerts, history, serial, tcp, websocket};
use std::sync::Arc;
use tauri::{AppHandle, Manager, State};

#[tauri::command]
pub fn iot_status(state: State<'_, Arc<AppState>>) -> state::IotStatus {
    state.status()
}

/// 增量拉取日志：前端传上一次收到的最大 id，天然去重
#[tauri::command]
pub fn poll_logs(since: u64, state: State<'_, Arc<AppState>>) -> Vec<state::LogEntry> {
    state.logs_since(since)
}

#[tauri::command]
pub fn log_path(state: State<'_, Arc<AppState>>) -> String {
    state
        .log_path
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default()
}

/// 把当前日志导出成带时间戳的 .log 文件（应用数据目录），返回绝对路径
#[tauri::command]
pub fn save_log(text: String, app: AppHandle) -> Result<String, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let name = format!(
        "iot_export_{}.log",
        chrono::Local::now().format("%Y%m%d_%H%M%S")
    );
    let path = dir.join(name);
    std::fs::write(&path, text).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().to_string())
}

/// 另存为：前端经 dialog 插件选好路径后写入（仅允许 .log / .txt 绝对路径）
#[tauri::command]
pub fn save_log_as(path: String, text: String) -> Result<(), String> {
    let p = std::path::Path::new(&path);
    let ext = p
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();
    if ext != "log" && ext != "txt" {
        return Err("只允许导出 .log / .txt 文件".into());
    }
    if !p.is_absolute() {
        return Err("导出路径必须是绝对路径".into());
    }
    if text.len() > 50 * 1024 * 1024 {
        return Err("日志内容超过 50 MB，请先清空再导出".into());
    }
    if let Some(parent) = p.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    std::fs::write(p, text).map_err(|e| e.to_string())
}

/// 通用文本保存（部署方案 JSON / CSV 等），只允许白名单扩展名
#[tauri::command]
pub fn save_text_file(path: String, text: String) -> Result<(), String> {
    let p = std::path::Path::new(&path);
    let ext = p
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();
    if !matches!(ext.as_str(), "log" | "txt" | "json" | "csv") {
        return Err("只允许保存 .log / .txt / .json / .csv 文件".into());
    }
    if !p.is_absolute() {
        return Err("保存路径必须是绝对路径".into());
    }
    if text.len() > 20 * 1024 * 1024 {
        return Err("文件内容超过 20 MB".into());
    }
    if let Some(parent) = p.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    std::fs::write(p, text).map_err(|e| e.to_string())
}

/// 在系统文件管理器中定位日志文件
#[tauri::command]
pub fn open_log_dir(app: AppHandle, state: State<'_, Arc<AppState>>) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let path = state
        .log_path
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default();
    if path.is_empty() {
        return Err("日志文件尚未初始化".into());
    }
    app.opener().reveal_item_in_dir(&path).map_err(|e| e.to_string())
}

/// 开 / 关开机自启
#[tauri::command]
pub fn set_autostart(enabled: bool, app: AppHandle) -> Result<(), String> {
    use tauri_plugin_autostart::ManagerExt;
    let launcher = app.autolaunch();
    if enabled {
        launcher.enable().map_err(|e| e.to_string())
    } else {
        launcher.disable().map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn autostart_enabled(app: AppHandle) -> Result<bool, String> {
    use tauri_plugin_autostart::ManagerExt;
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}

/// 注入一条示例数据，用来验证「接收 → 打印」整条链路
#[tauri::command]
pub fn inject_demo(text: String, app: AppHandle, state: State<'_, Arc<AppState>>) {
    let st = (*state).clone();
    state::push_log(&app, &st, "DEMO", "RX", text);
}

#[tauri::command]
pub fn ws_connect(
    url: String,
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<(), String> {
    let st = (*state).clone();
    websocket::start(app, st, url)
}

#[tauri::command]
pub fn ws_disconnect(app: AppHandle, state: State<'_, Arc<AppState>>) {
    let st = (*state).clone();
    websocket::stop(&app, &st, true);
}

#[tauri::command]
pub fn ws_send(
    text: String,
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<(), String> {
    let st = (*state).clone();
    websocket::send(&app, &st, text)
}

#[tauri::command]
pub fn tcp_connect(
    addr: String,
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<(), String> {
    let st = (*state).clone();
    tcp::start(app, st, addr)
}

#[tauri::command]
pub fn tcp_disconnect(app: AppHandle, state: State<'_, Arc<AppState>>) {
    let st = (*state).clone();
    tcp::stop(&app, &st, true);
}

#[tauri::command]
pub fn tcp_send(
    text: String,
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<(), String> {
    let st = (*state).clone();
    tcp::send(&app, &st, text)
}

#[tauri::command]
pub fn serial_list() -> Result<Vec<serial::PortInfo>, String> {
    serial::list_ports()
}

#[tauri::command]
pub fn serial_open(
    port: String,
    baud: u32,
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<(), String> {
    let st = (*state).clone();
    serial::start(app, st, port, baud)
}

#[tauri::command]
pub fn serial_close(app: AppHandle, state: State<'_, Arc<AppState>>) {
    let st = (*state).clone();
    serial::stop(&app, &st, true);
}

#[tauri::command]
pub fn serial_write(
    data: String,
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<(), String> {
    let st = (*state).clone();
    serial::write(&app, &st, data)
}

/* ---------------- 告警 ---------------- */

#[tauri::command]
pub fn alerts_recent(limit: usize, state: State<'_, Arc<AppState>>) -> Vec<state::AlertEntry> {
    state.alerts_recent(limit)
}

#[tauri::command]
pub fn alerts_reset(state: State<'_, Arc<AppState>>) {
    alerts::reset();
    state.clear_alerts();
}

#[tauri::command]
pub fn alerts_rules_get() -> Vec<alerts::AlertRule> {
    alerts::get_rules()
}

#[tauri::command]
pub fn alerts_rules_set(rules: Vec<alerts::AlertRule>) {
    alerts::set_rules(rules);
}

#[tauri::command]
pub fn alerts_ack(id: u64, state: State<'_, Arc<AppState>>) -> bool {
    let st = (*state).clone();
    alerts::ack_alert(&st, id)
}

/* ---------------- 历史数据 ---------------- */

#[tauri::command]
pub fn history_query(metric: String, minutes: u32, limit: u32) -> Vec<history::HistoryPoint> {
    history::query(&metric, minutes, limit)
}

#[tauri::command]
pub fn history_recent(limit: u32) -> Vec<history::HistoryRow> {
    history::recent(limit)
}

#[tauri::command]
pub fn history_stats(metric: String, minutes: u32) -> history::HistoryStats {
    history::stats(&metric, minutes)
}

#[tauri::command]
pub fn history_export(path: String, minutes: u32) -> Result<usize, String> {
    history::export_csv(&path, minutes)
}

#[tauri::command]
pub fn history_clear() {
    history::clear();
}
