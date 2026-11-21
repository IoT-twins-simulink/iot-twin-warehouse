# 智慧仓储中心 · 数字孪生 V4.1（工程化版）

Vite + Vue 3 + three.js + Tauri 2（Rust）的物联网 3D 数字孪生桌面应用。

数据来源面向 **物联网仿真平台**：平台把虚拟设备映射为本地 **串口 / TCP**（也兼容 WebSocket），
本系统在数据之上做二次开发：3D 设备联动、告警规则、历史曲线、部署方案与数据大屏。

## 本版新增（V4.0 → V4.1）

| 能力 | 说明 |
| --- | --- |
| **TCP 通道** | 对接仿真平台本地虚拟设备；按行切帧，无换行帧静默 140 ms 自动成帧 |
| **断线自动重连** | WS / TCP 指数退避（1→2→4→8→16→30 s）；串口拔出后 3 s 自动重开 |
| **数据源模式** | 演示 / 实时 / 混合；连续 5 帧真实数据后自动接管，模拟数据不再覆盖真实读数 |
| **告警规则引擎** | 阈值 + 持续 3 s + 30 s 去重，分 P0/P1/P2，P0/P1 弹系统通知，3D 场景打光环 |
| **设备/区域联动** | 遥测里的 `device` / `zone` 映射到已安装设备或功能区，实时脉冲 + 告警高亮 |
| **历史数据** | SQLite 落库（`history.db`），右侧曲线改为真实数据，支持历史 CSV 导出 |
| **部署方案** | 已安装设备可导出/导入 JSON，和设计图逐台对账 |
| **一键演示** | 7 机位自动巡场 + 讲解字幕 + 进度条，Esc / 按钮退出 |
| **一键重置** | 清空设备部署、日志、历史、告警并回到初始机位 |
| **离线可用** | 字体本地化（@fontsource），不再依赖 Google Fonts |
| **日志轮转** | `iot_data.log` 超过 5 MB 自动切分，保留 3 份 |
| **关闭到托盘** | 关闭窗口不退出，托盘菜单「退出程序」才真正退出 |
| **工程质量** | TypeScript 协议层、Vitest 单测、Playwright E2E、ESLint、GitHub Actions |

## 目录结构

```
iot-twin-warehouse/
├── index.html                  # Vite 入口（含早期错误钩子）
├── vite.config.js              # 固定端口 1420 + Vitest 配置
├── playwright.config.js        # E2E（复用本机 Edge，无需下载内核）
├── eslint.config.js
├── tsconfig.json               # 只检查 TS 协议层与 e2e
├── .github/workflows/          # ci.yml（构建/单测/E2E/Rust）+ release.yml（安装包）
├── src/
│   ├── main.js                 # Vue 根 + 本地字体导入
│   ├── App.vue                 # HUD 壳层 + 引擎动态加载 + 错误边界
│   ├── components/             # TopBar / LeftPanel / RightPanel / BottomBar / Overlays
│   │                           # DataConsole / AlarmBanner / DemoOverlay
│   ├── demo/useDemo.js         # 一键演示编排
│   ├── iot/
│   │   ├── protocol.ts         # 遥测协议解析（纯函数，带单测）
│   │   ├── protocol.test.ts    # 11 条 Vitest 用例
│   │   └── useIot.js           # WS / TCP / 串口 + 告警 + 历史 + 场景联动
│   ├── engine/                 # three.js 场景引擎（13 个 ES Module）
│   │   ├── namespace.js / start.js
│   │   ├── textures / common / devices / sprites / environment / interior
│   │   ├── machine / dashboard / entities / installer / iotlink / main
│   │   └── iotlink.js          # 数据 → 3D 光环联动
│   └── styles/                 # global.css / bridge.css / extras.css
├── src-tauri/
│   ├── tauri.conf.json         # devUrl=1420 / frontendDist=../dist / 严格 CSP
│   ├── Cargo.toml              # tauri2 + 6 官方插件 + tokio-tungstenite + serialport + rusqlite
│   ├── capabilities/default.json
│   └── src/
│       ├── main.rs / lib.rs    # Builder + 插件 + 27 个 command + 关闭到托盘
│       ├── state.rs            # 打印中枢 + 日志轮转 + 事件
│       ├── websocket.rs        # WS 客户端（自动重连 + 心跳）
│       ├── tcp.rs              # TCP 客户端（自动重连 + 分帧）
│       ├── serial.rs           # 串口（枚举 / 读取 / 写入 / 自动重开）
│       ├── alerts.rs           # 告警规则引擎
│       ├── history.rs          # SQLite 历史库
│       ├── commands.rs         # 27 个 Tauri command
│       └── tray.rs             # 托盘菜单
├── e2e/smoke.spec.js           # 场景 + 数据面板 + 一键演示
└── tools/
    ├── ws_echo_server.py       # WebSocket 模拟数据源
    ├── tcp_echo_server.py      # TCP 模拟数据源（每秒一帧，每 20 帧一次告警）
    └── make_sprites.py         # 设备贴图打包
```

