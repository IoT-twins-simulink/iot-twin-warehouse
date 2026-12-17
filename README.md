# 智慧数字工厂 · 三维数字孪生系统 V6.0

Vite + Vue 3 + Three.js（r128）+ Tauri 2 · 支持 **PBR 工业写实渲染**、**111 类物联网设备部署与遥测绑定**、**12 条分级规则引擎与物理执行器联动**、**WebGL / 桌面双端运行** 及 **GitHub Actions 一键在线编译**。

---

## V6.0 核心升级亮点

### 1. PBR 工业写实视觉引擎（告别卡通塑料感）
- **程序化 Normal + Roughness + AO 贴图**：`src/engine/textures.js` 通过 Sobel 梯度从高程图自动推导法线贴图与粗糙度通道，覆盖混凝土板、金刚砂地坪、拉丝不锈钢、金属波纹彩钢、沥青路面、冷链保温板、机房防静电架空地板等 9 类工业材质。
- **PMREM IBL 环境反射与大气天空**：`src/engine/lighting.js` 基于 `PMREMGenerator` 生成实时环境贴图，结合 Rayleigh/Mie + FBM 动态云层天空着色器，支持顶栏 **「昼 / 昏 / 夜」** 实时光照预设与夜间厂区路灯/产线补光自动切换。
- **物理玻璃与自然细部**：升级 `MeshPhysicalMaterial` 光学幕墙/叉车/观景窗；重制六轴机械臂、激光雷达 AGV 车、写实人机比例工人与多层枝叶树木；39 类未配图设备自动生成清晰工程矢量图标。
- **1:1 地面/场区校准**：严格保留 160m × 96m 九大功能区室内地坪与 360m × 260m 室外场地布局（16 排货架与 6 月台 100% 精准对齐），新增 **「温度热力 (V)」** 图层可视化全厂温场分布。

### 2. 完整落地的数字孪生闭环功能
- **3D 选中与属性检查器 (`DeviceInspector`)**：非安装模式下点击任意已安装设备显示三维线框包围盒，支持直接修改 **`bindId` 遥测绑定 ID**、分区归属、在线态，支持 **删除（`Delete`/`Backspace`）** 与 **30 步撤销（`Ctrl+Z` / `#libUndo`）**。
- **12 条可配置联动规则 (`R01`–`R12`) 与实时处置中心 (`RulesDrawer`, 快捷键 `B`)**：
  - 支持在前端动态启停规则与修改上下限阈值，并将规则同步至 Tauri 后端持久化告警引擎（浏览器端采用 `RuleEngine` + `BrowserHistoryStore` 同构运行）。
  - 提供 **冷链超温 R02 / 消防火警 R04 / 门禁锁定 R07 / 产线停机 R05** 4 组一键联动演练与 3D 物理执行器闭环反馈（冷库电动门抬升、喷淋水雾+闪灯警报柱、P1/P2 产线实时停机）。
  - 支持 **P0/P1/P2 级别过滤**、**告警确认 (`ack`)** 与点击一键飞向故障所在区位/设备。
- **九大功能区 & 全流程检测大屏 (`InspectionScreen`, 快捷键 `O`)**：
  - 完整对齐 **P 生产 / Q 质检 / A 仓储 / B 冷链 / C 分拣 / D 门禁 / E 办公 / F 安防 / M 机房** 9 大机位。
  - 检测大屏直连实时遥测、规则告警与 `lineState`，支持在屏内直接控制 P1/P2 产线启停、点击设备巡检行 3D 聚焦以及告警处置确认。
- **多指标历史趋势与双端导出**：右侧面板支持切换 `温度 / 冷链 / 湿度 / PM2.5 / CO2`，展示 Min/Avg/Max 统计与实时历史 CSV 导出；Tauri 桌面端支持日志目录定位与开机自启开关。

### 3. 12 条联动规则一览

