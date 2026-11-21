/* ============================================================
 * useIot — 数据接入桥（Vue 3 组合式函数）
 *
 * 三条数据通道，接口一致：
 *   A) Tauri / Rust : WebSocket / TCP / 本地串口（仿真平台虚拟设备）
 *   B) 浏览器降级   : 原生 WebSocket + Web Serial
 *
 * 每一帧数据统一走 appendLog()：
 *   1) console.log 打印  2) 响应式日志列表（DataConsole.vue）
 *   3) JSON 遥测联动右侧环境读数 / 机房大屏 / 3D 场景光环
 *   4) Rust 侧同时落盘 + 告警规则 + SQLite 历史库
 * ============================================================ */
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { ENV_FIELDS, explicitLevel, parseTelemetry } from './protocol';

const IN_TAURI = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const MAX_LINES = 400;
const MAX_ALERTS = 50;
const DEFAULT_WS = 'ws://127.0.0.1:9001';
const DEFAULT_TCP = '127.0.0.1:8000';

/* ---------------- 小工具 ---------------- */
function pad(n, w) { n = String(n); while (n.length < (w || 2)) n = '0' + n; return n; }
function stamp() {
  const d = new Date();
  return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + '.' + pad(d.getMilliseconds(), 3);
}
function nowTag() {
  const d = new Date();
  return '' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '_' +
    pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
}
function demoPayload() {
  const zones = ['A', 'B', 'C', 'D', 'E', 'F'];
  const zone = zones[Math.floor(Math.random() * zones.length)];
  return '{"device":"TEMP-' + zone + '01","zone":"' + zone + '","temp":' + (21.8 + Math.random() * 1.4).toFixed(1) +
    ',"humidity":' + (52 + Math.floor(Math.random() * 6)) +
    ',"pm25":' + (24 + Math.floor(Math.random() * 12)) + ',"ts":"' + new Date().toISOString() + '"}';
}

