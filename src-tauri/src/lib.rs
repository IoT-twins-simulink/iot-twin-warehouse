//! 智慧仓储中心 · Tauri / Rust 后端（V4.0）
//!
//! 前端：仓库根目录的 Vite + Vue 3 工程（dev 走 devUrl，build 产物 ../dist 嵌入二进制）
//!
//! - `state.rs`     : 全局状态、日志环形缓冲、终端打印 + 落盘 + 事件推送 + 告警通知
//! - `websocket.rs` : WebSocket 客户端（ws:// 与 wss://）
//! - `serial.rs`    : 本地串口枚举 / 打开 / 读取 / 写入
//! - `commands.rs`  : 暴露给前端的 Tauri command
//! - `tray.rs`      : 系统托盘（显示/隐藏、打开日志、开机自启、退出）
//!
//! 官方插件：single-instance / window-state / dialog / notification / autostart / opener
//!
//! 数据流向：设备 → Rust（println! + iot_data.log）→ `iot://log` 事件 / `poll_logs` → Vue 控制台 + console.log

mod commands;
mod serial;
mod state;
mod tray;
mod websocket;

use std::sync::Arc;

pub fn run() {
    let shared = Arc::new(state::AppState::default());
    let setup_state = shared.clone();

    tauri::Builder::default()
        // 二次启动：聚焦已有窗口而不是再开一个
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            use tauri::Manager;
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        // 记忆窗口尺寸 / 位置
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        // 开机自启（Windows 写注册表 Run 键；macOS 用 LaunchAgent）
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_opener::init())
        .manage(shared)
        .setup(move |app| {
            let handle = app.handle().clone();
            state::init_log_file(&handle, &setup_state);
            state::push_log(
                &handle,
                &setup_state,
                "SYS",
                "INFO",
                "Tauri / Rust 后端已启动 · 等待 WebSocket 与本地串口数据",
            );
            state::emit_status(&handle, &setup_state);
            tray::build(&handle)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::iot_status,
            commands::poll_logs,
            commands::log_path,
            commands::save_log,
            commands::save_log_as,
            commands::open_log_dir,
            commands::set_autostart,
            commands::autostart_enabled,
            commands::inject_demo,
            commands::ws_connect,
            commands::ws_disconnect,
            commands::ws_send,
            commands::serial_list,
            commands::serial_open,
            commands::serial_close,
            commands::serial_write
        ])
        .run(tauri::generate_context!())
        .expect("启动 Tauri 应用失败");
}
