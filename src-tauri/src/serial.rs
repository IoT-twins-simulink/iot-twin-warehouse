//! 本地串口（serialport）
//!
//! 串口读取是阻塞式 API，放在独立 std::thread 中，60 ms 超时轮询停止信号。
//! 支持按换行切帧；对没有换行的设备数据，静默 140 ms 后也会 flush 一帧。
//! 非 UTF-8 数据自动转成 HEX 预览，避免乱码。
//!
//! 运行期异常断开（拔线 / 设备重启）后会自动重开，间隔 3 秒，直到用户关闭。

use crate::state::{self, AppState};
use serde::Serialize;
use std::io::{Read, Write};
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::AppHandle;

#[derive(Clone, Serialize)]
pub struct PortInfo {
    pub port_name: String,
    pub port_type: String,
    pub vid: String,
    pub pid: String,
    pub manufacturer: String,
    pub product: String,
}

pub fn list_ports() -> Result<Vec<PortInfo>, String> {
    let ports = serialport::available_ports().map_err(|e| e.to_string())?;
    Ok(ports
        .into_iter()
        .map(|p| {
            let (kind, vid, pid, manufacturer, product) = match &p.port_type {
                serialport::SerialPortType::UsbPort(info) => (
                    "USB".to_string(),
                    format!("{:04X}", info.vid),
                    format!("{:04X}", info.pid),
                    info.manufacturer.clone().unwrap_or_default(),
                    info.product.clone().unwrap_or_default(),
                ),
                _ => (
                    "系统".to_string(),
                    String::new(),
                    String::new(),
                    String::new(),
                    String::new(),
                ),
            };
            PortInfo {
                port_name: p.port_name,
                port_type: kind,
                vid,
                pid,
                manufacturer,
                product,
            }
        })
        .collect())
}

fn open_port(port_name: &str, baud: u32) -> Result<Box<dyn serialport::SerialPort>, String> {
    serialport::new(port_name, baud)
        .timeout(Duration::from_millis(60))
        .data_bits(serialport::DataBits::Eight)
        .flow_control(serialport::FlowControl::None)
        .parity(serialport::Parity::None)
        .stop_bits(serialport::StopBits::One)
        .open()
        .map_err(|e| format!("打开串口失败：{}", e))
}