| 编号 | 规则名称 | 分区 | 级别 | 默认阈值 | 3D 物理与界面联动 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| R01 | A区高温排风 | A | P1 | `temp < 0` 或 `> 30 ℃` | 启动排风扇与新风降温 |
| R02 | B区冷链超温闭环 | B | P0 | `cold < 2` 或 `> 8 ℃` | 关闭冷库平移门 + 加密制冷 |
| R03 | A区湿度越限调节 | A | P2 | `humidity < 20` 或 `> 80 %` | 联动加湿/除湿机组 |
| R04 | F区烟雾火警联动 | F | P0 | `smoke > 1` | 声光爆闪 + 喷淋启动 + 门禁应急全开 |
| R05 | 火焰探测应急 | F | P0 | `flame > 1` | 紧急消防喷淋 + 产线急停 |
| R06 | 燃气/LPG 泄漏排烟 | F | P0 | `gas > 50` | 排烟天窗与强排风机全速启动 |
| R07 | D区非法刷卡锁定 | D | P1 | `access_fail > 3` | 电磁锁锁定 + 蜂鸣声光告警 |
| R08 | 紧急疏散门禁全开 | D | P0 | `emergency > 1` | 全区自动门与摆臂闸机强制常开 |
| R09 | PM2.5 超标净化 | A | P1 | `pm25 > 75` | 空气净化与新风系统提速 |
| R10 | CO2 浓度超标换气 | A | P1 | `co2 > 1000` | 联动顶棚排风换气 |
| R11 | 冷链低温防冻保护 | B | P1 | `cold < 2 ℃` | 启动冷库辅助加热防冻 |
| R12 | 液位异常联动 | P | P2 | `level < 10` 或 `> 90 %` | 水泵启停与液位保护联动 |

---

## 本地开发与校验

> 仓库保留 `.npmrc` 与 `.cargo/config.toml`（国内镜像）以保障国内开发速度；GitHub Actions 会在运行时临时切换为官方全球源，不会污染仓库提交。

```bash
# 1. 安装前端依赖
npm ci

# 2. 启动前端调试（浏览器模式，端口 1420）
npm run dev

# 3. 代码规范 / 类型检查 / 单元测试 / 生产构建
npm run lint
npm run typecheck
npm run test
npm run build

# 4. 浏览器 WebGL E2E 冒烟测试（SwiftShader 软件渲染）
npm run test:e2e

# 5. Rust 后端检查与单测
cd src-tauri
cargo check && cargo test && cargo clippy -- -D warnings

# 6. Tauri 桌面端调试与本地打包（Windows / Linux / macOS）
npm run tauri:dev
npm run tauri:build
```

---

## GitHub 在线编译与发布指南

> 注意：Vite 生产包使用标准 ES Module（`<script type="module">`），直接用浏览器以 `file://` 双击打开 `dist/index.html` 会被浏览器同源策略拦截导致白屏；请使用以下 **Tauri 单文件 EXE**、**GitHub Pages 在线地址** 或本地 `npm run preview` 打开。

本仓库 `.github/workflows/` 已内置完整自动化流水线，无需本地配置交叉编译工具链即可直接在 GitHub 云端完成桌面端与 Web 端编译分发：

1. **自动质量门禁与单文件 EXE 在线编译（`.github/workflows/ci.yml`）**
   - `push` / `pull_request` 自动触发：`ESLint + TypeScript + Vitest + Vite Build`、`Playwright Chromium SwiftShader E2E`、`Ubuntu + Windows 双平台 Rust check/test/clippy`。
   - Windows Runner 会直接执行 `npm run tauri:build:portable`（`tauri build --no-bundle`），将前端页面与 Rust 后端完整打成免安装单文件 `iot-twin-warehouse-v6.0.0-windows-x64-portable.exe`（附带 `SHA256SUMS.txt`），作为 CI Artifact **`iot-twin-warehouse-windows-x64-portable-exe`** 直接下载运行。
2. **一键在线编译全平台安装包（`.github/workflows/release.yml`）**
   - 打开仓库 **Actions → `GitHub 在线编译与桌面安装包发布` → `Run workflow`**：
     - `platforms`：`windows-only`（Windows 单文件便携版 `.exe` + NSIS/MSI 安装包）、`windows-linux`（Windows + Ubuntu `.deb`/`.AppImage`）或 `all`（全三端含 macOS `.dmg`）。
     - `publish_release`：勾选 `true` 将自动汇总全平台安装包与 `SHA256SUMS.txt` 并创建 GitHub Release；不勾选则直接在本次 Workflow Run 页面底部的 **Artifacts** 下载。
   - 或者推送形如 `git tag v6.0.0 && git push origin v6.0.0` 的语义化版本 Tag，自动完成三端编译并发布正式 Release。
3. **Web 在线预览版（`.github/workflows/deploy-pages.yml`）**
   - 合并至 `main` 或手动触发，自动以相对路径 `--base="./"` 打包并推送至 `gh-pages` 分支，同步适配 GitHub Pages 在线访问（仓库 **Settings → Pages → Source** 选择 **`Deploy from a branch` → `gh-pages` / `/ (root)`**；若仓库为 Private 且账户处于 GitHub Free 计划，需将仓库设为 Public 或升级套餐后即可公开访问 Pages URL）。