## 环境要求

| 依赖 | 用途 | 安装 |
| --- | --- | --- |
| Node.js ≥ 18 | Vite / Vue / Tauri CLI | `winget install OpenJS.NodeJS.LTS` |
| Rust ≥ 1.77.2 | Tauri 后端编译 | `winget install Rustlang.Rustup` |
| MSVC Build Tools | Rust 链接器（Windows） | VS Installer 勾选「使用 C++ 的桌面开发」 |
| WebView2 Runtime | Tauri 窗口内核 | Win11 自带；否则装 Evergreen Runtime |

## 运行

```bash
npm install

# ① 纯网页模式（不需要 Rust；WS/串口可用，TCP 需桌面端）
npm run dev            # http://127.0.0.1:1420

# ② 桌面模式（对接仿真平台串口/TCP）
npm run tauri:dev

# ③ 打包安装包（NSIS + MSI）
npm run tauri:build    # 产物在 src-tauri/target/release/bundle/

# 质量检查
npm run lint
npm run typecheck
npm run test           # Vitest 11 条
npm run test:e2e       # Playwright（Edge）
```

## 数据协议

仿真平台每一帧发一行 JSON（串口可按 `\r\n`，TCP 按 `\n`；无换行时静默 140 ms 成帧）：

```json
{"device":"TEMP-A01","zone":"A","temp":30.6,"cold":4.2,"humidity":54,"pm25":33,"status":"ok","ts":"2026-11-21T22:00:00"}
```

字段别名会自动归一化：

| 标准指标 | 可用字段 |
| --- | --- |
| 库区温度 | `temp` / `temperature` / `temp_a` / `t` |
| 冷链温度 | `cold` / `temp_b` / `cold_temp` |
| 湿度 | `humidity` / `hum` / `rh` |
| PM2.5 | `pm25` / `pm2_5` / `pm` |
| CO2 | `co2` / `CO2` |
| 液位 | `level` / `liquid` |

显式告警：`alarm: true`（或数字/非 normal 字符串）、`status: alarm|error|fault|offline|critical`，
可选 `level: P0|P1|P2`、`message`。

## 告警规则（Rust 侧）

| 指标 | 条件 | 等级 |
| --- | --- | --- |
| 库区温度 | > 30 ℃ 或 < 0 ℃ | P1 |
| 冷链温度 | > 8 ℃ 或 < 2 ℃ | P1 |
| 湿度 | > 80 % 或 < 20 % | P2 |
| PM2.5 | > 75 μg/m³ | P1 |
| CO2 | > 1000 ppm | P1 |
| 液位 | > 90 % 或 < 10 % | P2 |
| 显式告警 | `alarm` / 异常 `status` | P1（可用 `level` 覆盖） |

连续越限 ≥ 3 秒才触发；同一设备同一指标 30 秒内只报一次；P0/P1 同时弹系统通知。

## 验证数据链路

```bash
# 方式一：WebSocket
python tools/ws_echo_server.py 9001

# 方式二：TCP（更接近仿真平台）
python tools/tcp_echo_server.py 8000

# 启动应用
npm run dev            # 或 npm run tauri:dev
```

浏览器打开 `http://127.0.0.1:1420?autows=1`（WS）或桌面端在面板填 `127.0.0.1:8000`（TCP）。
收到的每一帧会：

1. `console.log` 打印（Tauri 模式同时 `println!` 到终端 + 写 `iot_data.log`）
2. 控制台面板滚动显示
3. 解析后更新右侧环境读数、事件流
4. 在对应设备/区域打光环（正常青色，P1 橙，P0 红）
5. Rust 侧写 SQLite `history.db`，右侧曲线改用真实数据
6. 越限时生成告警：横幅 + 系统通知 + 场景高亮

## 前后端接口

Tauri command（前端 `src/iot/useIot.js`）：