pub fn start(
    app: AppHandle,
    st: Arc<AppState>,
    port_name: String,
    baud: u32,
) -> Result<(), String> {
    if port_name.trim().is_empty() {
        return Err("请先选择串口".into());
    }
    if st.serial_connected.load(Ordering::SeqCst) || st.serial_run.load(Ordering::SeqCst) {
        return Err("串口已打开".into());
    }
    stop(&app, &st, false);
    let gen = st.serial_gen.fetch_add(1, Ordering::SeqCst) + 1;

    // 首次打开同步校验：端口不存在 / 被占用时立即把错误返回给前端
    let mut port = open_port(&port_name, baud)?;
    let _ = port.write_data_terminal_ready(true);

    if let Ok(mut g) = st.serial_port.lock() {
        *g = port_name.clone();
    }
    let (write_tx, write_rx) = std::sync::mpsc::channel::<String>();
    *st.serial_tx.lock().unwrap() = Some(write_tx);
    st.serial_run.store(true, Ordering::SeqCst);
    st.serial_connected.store(true, Ordering::SeqCst);
    let mut first_port = Some(port);

    state::push_log(
        &app,
        &st,
        "SERIAL",
        "INFO",
        format!("串口已打开 {} @ {} baud · 8N1", port_name, baud),
    );
    state::emit_status(&app, &st);

    std::thread::Builder::new()
        .name("iot-serial-reader".to_string())
        .spawn(move || {
            let mut buf = [0u8; 2048];
            let mut pending: Vec<u8> = Vec::new();
            let mut last_rx;

            while st.serial_run.load(Ordering::SeqCst) {
                // 第一轮复用 start() 里已打开的端口；之后每轮重新打开
                let mut current = match first_port.take() {
                    Some(p) => p,
                    None => match open_port(&port_name, baud) {
                        Ok(mut p) => {
                            let _ = p.write_data_terminal_ready(true);
                            st.serial_connected.store(true, Ordering::SeqCst);
                            state::push_log(&app, &st, "SERIAL", "INFO", format!("串口已重新打开 {}", port_name));
                            state::emit_status(&app, &st);
                            p
                        }
                        Err(e) => {
                            st.serial_connected.store(false, Ordering::SeqCst);
                            state::push_log(&app, &st, "SERIAL", "ERR", e);
                            state::emit_status(&app, &st);
                            sleep_while_running(&st, 3000);
                            continue;
                        }
                    },
                };

                pending.clear();
                last_rx = Instant::now();

                loop {
                    if !st.serial_run.load(Ordering::SeqCst) {
                        break;
                    }
                    if let Ok(data) = write_rx.try_recv() {
                        let _ = current.write_all(data.as_bytes());
                        let _ = current.flush();
                    }

                    match current.read(&mut buf) {
                        Ok(n) if n > 0 => {
                            pending.extend_from_slice(&buf[..n]);
                            last_rx = Instant::now();
                            while let Some(pos) = pending.iter().position(|&b| b == b'\n' || b == b'\r') {
                                let line: Vec<u8> = pending.drain(..=pos).collect();
                                let text = decode(&line);
                                if !text.is_empty() {
                                    state::push_log(&app, &st, "SERIAL", "RX", text);
                                }
                            }
                            if pending.len() > 4096 {
                                let text = decode(&pending);
                                pending.clear();
                                state::push_log(&app, &st, "SERIAL", "RX", text);
                            }
                        }
                        Ok(_) => {}
                        Err(ref e)
                            if e.kind() == std::io::ErrorKind::TimedOut
                                || e.kind() == std::io::ErrorKind::WouldBlock => {}
                        Err(e) => {
                            state::push_log(&app, &st, "SERIAL", "ERR", format!("读取失败：{}", e));
                            st.serial_connected.store(false, Ordering::SeqCst);
                            state::emit_status(&app, &st);
                            break;
                        }
                    }

                    // 没有换行符的设备（如 Modbus / 自定义二进制帧）也按静默间隔切帧
                    if !pending.is_empty() && last_rx.elapsed() > Duration::from_millis(140) {
                        let text = decode(&pending);
                        pending.clear();
                        if !text.is_empty() {
                            state::push_log(&app, &st, "SERIAL", "RX", text);
                        }
                    }
                }

                if !st.serial_run.load(Ordering::SeqCst) {
                    break;
                }
                state::push_log(&app, &st, "SERIAL", "INFO", "串口断开，3 秒后自动重开");
                sleep_while_running(&st, 3000);
            }

            st.serial_connected.store(false, Ordering::SeqCst);
            if st.serial_gen.load(Ordering::SeqCst) == gen {
                *st.serial_tx.lock().unwrap() = None;
            }
            state::push_log(&app, &st, "SERIAL", "INFO", "串口读取线程已退出");
            state::emit_status(&app, &st);
        })
        .map_err(|e| format!("启动串口读取线程失败：{}", e))?;

    Ok(())
}

fn sleep_while_running(st: &Arc<AppState>, ms: u64) {
    let step = 100u64;
    let mut left = ms;
    while left > 0 && st.serial_run.load(Ordering::SeqCst) {
        std::thread::sleep(Duration::from_millis(step.min(left)));
        left = left.saturating_sub(step);
    }
}

pub fn write(app: &AppHandle, st: &Arc<AppState>, data: String) -> Result<(), String> {
    if !st.serial_connected.load(Ordering::SeqCst) {
        return Err("串口未打开".into());
    }
    let guard = st.serial_tx.lock().unwrap();
    let tx = guard.as_ref().ok_or("串口写入通道不可用")?;
    tx.send(data.clone()).map_err(|e| e.to_string())?;
    state::push_log(app, st, "SERIAL", "TX", data);
    Ok(())
}

pub fn stop(app: &AppHandle, st: &Arc<AppState>, log: bool) {
    st.serial_run.store(false, Ordering::SeqCst);
    st.serial_connected.store(false, Ordering::SeqCst);
    *st.serial_tx.lock().unwrap() = None;
    if log {
        state::push_log(app, st, "SERIAL", "INFO", "已主动关闭串口");
    }
    state::emit_status(app, st);
}

fn decode(bytes: &[u8]) -> String {
    let clean: Vec<u8> = bytes
        .iter()
        .copied()
        .filter(|&b| b != b'\n' && b != b'\r')
        .collect();
    match String::from_utf8(clean.clone()) {
        Ok(s) => s.trim().to_string(),
        Err(_) => format!("[HEX] {}", state::hex(&clean)),
    }
}
