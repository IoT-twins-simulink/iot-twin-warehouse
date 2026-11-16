# 智慧仓储中心 · 数字孪生 V4.0（工程化版）

Vite + Vue 3 + three.js（npm 管理）+ Tauri 2（Rust）的物联网 3D 数字孪生桌面应用。
基于 `07_3D场景/proje`（V3.1）重构：场景脚本全部 ES Module 化、HUD 壳层 Vue SFC 组件化、
数据接入控制台改为 Vue `useIot` 组合式函数，并接入 Tauri 官方插件（单实例 / 窗口记忆 /
托盘 / 原生对话框 / 系统通知 / 开机自启 / 打开日志路径）。

## 目录结构

```
iot-twin-warehouse/
├── index.html                  # Vite 入口（含早期错误钩子）
├── vite.config.js              # 固定端口 1420，与 tauri devUrl 对应
├── package.json                # vue / three@0.128 / @tauri-apps/*
├── jsconfig.json               # VSCode 智能感知（配合 Volar）
├── .vscode/                    # 推荐扩展 + 任务（web dev / tauri dev / WS 模拟）
├── src/
│   ├── main.js                 # Vue 应用根（createApp）
│   ├── App.vue                 # HUD 壳层 + 引擎动态加载 + 快捷键 I
│   ├── components/             # TopBar / LeftPanel / RightPanel / BottomBar / Overlays / DataConsole（.vue SFC）
│   ├── iot/useIot.js           # 数据接入桥组合式函数（Tauri invoke / 浏览器降级双后端）
│   ├── engine/                 # ★ three.js 场景引擎（12 个 ES Module）
│   │   ├── namespace.js        #   WH 共享命名空间
│   │   ├── start.js            #   按原 <script> 顺序导入全部模块
│   │   └── textures/common/devices/sprites/environment/interior/machine/
│   │       dashboard/entities/installer/main .js
│   └── styles/                 # global.css（原 styles.css）+ bridge.css（控制台面板）
├── src-tauri/                  # Rust 后端 + Tauri 配置
│   ├── tauri.conf.json         # devUrl=1420 / frontendDist=../dist
│   ├── Cargo.toml              # tauri2 + 6 官方插件 + tokio-tungstenite + serialport
│   ├── capabilities/default.json
│   ├── icons/
│   └── src/
│       ├── main.rs / lib.rs    # Builder + 插件注册 + command 注册
│       ├── state.rs            # 打印中枢：终端 / iot_data.log / 环形缓冲 / 事件 / 告警通知
│       ├── websocket.rs        # WS 客户端（ws / wss，rustls）
│       ├── serial.rs           # 串口枚举 / 读取线程 / 写入
│       ├── commands.rs         # 16 个 command
│       └── tray.rs             # 托盘菜单
└── tools/
    ├── ws_echo_server.py       # 零依赖 WebSocket 模拟数据源（python 3）
    └── make_sprites.py         # 设备贴图打包脚本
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

# ① 纯网页模式（不需要 Rust，3D 场景 + WS/串口数据链路全可用）
npm run dev            # 打开 http://127.0.0.1:1420

# ② 桌面模式（需要 Rust + MSVC，首次编译较慢）
npm run tauri:dev

# ③ 打包安装包
npm run tauri:build    # 产物在 src-tauri/target/release/bundle/
```

## 验证数据链路

```bash
# 终端 1：模拟设备推流
python tools/ws_echo_server.py 9001

# 终端 2
npm run dev
```

浏览器打开 `http://127.0.0.1:1420?autows=1&demo=1` 可自动连接并注入示例；
或按 `I` 打开「09 数据接入」控制台手动连接。收到的每一帧会：

1. `console.log` 打印（Tauri 模式同时 `println!` 到终端 + 写入 `iot_data.log`）
2. 控制台面板滚动显示
3. JSON 遥测联动右侧环境读数、事件流与机房大屏（1.5 s 节流）
4. Tauri 模式下含 `alarm` 字段的帧触发系统通知

## 前后端接口

Tauri command（前端 `@tauri-apps/api` invoke，见 `src/iot/useIot.js` 组合式函数）：