| 分类 | command |
| --- | --- |
| 状态/日志 | `iot_status`、`poll_logs`、`log_path`、`save_log`、`save_log_as`、`save_text_file`、`open_log_dir` |
| 自启 | `set_autostart`、`autostart_enabled` |
| 演示 | `inject_demo` |
| WebSocket | `ws_connect`、`ws_disconnect`、`ws_send` |
| TCP | `tcp_connect`、`tcp_disconnect`、`tcp_send` |
| 串口 | `serial_list`、`serial_open`、`serial_close`、`serial_write` |
| 告警 | `alerts_recent`、`alerts_reset` |
| 历史 | `history_query`、`history_recent`、`history_stats`、`history_export`、`history_clear` |

Rust → 前端事件：`iot://log`、`iot://status`、`iot://alert`；
另有 800 ms `poll_logs` 兜底增量拉取，事件丢失也不影响数据完整性。

## 桌面特性

- 单实例聚焦、窗口尺寸/位置记忆
- 系统托盘：显示/隐藏、定位日志、开机自启、退出
- **关闭窗口 = 最小化到托盘**，托盘「退出程序」才退出
- 原生另存为（日志 / CSV / 部署 JSON）
- 告警系统通知、开机自启开关
- 严格 CSP；文件保存只允许 `.log/.txt/.json/.csv` 绝对路径

## 无人值守 / 开机自动连接

打包后的 exe 支持环境变量，启动即连接，适合展厅大屏、开机自启和自动化测试：

```powershell
$env:IOT_TCP_ADDR = "127.0.0.1:8000"      # 仿真平台 TCP
$env:IOT_WS_URL   = "ws://127.0.0.1:9001" # 或 WebSocket
$env:IOT_SERIAL_PORT = "COM3"             # 或本地串口
$env:IOT_SERIAL_BAUD = "115200"
.\智慧仓储中心.exe
```

## 一键演示

顶栏「演示」：自动切换 7 个机位，底部字幕讲解，进度条显示进度；
`←` / `→` 切换步骤，`Esc` 或「结束演示」退出。适合评委现场路演。

## 与原 V3.1 的差异

| | V3.1（proje） | V4.1（本工程） |
| --- | --- | --- |
| 前端 | 14 个全局 `<script>` | Vite + Vue 3 + npm `three@0.128.0` |
| 数据通道 | WS + 串口 | WS + **TCP** + 串口 |
| 断线处理 | 手动重连 | 自动重连 + 心跳 + 串口自动重开 |
| 告警 | 字符串匹配 `alarm` | 规则引擎（阈值/持续/去重/分级） |
| 历史 | 无 | SQLite + 真实曲线 + CSV |
| 交付 | 源码运行 | NSIS/MSI 安装包 + CI |
| 质量 | 手动测试 | ESLint + TS + Vitest + Playwright + Actions |

## 验证状态（2026-11-21）

| 项目 | 结果 |
| --- | --- |
| `npm run lint` / `typecheck` | 通过（0 error / 0 warning） |
| `npm run test` | Vitest 11/11 通过 |
| `npm run test:e2e` | Playwright 通过（场景 + 数据面板 + 一键演示 + Esc） |
| `npm run build` | 通过（业务包 117 KB，引擎包 1.11 MB） |
| `cargo check` / release 构建 | 通过 |
| 桌面端 TCP 实测 | 连接 127.0.0.1:8000，接收 46 帧；出现 `[ALERT][WARN] [P1]`；告警计数 2；数据源自动切「实时」 |
| 历史库 | `history.db` 持续写入（775 行，max temp 31.6 ℃） |
| 安装包 | `src-tauri/target/release/bundle/nsis/智慧仓储中心_4.1.0_x64-setup.exe`（约 3.9 MB） |
| 无人值守 | `IOT_TCP_ADDR` 启动即连，已实测 |

## 本机已踩过的坑（已内置修复）

| 现象 | 原因 | 处置 |
| --- | --- | --- |
| `npm install` ECONNRESET | 本机对 npmjs TLS 被重置 | `.npmrc` 走 npmmirror |
| `cargo fetch` SSL error | crates.io 被重置 | `.cargo/config.toml` 走 rsproxy |
| esbuild `Access is denied` | 系统 Temp 策略 | `vite.config.js` 固定 TMP 到项目 `.tmp/` |
| cargo `os error 145` | 仅 AI Agent 沙箱内出现 | 自己的终端不会复现；必要时设 `CARGO_TARGET_DIR` |
| `tauri dev` setup 拒绝访问 | 自动化 shell 子进程托盘受限 | 在 VSCode 集成终端运行即可 |
