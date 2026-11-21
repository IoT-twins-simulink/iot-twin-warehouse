//! WebSocket 客户端（tokio-tungstenite）
//!
//! 连接、接收、发送都在 Tauri 的异步运行时里进行，不阻塞 WebView。
//! 断线后按 1→2→4→8→16→30 秒退避自动重连，直到用户主动断开。
//! 每收到一帧都交给 state::push_log 统一打印、落盘、告警、入历史库。

use crate::state::{self, AppState};
use futures_util::{SinkExt, StreamExt};
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::Duration;
use tauri::AppHandle;
use tokio::sync::mpsc;
use tokio_tungstenite::{connect_async, tungstenite::Message};

fn backoff_secs(attempt: u32) -> u64 {
    match attempt {
        0 => 1,
        1 => 2,
        2 => 4,
        3 => 8,
        4 => 16,
        _ => 30,
    }
}

pub fn start(app: AppHandle, st: Arc<AppState>, url: String) -> Result<(), String> {
    let url = url.trim().to_string();
    if url.is_empty() {
        return Err("WebSocket 地址不能为空".into());
    }
    if !(url.starts_with("ws://") || url.starts_with("wss://")) {
        return Err("地址需以 ws:// 或 wss:// 开头".into());
    }
    if st.ws_connected.load(Ordering::SeqCst) || st.ws_run.load(Ordering::SeqCst) {
        return Err("WebSocket 已连接或正在连接中".into());
    }
    stop(&app, &st, false);

    let gen = st.ws_gen.fetch_add(1, Ordering::SeqCst) + 1;
    if let Ok(mut g) = st.ws_url.lock() {
        *g = url.clone();
    }
    let (msg_tx, mut msg_rx) = mpsc::unbounded_channel::<String>();
    *st.ws_tx.lock().unwrap() = Some(msg_tx);
    st.ws_run.store(true, Ordering::SeqCst);

    state::push_log(&app, &st, "WS", "INFO", format!("正在连接 {}", url));
    state::emit_status(&app, &st);

    tauri::async_runtime::spawn(async move {
        let mut attempt: u32 = 0;

        while st.ws_run.load(Ordering::SeqCst) {
            match connect_async(url.as_str()).await {
                Ok((stream, _response)) => {
                    attempt = 0;
                    st.ws_connected.store(true, Ordering::SeqCst);
                    state::push_log(&app, &st, "WS", "INFO", format!("连接已建立 · {}", url));
                    state::emit_status(&app, &st);

                    let (mut sink, mut source) = stream.split();
                    let mut heartbeat = tokio::time::interval(Duration::from_secs(15));

                    loop {
                        tokio::select! {
                            _ = tokio::time::sleep(Duration::from_millis(250)) => {
                                if !st.ws_run.load(Ordering::SeqCst) { break; }
                            }
                            maybe_out = msg_rx.recv() => {
                                match maybe_out {
                                    Some(text) => {
                                        if sink.send(Message::Text(text)).await.is_err() { break; }
                                    }
                                    None => break,
                                }
                            }
                            item = source.next() => {
                                match item {
                                    Some(Ok(msg)) => match msg {
                                        Message::Text(t) => {
                                            state::push_log(&app, &st, "WS", "RX", t.to_string());
                                        }
                                        Message::Binary(b) => {
                                            let preview = state::hex(&b);
                                            state::push_log(
                                                &app, &st, "WS", "RX",
                                                format!("[BIN {} bytes] {}", b.len(), preview),
                                            );
                                        }
                                        Message::Close(_) => break,
                                        _ => {}
                                    },
                                    Some(Err(e)) => {
                                        state::push_log(&app, &st, "WS", "ERR", format!("接收错误：{}", e));
                                        break;
                                    }
                                    None => break,
                                }
                            }
                            _ = heartbeat.tick() => {
                                if sink.send(Message::Ping(Vec::new())).await.is_err() { break; }
                            }
                        }
                    }

                    st.ws_connected.store(false, Ordering::SeqCst);
                    let _ = sink.close().await;
                    state::push_log(&app, &st, "WS", "INFO", "连接已断开");
                    state::emit_status(&app, &st);
                }
                Err(e) => {
                    st.ws_connected.store(false, Ordering::SeqCst);
                    state::push_log(&app, &st, "WS", "ERR", format!("连接失败：{}", e));
                }
            }

            if !st.ws_run.load(Ordering::SeqCst) {
                break;
            }
            attempt = attempt.saturating_add(1);
            let delay = backoff_secs(attempt);
            state::push_log(
                &app, &st, "WS", "INFO",
                format!("{} 秒后自动重连 {}", delay, url),
            );
            for _ in 0..(delay * 5) {
                if !st.ws_run.load(Ordering::SeqCst) {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(200)).await;
            }
        }

        st.ws_connected.store(false, Ordering::SeqCst);
        if st.ws_gen.load(Ordering::SeqCst) == gen {
            *st.ws_tx.lock().unwrap() = None;
        }
        state::push_log(&app, &st, "WS", "INFO", "WebSocket 任务已停止");
        state::emit_status(&app, &st);
    });

    Ok(())
}

pub fn send(app: &AppHandle, st: &Arc<AppState>, text: String) -> Result<(), String> {
    if !st.ws_connected.load(Ordering::SeqCst) {
        return Err("WebSocket 未连接".into());
    }
    let guard = st.ws_tx.lock().unwrap();
    let tx = guard.as_ref().ok_or("WebSocket 发送通道不可用")?;
    tx.send(text.clone()).map_err(|e| e.to_string())?;
    state::push_log(app, st, "WS", "TX", text);
    Ok(())
}

pub fn stop(app: &AppHandle, st: &Arc<AppState>, log: bool) {
    st.ws_run.store(false, Ordering::SeqCst);
    *st.ws_tx.lock().unwrap() = None;
    st.ws_connected.store(false, Ordering::SeqCst);
    if log {
        state::push_log(app, st, "WS", "INFO", "已主动断开 WebSocket");
    }
    state::emit_status(app, st);
}