export function useIot() {
  const logs = ref([]);
  const status = reactive({
    ws_connected: false, tcp_connected: false, serial_connected: false,
    ws_url: DEFAULT_WS, tcp_addr: DEFAULT_TCP, serial_port: '', log_path: ''
  });
  const rxCount = ref(0);
  const ports = ref([]);
  const paused = ref(false);
  const dataMode = ref('demo');
  const alerts = ref([]);
  const latestAlert = ref(null);
  const historyPoints = ref([]);

  /* 跨渲染保持的可变状态 */
  let lastId = 0;
  const seen = Object.create(null);
  const buffer = [];
  let lastSceneEvent = 0;
  let lastDashRefresh = 0;
  let realFrames = 0;
  let autoLiveTimer = null;
  let autoLiveDone = false;
  let alertTimer = null;
  let historyTimer = null;
  let unlistens = [];
  let pollTimer = null;

  /* 浏览器降级后端状态 */
  const b = {
    ws: null, wsOpen: false, ports: [], port: null, reader: null,
    writer: null, closing: false, connected: false, portName: '', baud: 9600
  };

  /* ---------------- 遥测 → 场景 / 读数 ---------------- */
  function writeEnv(t) {
    ENV_FIELDS.forEach((field) => {
      const value = t.metrics[field.metric];
      if (typeof value !== 'number' || !Number.isFinite(value)) return;
      const el = document.getElementById(field.id);
      if (!el) return;
      const text = Number.isInteger(value) ? String(value) : value.toFixed(1);
      el.textContent = text + field.unit;
    });
  }

  function handleTelemetry(text, src) {
    const t = parseTelemetry(text);
    if (!t) return;

    writeEnv(t);
    try {
      if (window.WH && window.WH.state) window.WH.state.hasRealData = true;
    } catch (e) { /* 场景尚未就绪 */ }

    const level = explicitLevel(t);
    try {
      if (window.WH && window.WH.IOT) window.WH.IOT.pulse(t.device, t.zone, level);
    } catch (e) { /* 场景尚未就绪 */ }

    /* 大屏是 CanvasTexture 重绘 + 纹理上传，高频数据必须节流 */
    const now = Date.now();
    if (now - lastDashRefresh > 1500) {
      lastDashRefresh = now;
      try {
        if (window.WH && window.WH.DASH && window.WH.DASH.refresh) window.WH.DASH.refresh();
      } catch (e) { /* ignore */ }
    }

    pushSceneEvent(text, level);
    if (src !== 'DEMO') noteRealFrame();
  }

  function pushSceneEvent(text, level) {
    const now = Date.now();
    if (now - lastSceneEvent < 1500) return;
    lastSceneEvent = now;
    const box = document.getElementById('events');
    if (!box) return;
    const li = document.createElement('li');
    li.className = level ? 'warn' : 'ok';
    const time = document.createElement('time');
    const d = new Date();
    time.textContent = pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    const span = document.createElement('span');
    const tag = document.createElement('span');
    tag.className = 'ev-tag';
    tag.textContent = level ? ('[' + level + ']') : '[IOT]';
    span.appendChild(tag);
    span.appendChild(document.createTextNode('实时数据 · ' + String(text).slice(0, 46)));
    li.appendChild(time); li.appendChild(span);
    box.insertBefore(li, box.firstChild);
    while (box.children.length > 5) box.removeChild(box.lastChild);
  }

  /* 连续 5 帧真实数据后自动接管，避免演示模拟值覆盖真实读数 */
  function noteRealFrame() {
    if (dataMode.value === 'live' || autoLiveDone) return;
    realFrames++;
    if (realFrames < 5 || autoLiveTimer) return;
    autoLiveTimer = setTimeout(() => {
      autoLiveTimer = null;
      if (dataMode.value === 'live' || autoLiveDone) return;
      applyDataMode('live', true);
      appendLog('SYS', 'INFO', '检测到持续真实数据，已自动切换到实时模式（模拟数据静默）');
    }, 1500);
  }

  /* ---------------- 日志中枢 ---------------- */
  function appendLog(src, dir, text, id) {
    text = String(text === undefined || text === null ? '' : text);
    if (text.length > 4096) text = text.slice(0, 4096) + ' …[截断]';
    const key = (id !== undefined && id !== null) ? 'r' + id : null;
    if (key) {
      if (seen[key]) return;
      seen[key] = 1;
      if (Number(id) > lastId) lastId = Number(id);
    }
    const line = '[' + stamp() + '] [' + src + '] [' + dir + '] ' + text;
    buffer.push(line);
    if (buffer.length > 4000) buffer.shift();

    try {
      console.log('%c[' + stamp() + '][' + src + '][' + dir + ']', 'color:#35c5f1;font-weight:600', text);
    } catch (e) { console.log(line); }

    if (dir === 'RX') rxCount.value++;
    if (paused.value) return;

    if (logs.value.length >= MAX_LINES) logs.value = logs.value.slice(logs.value.length - MAX_LINES + 1);
    logs.value.push({
      key: key || 'x' + Date.now() + Math.random(),
      ts: stamp(), src: String(src), dir: String(dir), text
    });

    if (dir === 'RX' && src !== 'ALERT') handleTelemetry(text, src);
  }

  /* ---------------- 状态 ---------------- */
  function localStatus() {
    return {
      ws_connected: b.wsOpen,
      tcp_connected: false,
      serial_connected: b.connected,
      ws_url: DEFAULT_WS,
      tcp_addr: '',
      serial_port: b.portName,
      log_path: '浏览器模式 · 日志在控制台，可导出 .log'
    };
  }
  function applyStatus(s) { if (s) Object.assign(status, s); }

  /* ---------------- 浏览器降级后端 ---------------- */
  function bWsConnect(url) {
    return new Promise((resolve, reject) => {
      if (b.wsOpen) { reject(new Error('WebSocket 已连接')); return; }
      if (!url) { reject(new Error('请填写 WebSocket 地址')); return; }
      try { b.ws = new WebSocket(url); } catch (e) { reject(e); return; }
      appendLog('WS', 'INFO', '正在连接 ' + url);
      b.ws.onopen = () => { b.wsOpen = true; appendLog('WS', 'INFO', '连接已建立 · ' + url); applyStatus(localStatus()); };
      b.ws.onmessage = (ev) => {
        if (typeof ev.data === 'string') appendLog('WS', 'RX', ev.data);
        else if (ev.data instanceof ArrayBuffer) appendLog('WS', 'RX', '[BIN] ' + ev.data.byteLength + ' bytes');
        else appendLog('WS', 'RX', String(ev.data));
      };
      b.ws.onerror = () => appendLog('WS', 'ERR', 'WebSocket 连接错误（请确认服务端已启动）');
      b.ws.onclose = (e) => { b.wsOpen = false; appendLog('WS', 'INFO', '连接关闭 code=' + e.code); applyStatus(localStatus()); };
      resolve();
    });
  }
  function bWsDisconnect() {
    if (b.ws) { try { b.ws.close(); } catch (e) { /* ignore */ } }
    b.ws = null; b.wsOpen = false;
    appendLog('WS', 'INFO', '已主动断开');
    applyStatus(localStatus());
    return Promise.resolve();
  }
  function bWsSend(text) {
    if (!b.wsOpen || !b.ws) return Promise.reject(new Error('WebSocket 未连接'));
    try { b.ws.send(text); appendLog('WS', 'TX', text); return Promise.resolve(); }
    catch (e) { return Promise.reject(e); }
  }

  function bSerialList() {
    if (!navigator.serial) {
      appendLog('SERIAL', 'ERR', '当前环境不支持 Web Serial；请用 Tauri 客户端，或在 Edge/Chrome 的 localhost 页面打开');
      return Promise.resolve([]);
    }
    return navigator.serial.getPorts().then((list) => {
      b.ports = list;
      return list.map((p, i) => {
        const info = p.getInfo ? p.getInfo() : {};
        return {
          port_name: 'WEB-' + (i + 1),
          port_type: 'Web Serial',
          vid: info.usbVendorId ? '0x' + info.usbVendorId.toString(16) : '',
          pid: info.usbProductId ? '0x' + info.usbProductId.toString(16) : '',
          manufacturer: '已授权设备', product: ''
        };
      });
    });
  }
  function bReadLoop() {
    if (!b.port || !b.port.readable) return;
    b.reader = b.port.readable.getReader();
    const dec = new TextDecoder();
    let pending = '';
    (function pump() {
      b.reader.read().then((r) => {
        if (r.done) { if (!b.closing) appendLog('SERIAL', 'INFO', '串口数据流结束'); return; }
        pending += dec.decode(r.value, { stream: true });
        const lines = pending.split(/\r?\n/);
        pending = lines.pop();
        lines.forEach((l) => { if (l.length) appendLog('SERIAL', 'RX', l); });
        if (!b.closing) pump();
      }).catch((e) => {
        if (!b.closing) appendLog('SERIAL', 'ERR', '读取失败：' + (e && e.message ? e.message : e));
      });
    })();
  }
  function bSerialOpen(name, baud) {
    if (!navigator.serial) return Promise.reject(new Error('当前环境不支持 Web Serial'));
    const idx = parseInt(String(name).replace(/[^0-9]/g, ''), 10) - 1;
    const p = b.ports[idx];
    if (!p) return Promise.reject(new Error('未找到串口，请先点击 + 添加设备'));
    b.portName = name; b.baud = Number(baud) || 9600;
    return p.open({ baudRate: b.baud }).then(() => {
      b.port = p; b.closing = false; b.connected = true;
      b.writer = p.writable.getWriter();
      appendLog('SERIAL', 'INFO', '串口已打开 ' + b.portName + ' @ ' + b.baud + ' baud');
      applyStatus(localStatus());
      bReadLoop();
    });
  }
  function bSerialClose() {
    b.closing = true; b.connected = false;
    try { if (b.reader) b.reader.cancel(); } catch (e) { /* ignore */ }
    try { if (b.writer) { b.writer.releaseLock(); b.writer = null; } } catch (e) { /* ignore */ }
    try { if (b.port) b.port.close(); } catch (e) { /* ignore */ }
    b.port = null; b.reader = null;
    appendLog('SERIAL', 'INFO', '串口已关闭');
    applyStatus(localStatus());
    return Promise.resolve();
  }
  function bSerialWrite(data) {
    if (!b.writer) return Promise.reject(new Error('串口未打开'));
    return b.writer.write(new TextEncoder().encode(data)).then(() => {
      appendLog('SERIAL', 'TX', data);
    });
  }

  function browserInvoke(cmd, args) {
    args = args || {};
    switch (cmd) {
      case 'iot_status': return Promise.resolve(localStatus());
      case 'poll_logs': return Promise.resolve([]);
      case 'log_path': return Promise.resolve(localStatus().log_path);
      case 'inject_demo': appendLog('DEMO', 'RX', args.text || demoPayload()); return Promise.resolve();
      case 'ws_connect': return bWsConnect(args.url);
      case 'ws_disconnect': return bWsDisconnect();
      case 'ws_send': return bWsSend(args.text);
      case 'serial_list': return bSerialList();
      case 'serial_open': return bSerialOpen(args.port, args.baud);
      case 'serial_close': return bSerialClose();
      case 'serial_write': return bSerialWrite(args.data);
      case 'tcp_connect':
      case 'tcp_disconnect':
      case 'tcp_send':
        return Promise.reject(new Error('浏览器模式不支持 TCP，请使用 Tauri 桌面客户端'));
      case 'alerts_recent': return Promise.resolve([]);
      case 'alerts_reset': return Promise.resolve();
      case 'history_query': return Promise.resolve([]);
      case 'history_clear': return Promise.resolve();
      default: return Promise.reject(new Error('浏览器模式不支持命令：' + cmd));
    }
  }

  /* ---------------- invoke / 状态刷新 / 命令调用 ---------------- */
  function invokeCmd(cmd, args) {
    return IN_TAURI ? invoke(cmd, args || {}) : browserInvoke(cmd, args);
  }
  function refreshStatus() {
    return invokeCmd('iot_status', {}).then(applyStatus).catch(() => { });
  }
  function call(cmd, args) {
    return invokeCmd(cmd, args || {}).then((res) => {
      if (['ws_connect', 'ws_disconnect', 'tcp_connect', 'tcp_disconnect', 'serial_open', 'serial_close'].includes(cmd)) {
        setTimeout(refreshStatus, 150);
      }
      return res;
    }).catch((err) => {
      const msg = err && (err.message || err) ? (err.message || err) : String(err);
      appendLog('SYS', 'ERR', cmd + ' → ' + msg);
      setTimeout(refreshStatus, 150);
    });
  }
  function refreshPorts() {
    return call('serial_list', {}).then((list) => {
      ports.value = list || [];
      return list || [];
    });
  }

  function serialAdd() {
    if (IN_TAURI) return Promise.resolve();
    if (!navigator.serial) {
      appendLog('SERIAL', 'ERR', '当前环境不支持 Web Serial');
      return Promise.resolve();
    }
    return navigator.serial.requestPort().then(() => {
      appendLog('SERIAL', 'INFO', '已授权新串口设备');
      return refreshPorts();
    }).catch((e) => { appendLog('SERIAL', 'ERR', e.message || String(e)); });
  }

  /* ---------------- 数据源模式 ---------------- */
  function applyDataMode(mode, silent) {
    const next = (mode === 'live' || mode === 'mixed') ? mode : 'demo';
    dataMode.value = next;
    autoLiveDone = true;
    realFrames = 0;
    if (autoLiveTimer) { clearTimeout(autoLiveTimer); autoLiveTimer = null; }
    try { if (window.WH && window.WH.setDataMode) window.WH.setDataMode(next); } catch (e) { /* ignore */ }
    try { if (window.WH && window.WH.IOT) window.WH.IOT.clear(); } catch (e) { /* ignore */ }

    alerts.value = [];
    latestAlert.value = null;
    historyPoints.value = [];
    if (IN_TAURI) {
      invoke('alerts_reset').catch(() => { });
      invoke('history_clear').catch(() => { });
    }
    if (!silent) {
      appendLog('SYS', 'INFO', '数据源模式：' + (next === 'live' ? '实时' : next === 'mixed' ? '混合' : '演示'));
    }
    setTimeout(loadHistory, 300);
  }

  /* ---------------- 历史数据 / 曲线 ---------------- */
  function loadHistory() {
    if (!IN_TAURI) return;
    invoke('history_query', { metric: 'temp', minutes: 60, limit: 80 })
      .then((points) => {
        if (!Array.isArray(points) || points.length < 2) return;
        historyPoints.value = points;
        try { if (window.WH && window.WH.setSparkSeries) window.WH.setSparkSeries(points); } catch (e) { /* ignore */ }
      })
      .catch(() => { });
  }
  function clearHistory() {
    historyPoints.value = [];
    if (IN_TAURI) invoke('history_clear').catch(() => { });
    appendLog('SYS', 'INFO', '历史数据已清空');
  }
  async function exportHistory() {
    if (!IN_TAURI) {
      appendLog('SYS', 'ERR', '浏览器模式暂不支持历史导出，请在桌面端使用');
      return;
    }
    try {
      const { save } = await import('@tauri-apps/plugin-dialog');
      const path = await save({
        defaultPath: 'history_' + nowTag() + '.csv',
        filters: [{ name: 'CSV 文件', extensions: ['csv'] }]
      });
      if (!path) return;
      const n = await invoke('history_export', { path, minutes: 120 });
      appendLog('SYS', 'INFO', '历史数据已导出（' + n + ' 行）：' + path);
    } catch (e) {
      appendLog('SYS', 'ERR', '历史导出失败：' + (e.message || e));
    }
  }

  /* ---------------- 部署方案 ---------------- */
  async function exportDeployment() {
    const wh = window.WH;
    if (!wh || !wh.INSTALL || !wh.INSTALL.exportJSON) {
      appendLog('SYS', 'ERR', '场景尚未就绪，无法导出部署方案');
      return;
    }
    const text = wh.INSTALL.exportJSON();
    if (!IN_TAURI) {
      const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'warehouse_deployment_' + nowTag() + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      appendLog('SYS', 'INFO', '部署方案已导出（浏览器下载）');
      return;
    }
    try {
      const { save } = await import('@tauri-apps/plugin-dialog');
      const path = await save({
        defaultPath: 'warehouse_deployment_' + nowTag() + '.json',
        filters: [{ name: '部署方案 JSON', extensions: ['json'] }]
      });
      if (!path) return;
      await invoke('save_text_file', { path, text });
      appendLog('SYS', 'INFO', '部署方案已导出：' + path);
    } catch (e) {
      appendLog('SYS', 'ERR', '部署方案导出失败：' + (e.message || e));
    }
  }

  function importDeployment() {
    const wh = window.WH;
    if (!wh || !wh.INSTALL || !wh.INSTALL.importJSON) {
      appendLog('SYS', 'ERR', '场景尚未就绪，无法导入部署方案');
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          wh.INSTALL.importJSON(String(reader.result));
          appendLog('SYS', 'INFO', '部署方案已导入');
        } catch (e) {
          appendLog('SYS', 'ERR', '部署方案导入失败：' + (e.message || e));
        }
      };
      reader.readAsText(file);
    };
    input.click();
  }

  function resetAll() {
    try { localStorage.removeItem('wb.install.v1'); } catch (e) { /* ignore */ }
    const wh = window.WH;
    try {
      if (wh && wh.INSTALL && wh.INSTALL.clearAll) wh.INSTALL.clearAll();
      if (wh && wh.IOT) wh.IOT.clear();
      if (wh && wh.setDataMode) wh.setDataMode('demo');
      if (wh && wh.VIEWS && wh.selectView) wh.selectView(wh.VIEWS[0], true);
    } catch (e) { /* ignore */ }
    dataMode.value = 'demo';
    alerts.value = [];
    latestAlert.value = null;
    historyPoints.value = [];
    logs.value = [];
    buffer.length = 0;
    rxCount.value = 0;
    if (IN_TAURI) {
      invoke('alerts_reset').catch(() => { });
      invoke('history_clear').catch(() => { });
    }
    appendLog('SYS', 'INFO', '已重置：设备部署 / 日志 / 历史 / 告警 / 视角');
  }

  /* ---------------- 日志导出 ---------------- */
  async function exportLog() {
    const text = buffer.join('\r\n') + '\r\n';
    if (IN_TAURI) {
      try {
        const { save } = await import('@tauri-apps/plugin-dialog');
        const path = await save({
          defaultPath: 'iot_data_' + nowTag() + '.log',
          filters: [{ name: '日志文件', extensions: ['log', 'txt'] }]
        });
        if (!path) return;
        await invoke('save_log_as', { path, text });
        appendLog('SYS', 'INFO', '日志已导出：' + path);
      } catch (e) {
        call('save_log', { text }).then((p) => { if (p) appendLog('SYS', 'INFO', '日志已导出：' + p); });
      }
    } else {
      try {
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'iot_data_' + nowTag() + '.log';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 3000);
        appendLog('SYS', 'INFO', '日志已导出（浏览器下载）');
      } catch (e) { appendLog('SYS', 'ERR', '导出失败：' + (e.message || e)); }
    }
  }

  /* ---------------- 对外动作 ---------------- */
  const actions = {
    wsConnect: (url) => call('ws_connect', { url: (url || '').trim() }),
    wsDisconnect: () => call('ws_disconnect', {}),
    wsSend: (text) => call('ws_send', { text }),
    tcpConnect: (addr) => call('tcp_connect', { addr: (addr || '').trim() }),
    tcpDisconnect: () => call('tcp_disconnect', {}),
    tcpSend: (text) => call('tcp_send', { text }),
    serialOpen: (port, baud) => call('serial_open', { port, baud: Number(baud) }),
    serialClose: () => call('serial_close', {}),
    serialWrite: (data) => call('serial_write', { data }),
    serialAdd,
    refreshPorts,
    injectDemo: () => call('inject_demo', { text: demoPayload() }),
    setDataMode: (mode) => applyDataMode(mode, false),
    dismissAlert: () => { latestAlert.value = null; },
    loadHistory,
    clearHistory,
    exportHistory,
    exportDeployment,
    importDeployment,
    resetAll,
    exportLog,
    clearLogs: () => {
      logs.value = [];
      buffer.length = 0;
      rxCount.value = 0;
      /* 不重置 lastId：避免 Rust 增量轮询重放旧数据 */
    },
    togglePause: () => {
      paused.value = !paused.value;
      if (!paused.value) appendLog('SYS', 'INFO', '日志显示已恢复');
    }
  };

  /* ---------------- 启动 ---------------- */
  onMounted(() => {
    appendLog('SYS', 'INFO', '数据接入控制台已启动 · 后端 = ' + (IN_TAURI ? 'TAURI / RUST' : 'BROWSER / FALLBACK'));

    if (IN_TAURI) {
      appendLog('SYS', 'INFO', 'Rust 侧同步写入 iot_data.log / history.db 并 println! 输出到启动终端');
      listen('iot://log', (e) => {
        const p = (e && e.payload) || {};
        appendLog(p.source, p.direction, p.text, p.id);
      }).then((u) => { if (unlistens) unlistens.push(u); else u(); });

      listen('iot://status', (e) => applyStatus(e && e.payload))
        .then((u) => { if (unlistens) unlistens.push(u); else u(); });

      listen('iot://alert', (e) => {
        const p = (e && e.payload) || {};
        latestAlert.value = p;
        alerts.value = [p].concat(alerts.value).slice(0, MAX_ALERTS);
        try { if (window.WH && window.WH.IOT) window.WH.IOT.pulse(p.device, p.zone, p.level); } catch (err) { /* ignore */ }
        if (alertTimer) clearTimeout(alertTimer);
        alertTimer = setTimeout(() => { latestAlert.value = null; alertTimer = null; }, 6000);
      }).then((u) => { if (unlistens) unlistens.push(u); else u(); });

      pollTimer = setInterval(() => {
        invoke('poll_logs', { since: lastId }).then((list) => {
          (list || []).forEach((p) => appendLog(p.source, p.direction, p.text, p.id));
        }).catch(() => { });
        refreshStatus();
      }, 800);

      invoke('alerts_recent', { limit: 20 })
        .then((list) => { if (Array.isArray(list)) alerts.value = list; })
        .catch(() => { });

      loadHistory();
      historyTimer = setInterval(loadHistory, 12000);
    } else {
      appendLog('SYS', 'INFO', '浏览器降级模式：WebSocket 原生 API，串口 Web Serial；TCP 需使用桌面客户端');
      applyStatus(localStatus());
    }

    refreshPorts();
    refreshStatus();

    /* 调试 / 演示快捷参数：?demo=1 / ?autows=1 / ?autotcp=127.0.0.1:8000 */
    const qs = new URLSearchParams(window.location.search || '');
    if (qs.get('demo') === '1') setTimeout(() => actions.injectDemo(), 700);
    const autoWs = qs.get('autows');
    if (autoWs) setTimeout(() => call('ws_connect', { url: autoWs === '1' ? DEFAULT_WS : autoWs }), 1200);
    const autoTcp = qs.get('autotcp');
    if (autoTcp) setTimeout(() => call('tcp_connect', { addr: autoTcp === '1' ? DEFAULT_TCP : autoTcp }), 1200);
  });

  onBeforeUnmount(() => {
    if (pollTimer) clearInterval(pollTimer);
    if (historyTimer) clearInterval(historyTimer);
    if (autoLiveTimer) clearTimeout(autoLiveTimer);
    if (alertTimer) clearTimeout(alertTimer);
    if (unlistens) unlistens.forEach((u) => u());
    unlistens = null;
  });

  /* reactive() 会自动解包内层 ref：消费方直接 iot.logs / iot.rxCount 取值 */
  return reactive({
    mode: IN_TAURI ? 'TAURI / RUST' : 'BROWSER / FALLBACK',
    isTauri: IN_TAURI,
    logs, rxCount, paused, status, ports,
    dataMode, alerts, latestAlert, historyPoints,
    actions
  });
}

export default useIot;
