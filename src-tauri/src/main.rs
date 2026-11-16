// 注意：这里刻意不加 `#![windows_subsystem = "windows"]`。
// 本项目要求把 WebSocket / 串口接收到的数据 println! 打印出来，
// 保留控制台窗口才能在 `npm run tauri:dev` 与打包后的 exe 里直接看到实时数据。

fn main() {
    iot_twin_warehouse_lib::run();
}
