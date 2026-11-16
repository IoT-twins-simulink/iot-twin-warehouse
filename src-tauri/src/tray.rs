//! 系统托盘：显示/隐藏主窗口、在文件管理器中定位日志、开机自启开关、退出
//!
//! 左键单击托盘图标 = 显示 / 隐藏切换；右键弹出菜单。

use crate::state::AppState;
use std::sync::Arc;
use tauri::menu::{CheckMenuItem, Menu, MenuId, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_opener::OpenerExt;

fn toggle_main_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        if w.is_visible().unwrap_or(true) {
            let _ = w.hide();
        } else {
            let _ = w.show();
            let _ = w.set_focus();
        }
    }
}

pub fn build(app: &AppHandle) -> tauri::Result<()> {
    let toggle = MenuItem::with_id(app, MenuId::new("toggle"), "显示 / 隐藏主窗口", true, None::<&str>)?;
    let openlog = MenuItem::with_id(app, MenuId::new("openlog"), "定位日志文件…", true, None::<&str>)?;
    let autostart = CheckMenuItem::with_id(
        app,
        MenuId::new("autostart"),
        "开机自动启动",
        true,
        app.autolaunch().is_enabled().unwrap_or(false),
        None::<&str>,
    )?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, MenuId::new("quit"), "退出程序", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&toggle, &openlog, &autostart, &sep, &quit])?;

    let autostart_item = autostart.clone();
    let mut builder = TrayIconBuilder::with_id("main-tray")
        .tooltip("智慧仓储中心 · 数字孪生")
        .menu(&menu)
        .show_menu_on_left_click(false);
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder
        .on_menu_event(move |app, event| match event.id.as_ref() {
            "toggle" => toggle_main_window(app),
            "openlog" => {
                let state = app.state::<Arc<AppState>>();
                let path = state
                    .log_path
                    .lock()
                    .map(|s| s.clone())
                    .unwrap_or_default();
                if !path.is_empty() {
                    let _ = app.opener().reveal_item_in_dir(&path);
                }
            }
            "autostart" => {
                let launcher = app.autolaunch();
                let enabled = launcher.is_enabled().unwrap_or(false);
                let result = if enabled { launcher.disable() } else { launcher.enable() };
                if result.is_ok() {
                    let _ = autostart_item.set_checked(!enabled);
                }
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_main_window(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}