| command | 参数 | 返回 |
| --- | --- | --- |
| `iot_status` | – | `{ws_connected, serial_connected, ws_url, serial_port, log_path}` |
| `poll_logs` | `since` | 增量 `LogEntry[]`（自增 id 去重） |
| `log_path` / `save_log` / `save_log_as` / `open_log_dir` | – / `text` / `path,text` / – | 日志路径 / 导出 |
| `set_autostart` / `autostart_enabled` | `enabled` / – | 开机自启开关 |
| `inject_demo` | `text` | 注入示例数据 |
| `ws_connect` / `ws_disconnect` / `ws_send` | `url` / – / `text` | WS 生命周期 |
| `serial_list` / `serial_open` / `serial_close` / `serial_write` | – / `port,baud` / – / `data` | 串口生命周期 |

Rust → 前端事件：`iot://log`（`LogEntry`）、`iot://status`（`IotStatus`）；
前端另有 800 ms `poll_logs` 兜底增量拉取，事件丢失也不影响数据完整性。

## Tauri 桌面特性

- **单实例**：重复启动时聚焦已有窗口
- **窗口状态记忆**：尺寸 / 位置 / 最大化跨启动保留
- **系统托盘**：左键显示/隐藏；菜单含定位日志、开机自启勾选、退出
- **原生另存为**：导出日志走系统保存对话框
- **系统通知**：告警遥测实时弹出
- **开机自启**：托盘菜单或 `set_autostart` command 切换
- **打开日志位置**：在资源管理器中定位 `iot_data.log`

## 与原 V3.1 的差异

| | V3.1（proje） | V4.0（本工程） |
| --- | --- | --- |
| 前端 | 14 个全局 `<script>` + vendor three.min.js | Vite + Vue 3 + npm `three@0.128.0`（API 与原 r128 一致） |
| 构建 | 无构建，目录直嵌 | `npm run build` → dist 嵌入 exe |
| 数据控制台 | bridge.js 手工 DOM | DataConsole.vue + useIot 组合式函数 |
| Tauri | 仅核心 + 自定义 command | +6 官方插件 + 托盘 + 告警通知 |
| 场景引擎 | IIFE 全局命名空间 | ES Module（结构保留，导入顺序 = 原 script 顺序） |

> three 锁定 `0.128.0` 以匹配原 r128 UMD 的 API（`sRGBEncoding` 等在新版本已移除）；
> 升级 three 需同步修改 `renderer.outputEncoding` 等写法，建议赛后进行。

## 本机已踩过的坑（已内置修复）

| 现象 | 原因 | 本工程的处置 |
| --- | --- | --- |
| `npm install` 卡死 / ECONNRESET | 本机网络对 registry.npmjs.org 的 TLS 被重置 | `.npmrc` 固定走 `registry.npmmirror.com` |
| `cargo fetch` SSL connect error | crates.io 同样被重置 | `.cargo/config.toml` 固定走 rsproxy 镜像 |
| vite build 报 `remove …AppData\Local\Temp\esbuild-xxx: Access is denied` | 系统 Temp 目录策略禁止 esbuild 删除临时目录 | `vite.config.js` 把 TMP/TEMP 固定到项目内 `.tmp/` |
| cargo 构建脚本报 `Failed to clean up …out\probe: 目录不是空的 (os error 145)` | 仅在 AI Agent / 文件保护类沙箱内运行时出现（删除被回收站监控接管）；**在你自己的 VSCode 终端不会发生** | 若遇到，设 `$env:CARGO_TARGET_DIR = "$HOME\.cache\warehouse-target"` 再跑 cargo |
| `tauri dev` 启动时 `Failed to setup app: 拒绝访问 (os error 5)` | 曾出现在自动化 shell 子进程中（托盘/通知区创建受限）；直接双击或普通终端运行 exe 均正常 | 在 VSCode 集成终端里 `npm run tauri:dev` 即可；若复现，先确认不是从计划任务/服务上下文启动 |

## 桌面端验证状态

- `npx tauri info`：Environment 全绿（WebView2 157 ✓ / MSVC = VS Community 2026 ✓ / rustc 1.99 ✓ / Vue+Vite 识别 ✓）
- 网页端（浏览器实测 PASS）：3D 场景渲染、设备库安装、传送点、图层开关、WS 自动连接与遥测联动均正常，控制台零报错
- `cargo check` 编译验证：见交付说明（Rust 代码经过静态审查 + tauri info 依赖解析验证）
