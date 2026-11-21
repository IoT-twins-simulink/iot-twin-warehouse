//! TCP 客户端（对接物联网仿真平台的本地虚拟设备）
//!
//! 平台把虚拟设备映射为本地 TCP 端口后，本模块负责：
//!   · 连接 / 断线自动重连（1→2→4→8→16→30 秒退避）
//!   · 按行切帧；没有换行符的帧在静默 140 ms 后自动成帧
//!   · 文本 / 二进制统一交给 state::push_log 打印、落盘、告警、历史

use crate::state::{self, AppState};
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::Duration;
use tauri::AppHandle;
use tokio::io::{AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::net::TcpStream;
use tokio::sync::mpsc;

const FRAME_SILENCE_MS: u128 = 140;
const MAX_FRAME_BYTES: usize = 8192;

fn emit_frame(app: &AppHandle, st: &Arc<AppState>, bytes: &[u8]) {
    let text = String::from_utf8_lossy(bytes).trim().to_string();
    if !text.is_empty() {
        state::push_log(app, st, "TCP", "RX", text);
    }
}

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

pub fn start(app: AppHandle, st: Arc<AppState>, addr: String) -> Result<(), String> {
    let addr = addr.trim().to_string();
    if addr.is_empty() {
        return Err("TCP 地址不能为空".into());
    }
    if !addr.contains(':') {
        return Err("TCP 地址需为 host:port，例如 127.0.0.1:8000".into());
    }
    if st.tcp_connected.load(Ordering::SeqCst) || st.tcp_run.load(Ordering::SeqCst) {
        return Err("TCP 已连接或正在连接中".into());
    }
    stop(&app, &st, false);

    let gen = st.tcp_gen.fetch_add(1, Ordering::SeqCst) + 1;
    if let Ok(mut g) = st.tcp_addr.lock() {
        *g = addr.clone();
    }
    let (msg_tx, mut msg_rx) = mpsc::unbounded_channel::<String>();
    *st.tcp_tx.lock().unwrap() = Some(msg_tx);
    st.tcp_run.store(true, Ordering::SeqCst);

    state::push_log(&app, &st, "TCP", "INFO", format!("正在连接 {}", addr));
    state::emit_status(&app, &st);

    tauri::async_runtime::spawn(async move {
        let mut attempt: u32 = 0;
        while st.tcp_run.load(Ordering::SeqCst) {
            match TcpStream::connect(&addr).await {
                Ok(stream) => {
                    attempt = 0;
                    st.tcp_connected.store(true, Ordering::SeqCst);
                    state::push_log(&app, &st, "TCP", "INFO", format!("连接已建立 · {}", addr));
                    state::emit_status(&app, &st);

                    let (read_half, mut write_half) = stream.into_split();
                    let mut reader = BufReader::new(read_half);
                    let mut chunk = [0u8; 2048];
                    let mut pending: Vec<u8> = Vec::new();
                    let mut last_rx = tokio::time::Instant::now();

                    loop {
                        tokio::select! {
                            maybe_out = msg_rx.recv() => {
                                match maybe_out {
                                    Some(text) => {
                                        let mut payload = text.into_bytes();
                                        if !payload.ends_with(b"\n") { payload.push(b'\n'); }
                                        if write_half.write_all(&payload).await.is_err() { break; }
                                        let _ = write_half.flush().await;
                                    }
                                    None => break,
                                }
                            }
                            read = reader.read(&mut chunk) => {
                                match read {
                                    Ok(0) => break,
                                    Ok(n) => {
                                        pending.extend_from_slice(&chunk[..n]);
                                        last_rx = tokio::time::Instant::now();
                                        while let Some(pos) = pending.iter().position(|&b| b == b'\n' || b == b'\r') {
                                            let frame: Vec<u8> = pending.drain(..=pos).collect();
                                            emit_frame(&app, &st, &frame);
                                        }
                                        if pending.len() > MAX_FRAME_BYTES {
                                            let frame = std::mem::take(&mut pending);
                                            emit_frame(&app, &st, &frame);
                                        }
                                    }
                                    Err(e) => {
                                        state::push_log(&app, &st, "TCP", "ERR", format!("读取失败：{}", e));
                                        break;
                                    }
                                }
                            }
                            _ = tokio::time::sleep(Duration::from_millis(FRAME_SILENCE_MS as u64)) => {
                                if !st.tcp_run.load(Ordering::SeqCst) { break; }
                                if !pending.is_empty() && last_rx.elapsed().as_millis() >= FRAME_SILENCE_MS {
                                    let frame = std::mem::take(&mut pending);
                                    emit_frame(&app, &st, &frame);
                                }
                            }
                        }
                    }

                    st.tcp_connected.store(false, Ordering::SeqCst);
                    let _ = write_half.shutdown().await;
                    state::push_log(&app, &st, "TCP", "INFO", "连接已断开");
                    state::emit_status(&app, &st);
                }
                Err(e) => {
                    st.tcp_connected.store(false, Ordering::SeqCst);
                    state::push_log(&app, &st, "TCP", "ERR", format!("连接失败：{}", e));
                }
            }

            if !st.tcp_run.load(Ordering::SeqCst) {
                break;
            }
            attempt = attempt.saturating_add(1);
            let delay = backoff_secs(attempt);
            state::push_log(
                &app, &st, "TCP", "INFO",
                format!("{} 秒后自动重连 {}", delay, addr),
            );
            for _ in 0..(delay * 5) {
                if !st.tcp_run.load(Ordering::SeqCst) {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(200)).await;
            }
        }

        st.tcp_connected.store(false, Ordering::SeqCst);
        if st.tcp_gen.load(Ordering::SeqCst) == gen {
            *st.tcp_tx.lock().unwrap() = None;
        }
        state::push_log(&app, &st, "TCP", "INFO", "TCP 任务已停止");
        state::emit_status(&app, &st);
    });

    Ok(())
}

pub fn send(app: &AppHandle, st: &Arc<AppState>, text: String) -> Result<(), String> {
    if !st.tcp_connected.load(Ordering::SeqCst) {
        return Err("TCP 未连接".into());
    }
    let guard = st.tcp_tx.lock().unwrap();
    let tx = guard.as_ref().ok_or("TCP 发送通道不可用")?;
    tx.send(text.clone()).map_err(|e| e.to_string())?;
    state::push_log(app, st, "TCP", "TX", text);
    Ok(())
}

pub fn stop(app: &AppHandle, st: &Arc<AppState>, log: bool) {
    st.tcp_run.store(false, Ordering::SeqCst);
    *st.tcp_tx.lock().unwrap() = None;
    st.tcp_connected.store(false, Ordering::SeqCst);
    if log {
        state::push_log(app, st, "TCP", "INFO", "已主动断开 TCP");
    }
    state::emit_status(app, st);
}
