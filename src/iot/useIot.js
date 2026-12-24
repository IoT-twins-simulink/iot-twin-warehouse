/* ============================================================
 * useIot — V6.0 数据接入桥（Vue 3 组合式函数）
 *
 * 1) Tauri / Rust（WS / TCP / 串口）与浏览器降级（WS / Web Serial）双端一致；
 * 2) 浏览器端集成 RuleEngine（12 条联动规则）与 BrowserHistoryStore（查询/统计/CSV）；
 * 3) 对接 Rust 后端全部 command（含 history_stats / history_recent / open_log_dir /
 *    set_autostart / autostart_enabled / alerts_rules_get / alerts_rules_set / alerts_ack）；
 * 4) 实时同步 3D 场景：安装设备绑定更新、执行器物理联动、动态看板与温度热力图。
 * ============================================================ */
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { explicitLevel, parseTelemetry } from './protocol';
import { ZONES_META } from './factoryMeta.js';
import { BrowserHistoryStore, RuleEngine, buildDrillPayload } from './rules';

const IN_TAURI = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const MAX_LINES = 400;
const MAX_ALERTS = 80;
const DEFAULT_WS = 'ws://127.0.0.1:9001';
const DEFAULT_TCP = '127.0.0.1:8000';

const METRIC_DOM_MAP = [
  { metric: 'temp', id: 'envA', unit: ' ℃' },
  { metric: 'cold', id: 'envB', unit: ' ℃' },
  { metric: 'humidity', id: 'envH', unit: ' %' },
  { metric: 'pm25', id: 'envP', unit: ' μg/m³' }
];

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
  const zones = ['A', 'B', 'C', 'D', 'E', 'F', 'P', 'Q', 'M'];
  const zone = zones[Math.floor(Math.random() * zones.length)];
  const temp = zone === 'B' ? +(3.8 + Math.random() * 1.4).toFixed(1) : +(21.8 + Math.random() * 2.2).toFixed(1);
  const body = {
    device: (zone === 'B' ? 'COLD-' : 'TEMP-') + zone + '01',
    zone,
    humidity: 50 + Math.floor(Math.random() * 10),
    pm25: 22 + Math.floor(Math.random() * 14),
    co2: 410 + Math.floor(Math.random() * 160),
    ts: new Date().toISOString()
  };
  if (zone === 'B') body.cold = temp;
  else body.temp = temp;
  return JSON.stringify(body);
}

