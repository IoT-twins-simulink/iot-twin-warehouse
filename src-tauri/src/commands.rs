//! 前端可调用的 Tauri command
//!
//! 所有命令都是同步 fn：耗时任务交给 async_runtime / 独立线程，
//! 命令立即返回，避免阻塞 WebView 主线程与 3D 渲染。

use crate::state::{self, AppState};
use crate::{serial, websocket};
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

/// 另存为：前端经 dialog 插件选好路径后写入
#[tauri::command]
pub fn save_log_as(path: String, text: String) -> Result<(), String> {
    if let Some(parent) = std::path::Path::new(&path).parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    std::fs::write(&path, text).map_err(|e| e.to_string())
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
