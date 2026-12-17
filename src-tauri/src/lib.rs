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

mod alerts;
mod commands;
mod history;
mod serial;
mod state;
mod tcp;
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
            history::init(&handle);
            state::push_log(
                &handle,
                &setup_state,
                "SYS",
                "INFO",
                "Tauri / Rust 后端已启动 · 等待 WebSocket 与本地串口数据",
            );
            state::emit_status(&handle, &setup_state);
            tray::build(&handle)?;

            /* 无人值守 / 演示环境：启动即自动连接（也可用于 CI 端到端测试）
             *   IOT_TCP_ADDR=127.0.0.1:8000
             *   IOT_WS_URL=ws://127.0.0.1:9001
             *   IOT_SERIAL_PORT=COM3  IOT_SERIAL_BAUD=115200 */
            if let Ok(addr) = std::env::var("IOT_TCP_ADDR") {
                let addr = addr.trim().to_string();
                if !addr.is_empty() {
                    let _ = tcp::start(handle.clone(), setup_state.clone(), addr);
                }
            }
            if let Ok(url) = std::env::var("IOT_WS_URL") {
                let url = url.trim().to_string();
                if !url.is_empty() {
                    let _ = websocket::start(handle.clone(), setup_state.clone(), url);
                }
            }
            if let Ok(port) = std::env::var("IOT_SERIAL_PORT") {
                let port = port.trim().to_string();
                if !port.is_empty() {
                    let baud = std::env::var("IOT_SERIAL_BAUD")
                        .ok()
                        .and_then(|s| s.parse::<u32>().ok())
                        .unwrap_or(115200);
                    let _ = serial::start(handle.clone(), setup_state.clone(), port, baud);
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::iot_status,
            commands::poll_logs,
            commands::log_path,
            commands::save_log,
            commands::save_log_as,
            commands::save_text_file,
            commands::open_log_dir,
            commands::set_autostart,
            commands::autostart_enabled,
            commands::inject_demo,
            commands::ws_connect,
            commands::ws_disconnect,
            commands::ws_send,
            commands::tcp_connect,
            commands::tcp_disconnect,
            commands::tcp_send,
            commands::serial_list,
            commands::serial_open,
            commands::serial_close,
            commands::serial_write,
            commands::alerts_recent,
            commands::alerts_reset,
            commands::alerts_rules_get,
            commands::alerts_rules_set,
            commands::alerts_ack,
            commands::history_query,
            commands::history_recent,
            commands::history_stats,
            commands::history_export,
            commands::history_clear
        ])
        // 关闭窗口 = 最小化到托盘；真正退出走托盘菜单「退出程序」
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("启动 Tauri 应用失败");
}