function initialZoneTelemetry() {
  const obj = {};
  ZONES_META.forEach((z) => {
    obj[z.id] = {
      temp: z.baseTemp,
      cold: z.id === 'B' ? z.baseTemp : undefined,
      humidity: z.baseHum,
      pm25: 28,
      co2: 420
    };
  });
  return obj;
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
  const historyStats = reactive({ count: 0, min: 0, max: 0, avg: 0 });
  const historyRecentRows = ref([]);
  const selectedMetric = ref('temp');
  const zoneTelemetry = reactive(initialZoneTelemetry());
  const autostart = ref(false);
  const selectedDevice = ref(null);
  const activeDrill = ref('');
  const lightPreset = ref('day');

  const ruleEngine = new RuleEngine();
  const browserHistory = new BrowserHistoryStore();
  const rules = ref(ruleEngine.getRules());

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
  let busAttached = false;

  const b = {
    ws: null, wsOpen: false, ports: [], port: null, reader: null,
    writer: null, closing: false, connected: false, portName: '', baud: 9600
  };

  function syncGlobals() {
    try {
      if (window.WH) {
        window.WH.TELEMETRY = zoneTelemetry;
        window.WH.ALERTS = alerts.value;
      }
    } catch (e) { /* ignore */ }
  }

  function pushAlertEntry(a) {
    latestAlert.value = a;
    alerts.value = [a].concat(alerts.value).slice(0, MAX_ALERTS);
    syncGlobals();
    try {
      if (window.WH && window.WH.IOT) {
        window.WH.IOT.pulse(a.device, a.zone, a.level);
        if (window.WH.IOT.applyLinkage) window.WH.IOT.applyLinkage(a);
      }
    } catch (err) { /* ignore */ }
    if (alertTimer) clearTimeout(alertTimer);
    alertTimer = setTimeout(() => { latestAlert.value = null; alertTimer = null; }, 6500);
  }

  function writeEnv(t) {
    METRIC_DOM_MAP.forEach((field) => {
      const value = t.metrics[field.metric];
      if (typeof value !== 'number' || !Number.isFinite(value)) return;
      const el = document.getElementById(field.id);
      if (!el) return;
      const text = Number.isInteger(value) ? String(value) : value.toFixed(1);
      el.textContent = text + field.unit;
    });
  }

  function updateZoneState(t) {
    const z = t.zone && zoneTelemetry[t.zone]
      ? t.zone
      : (typeof t.metrics.cold === 'number' ? 'B' : 'A');
    const bucket = zoneTelemetry[z];
    if (!bucket) return;
    if (typeof t.metrics.temp === 'number') bucket.temp = t.metrics.temp;
    if (typeof t.metrics.cold === 'number') {
      bucket.cold = t.metrics.cold;
      if (z === 'B') bucket.temp = t.metrics.cold;
    }
    if (typeof t.metrics.humidity === 'number') bucket.humidity = t.metrics.humidity;
    if (typeof t.metrics.pm25 === 'number') bucket.pm25 = t.metrics.pm25;
    if (typeof t.metrics.co2 === 'number') bucket.co2 = t.metrics.co2;
    syncGlobals();
  }

  function handleTelemetry(text, src) {
    const t = parseTelemetry(text);
    if (!t) return;

    writeEnv(t);
    updateZoneState(t);

    try {
      if (window.WH && window.WH.state) window.WH.state.hasRealData = true;
    } catch (e) { /* ignore */ }

    const level = explicitLevel(t);
    try {
      if (window.WH && window.WH.IOT) window.WH.IOT.pulse(t.device, t.zone, level);
      if (window.WH && window.WH.INSTALL && window.WH.INSTALL.updateFromTelemetry) {
        window.WH.INSTALL.updateFromTelemetry(t);
      }
      if (window.WH && window.WH.refreshHeatmap) window.WH.refreshHeatmap();
    } catch (e) { /* ignore */ }

    if (!IN_TAURI) {
      browserHistory.record(t);
      const fired = ruleEngine.evaluate(t);
      if (fired.length) {
        rules.value = ruleEngine.getRules();
        fired.forEach((a) => {
          pushAlertEntry(a);
          appendLog('ALERT', 'WARN', `[${a.level}] ${a.device} · ${a.metric}=${a.value ?? '-'} · ${a.message}`);
        });
      }
      loadHistory();
    }

    const now = Date.now();
    if (now - lastDashRefresh > 1400) {
      lastDashRefresh = now;
      try {
        if (window.WH && window.WH.DASH && window.WH.DASH.refresh) window.WH.DASH.refresh();
        if (window.WH && window.WH.refreshDynamicScreens) window.WH.refreshDynamicScreens();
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

  function localStatus() {
    return {
      ws_connected: b.wsOpen,
      tcp_connected: false,
      serial_connected: b.connected,
      ws_url: DEFAULT_WS,
      tcp_addr: '',
      serial_port: b.portName,
      log_path: '浏览器模式 · 内存历史与规则引擎已启用'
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
    if (!navigator.serial) return Promise.resolve([]);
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
        return Promise.reject(new Error('浏览器模式不支持原生 TCP，请使用 Tauri 桌面客户端'));
      case 'alerts_recent': return Promise.resolve(alerts.value);
      case 'alerts_reset':
        alerts.value = [];
        ruleEngine.reset();
        rules.value = ruleEngine.getRules();
        return Promise.resolve();
      case 'alerts_rules_get': return Promise.resolve(ruleEngine.getRules());
      case 'alerts_rules_set':
        if (Array.isArray(args.rules)) {
          ruleEngine.setRules(args.rules);
          rules.value = ruleEngine.getRules();
        }
        return Promise.resolve();
      case 'alerts_ack': return Promise.resolve(true);
      case 'history_query': return Promise.resolve(browserHistory.query(args.metric || 'temp', args.minutes || 60, args.limit || 80));
      case 'history_recent': return Promise.resolve(browserHistory.recent(args.limit || 50));
      case 'history_stats': return Promise.resolve(browserHistory.stats(args.metric || 'temp', args.minutes || 60));
      case 'history_clear': browserHistory.clear(); return Promise.resolve();
      default: return Promise.reject(new Error('浏览器模式不支持命令：' + cmd));
    }
  }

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
    Object.assign(historyStats, { count: 0, min: 0, max: 0, avg: 0 });
    historyRecentRows.value = [];
    activeDrill.value = '';
    ruleEngine.reset();
    browserHistory.clear();
    rules.value = ruleEngine.getRules();
    syncGlobals();

    if (IN_TAURI) {
      invoke('alerts_reset').catch(() => { });
      invoke('history_clear').catch(() => { });
    }
    if (!silent) {
      appendLog('SYS', 'INFO', '数据源模式：' + (next === 'live' ? '实时' : next === 'mixed' ? '混合' : '演示'));
    }
    setTimeout(loadHistory, 250);
  }

  /* ---------------- 历史数据 / 统计 / CSV ---------------- */
  function loadHistory() {
    const metric = selectedMetric.value || 'temp';
    if (!IN_TAURI) {
      const points = browserHistory.query(metric, 60, 80);
      const st = browserHistory.stats(metric, 60);
      Object.assign(historyStats, st);
      historyRecentRows.value = browserHistory.recent(20);
      if (points.length >= 2) {
        historyPoints.value = points;
        try { if (window.WH && window.WH.setSparkSeries) window.WH.setSparkSeries(points); } catch (e) { /* ignore */ }
      } else {
        historyPoints.value = [];
        try { if (window.WH && window.WH.state) window.WH.state.hasRealSpark = false; } catch (e) { /* ignore */ }
      }
      return;
    }

    invoke('history_query', { metric, minutes: 60, limit: 80 })
      .then((points) => {
        if (Array.isArray(points) && points.length >= 2) {
          historyPoints.value = points;
          try { if (window.WH && window.WH.setSparkSeries) window.WH.setSparkSeries(points); } catch (e) { /* ignore */ }
        } else {
          historyPoints.value = [];
          try { if (window.WH && window.WH.state) window.WH.state.hasRealSpark = false; } catch (e) { /* ignore */ }
        }
      })
      .catch(() => { });

    invoke('history_stats', { metric, minutes: 60 })
      .then((st) => { if (st) Object.assign(historyStats, st); })
      .catch(() => { });

    invoke('history_recent', { limit: 20 })
      .then((rows) => { if (Array.isArray(rows)) historyRecentRows.value = rows; })
      .catch(() => { });
  }

  function selectMetric(metric) {
    selectedMetric.value = metric || 'temp';
    try { if (window.WH && window.WH.state) window.WH.state.hasRealSpark = false; } catch (e) { /* ignore */ }
    loadHistory();
  }

  function clearHistory() {
    historyPoints.value = [];
    Object.assign(historyStats, { count: 0, min: 0, max: 0, avg: 0 });
    historyRecentRows.value = [];
    browserHistory.clear();
    if (IN_TAURI) invoke('history_clear').catch(() => { });
    appendLog('SYS', 'INFO', '历史数据已清空');
  }

  async function exportHistory() {
    if (!IN_TAURI) {
      const res = browserHistory.exportCsv(120);
      const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'history_' + nowTag() + '.csv';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      appendLog('SYS', 'INFO', '历史 CSV 已导出（' + res.count + ' 行，浏览器下载）');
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

  /* ---------------- 规则管理 / 告警处置 / 演练 ---------------- */
  function updateRule(rulePatch) {
    if (!rulePatch || !rulePatch.id) return;
    ruleEngine.updateRule(rulePatch.id, rulePatch);
    rules.value = ruleEngine.getRules();
    if (IN_TAURI) {
      invoke('alerts_rules_set', { rules: rules.value }).catch(() => { });
    }
    appendLog('SYS', 'INFO', `规则 ${rulePatch.id} 已更新`);
  }

  function ackAlert(id) {
    const target = alerts.value.find((a) => a.id === id);
    if (target) target.acked = true;
    if (latestAlert.value && latestAlert.value.id === id) latestAlert.value = null;
    syncGlobals();
    if (IN_TAURI) invoke('alerts_ack', { id }).catch(() => { });
    const hasPending = alerts.value.some((a) => !a.acked);
    if (!hasPending) {
      activeDrill.value = '';
      try { if (window.WH && window.WH.IOT && window.WH.IOT.clearLinkage) window.WH.IOT.clearLinkage(); } catch (e) { /* ignore */ }
    }
    try { if (window.WH && window.WH.DASH) window.WH.DASH.refresh(); } catch (e) { /* ignore */ }
  }

  function triggerDrill(kind) {
    activeDrill.value = kind;
    const text = buildDrillPayload(kind);
    call('inject_demo', { text });
    const zoneMap = { cold: 'B', fire: 'F', access: 'D', line: 'P' };
    try {
      if (window.WH && window.WH.IOT) {
        window.WH.IOT.applyLinkage({ zone: zoneMap[kind], metric: kind, ruleId: kind === 'cold' ? 'R02' : kind === 'fire' ? 'R04' : kind === 'access' ? 'R07' : 'R05' });
      }
    } catch (e) { /* ignore */ }
  }

  function clearDrill() {
    activeDrill.value = '';
    latestAlert.value = null;
    alerts.value.forEach((a) => { a.acked = true; });
    syncGlobals();
    try {
      if (window.WH && window.WH.IOT && window.WH.IOT.clearLinkage) window.WH.IOT.clearLinkage();
      if (window.WH && window.WH.DASH) window.WH.DASH.refresh();
    } catch (e) { /* ignore */ }
    appendLog('SYS', 'INFO', '已解除场景联动演练，设备与设施恢复正常态');
  }

  function injectAlarmTest() {
    const payload = JSON.stringify({
      device: 'TEMP-A01',
      zone: 'A',
      temp: 34.6,
      humidity: 58,
      pm25: 42,
      alarm: true,
      level: 'P1',
      message: 'A区库温 34.6℃ 超上限测试告警',
      ts: new Date().toISOString()
    });
    call('inject_demo', { text: payload });
  }

  /* ---------------- 桌面原生命令对接 ---------------- */
  function openLogDir() {
    if (!IN_TAURI) {
      appendLog('SYS', 'INFO', '浏览器模式下请在页面下方控制台查看日志或导出 .log');
      return;
    }
    invoke('open_log_dir').catch((e) => appendLog('SYS', 'ERR', '定位日志失败：' + (e.message || e)));
  }

  function toggleAutostart() {
    if (!IN_TAURI) return;
    const next = !autostart.value;
    invoke('set_autostart', { enabled: next })
      .then(() => {
        autostart.value = next;
        appendLog('SYS', 'INFO', '开机自启已' + (next ? '开启' : '关闭'));
      })
      .catch((e) => appendLog('SYS', 'ERR', '设置自启失败：' + (e.message || e)));
  }

  /* ---------------- 3D 设备检查器与镜头联动 ---------------- */
  function focusTarget(device, zone) {
    try {
      if (window.WH && window.WH.IOT && window.WH.IOT.focusTarget) {
        window.WH.IOT.focusTarget(device || '', zone || '');
      }
    } catch (e) { /* ignore */ }
  }

  function updateSelectedDevice(patch) {
    if (!selectedDevice.value) return;
    try {
      if (window.WH && window.WH.INSTALL && window.WH.INSTALL.updateDevice) {
        window.WH.INSTALL.updateDevice(selectedDevice.value.id, patch);
      }
    } catch (e) { /* ignore */ }
  }

  function removeSelectedDevice() {
    if (!selectedDevice.value) return;
    try {
      if (window.WH && window.WH.INSTALL && window.WH.INSTALL.removeById) {
        window.WH.INSTALL.removeById(selectedDevice.value.id);
      }
    } catch (e) { /* ignore */ }
  }

  function undoInstall() {
    try {
      if (window.WH && window.WH.INSTALL && window.WH.INSTALL.undo) {
        window.WH.INSTALL.undo();
      }
    } catch (e) { /* ignore */ }
  }

  function setLightPreset(preset) {
    lightPreset.value = preset;
    try {
      if (window.WH && window.WH.LIGHT && window.WH.LIGHT.setPreset) {
        window.WH.LIGHT.setPreset(preset);
      }
    } catch (e) { /* ignore */ }
  }

  function attachEngine() {
    if (busAttached) return;
    const wh = window.WH;
    if (!wh || !wh.bus) return;
    busAttached = true;
    wh.bus.on('device:selected', (rec) => {
      selectedDevice.value = rec || null;
    });
    wh.bus.on('light:preset', (p) => {
      if (p) lightPreset.value = p;
    });
    syncGlobals();
  }

  /* ---------------- 部署方案导出 / 导入 / 重置 / 日志导出 ---------------- */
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
    activeDrill.value = '';
    selectedDevice.value = null;
    historyPoints.value = [];
    Object.assign(historyStats, { count: 0, min: 0, max: 0, avg: 0 });
    historyRecentRows.value = [];
    logs.value = [];
    buffer.length = 0;
    rxCount.value = 0;
    ruleEngine.reset();
    browserHistory.clear();
    rules.value = ruleEngine.getRules();
    syncGlobals();
    if (IN_TAURI) {
      invoke('alerts_reset').catch(() => { });
      invoke('history_clear').catch(() => { });
    }
    appendLog('SYS', 'INFO', '已重置：设备部署 / 日志 / 历史 / 告警 / 视角');
  }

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
    injectAlarmTest,
    setDataMode: (mode) => applyDataMode(mode, false),
    dismissAlert: () => { latestAlert.value = null; },
    selectMetric,
    updateRule,
    ackAlert,
    triggerDrill,
    clearDrill,
    openLogDir,
    toggleAutostart,
    focusTarget,
    updateSelectedDevice,
    removeSelectedDevice,
    undoInstall,
    setLightPreset,
    attachEngine,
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
    },
    togglePause: () => {
      paused.value = !paused.value;
      if (!paused.value) appendLog('SYS', 'INFO', '日志显示已恢复');
    }
  };

  onMounted(() => {
    appendLog('SYS', 'INFO', '数据接入控制台已启动 · 后端 = ' + (IN_TAURI ? 'TAURI / RUST' : 'BROWSER / FALLBACK'));
    syncGlobals();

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
        pushAlertEntry(p);
      }).then((u) => { if (unlistens) unlistens.push(u); else u(); });

      pollTimer = setInterval(() => {
        invoke('poll_logs', { since: lastId }).then((list) => {
          (list || []).forEach((p) => appendLog(p.source, p.direction, p.text, p.id));
        }).catch(() => { });
        refreshStatus();
      }, 800);

      invoke('alerts_recent', { limit: 20 })
        .then((list) => { if (Array.isArray(list)) { alerts.value = list; syncGlobals(); } })
        .catch(() => { });

      invoke('alerts_rules_get')
        .then((list) => {
          if (Array.isArray(list) && list.length) {
            ruleEngine.setRules(list);
            rules.value = ruleEngine.getRules();
          }
        })
        .catch(() => { });

      invoke('autostart_enabled')
        .then((enabled) => { autostart.value = !!enabled; })
        .catch(() => { });

      loadHistory();
      historyTimer = setInterval(loadHistory, 8000);
    } else {
      appendLog('SYS', 'INFO', '浏览器全功能模式：12 条规则引擎 + 内存历史库 + CSV 导出已就绪');
      applyStatus(localStatus());
    }

    refreshPorts();
    refreshStatus();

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

  return reactive({
    mode: IN_TAURI ? 'TAURI / RUST' : 'BROWSER / FALLBACK',
    isTauri: IN_TAURI,
    logs, rxCount, paused, status, ports,
    dataMode, alerts, latestAlert,
    historyPoints, historyStats, historyRecentRows, selectedMetric,
    zoneTelemetry, rules, autostart, selectedDevice, activeDrill, lightPreset,
    actions
  });
}

export default useIot;
