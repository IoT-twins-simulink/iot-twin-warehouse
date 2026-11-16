/* ============================================================
 * useIot — 数据接入桥（Vue 3 组合式函数，原 bridge.js / React hook 的等价实现）
 *
 * 两种运行后端，接口完全一致：
 *   A) Tauri / Rust 后端 : invoke + iot://log 事件（800ms 增量轮询兜底）
 *   B) 浏览器降级后端     : 原生 WebSocket + Web Serial
 *
 * 每一帧数据统一走 appendLog()：
 *   1) console.log 打印  2) 响应式日志列表（DataConsole.vue）
 *   3) JSON 遥测联动右侧环境读数 / 机房大屏 / 事件流
 * ============================================================ */
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

const IN_TAURI = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const MAX_LINES = 400;
const DEFAULT_WS = 'ws://127.0.0.1:9001';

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
  return '{"device":"TEMP-A01","zone":"A","temp":' + (21.8 + Math.random() * 1.4).toFixed(1) +
    ',"humidity":' + (52 + Math.floor(Math.random() * 6)) +
    ',"pm25":' + (24 + Math.floor(Math.random() * 12)) + ',"ts":"' + new Date().toISOString() + '"}';
}

export function useIot() {
  const logs = ref([]);
  const status = reactive({
    ws_connected: false, serial_connected: false,
    ws_url: DEFAULT_WS, serial_port: '', log_path: ''
  });
  const rxCount = ref(0);
  const ports = ref([]);
  const paused = ref(false);

  /* 跨渲染保持的可变状态 */
  let lastId = 0;
  const seen = Object.create(null);
  const buffer = [];
  let lastSceneEvent = 0;
  let lastDashRefresh = 0;

  /* 浏览器降级后端状态 */
  const b = { ws: null, wsOpen: false, ports: [], port: null, reader: null, writer: null, closing: false, connected: false, portName: '', baud: 9600 };

  /* ---------------- 遥测联动（与原 bridge.js 相同的 DOM 契约） ---------------- */
  function tryTelemetry(text) {
    let o;
    try { o = JSON.parse(text); } catch (e) { return; }
    if (!o || typeof o !== 'object') return;
    const map = {
      temp: ['envA', ' ℃'], temperature: ['envA', ' ℃'], temp_a: ['envA', ' ℃'], t: ['envA', ' ℃'],
      cold: ['envB', ' ℃'], temp_b: ['envB', ' ℃'], cold_temp: ['envB', ' ℃'],
      humidity: ['envH', ' %'], hum: ['envH', ' %'], rh: ['envH', ' %'],
      pm25: ['envP', ' μg/m³'], pm2_5: ['envP', ' μg/m³'], pm: ['envP', ' μg/m³']
    };
    Object.keys(map).forEach((k) => {
      if (o[k] === undefined || o[k] === null) return;
      const el = document.getElementById(map[k][0]);
      if (!el) return;
      el.textContent = (typeof o[k] === 'number' ? o[k].toFixed(1) : String(o[k])) + (typeof o[k] === 'number' ? map[k][1] : '');
    });
    /* 大屏是 CanvasTexture 重绘 + 纹理上传，高频数据必须节流 */
    const now = Date.now();
    if (now - lastDashRefresh > 1500) {
      lastDashRefresh = now;
      try {
        if (window.WH && window.WH.DASH && window.WH.DASH.refresh) window.WH.DASH.refresh();
      } catch (e) { /* 场景尚未就绪 */ }
    }
  }

  function pushSceneEvent(text) {
    const now = Date.now();
    if (now - lastSceneEvent < 1500) return;
    lastSceneEvent = now;
    const box = document.getElementById('events');
    if (!box) return;
    const li = document.createElement('li');
    li.className = 'ok';
    const time = document.createElement('time');
    const d = new Date();
    time.textContent = pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    const span = document.createElement('span');
    const tag = document.createElement('span'); tag.className = 'ev-tag'; tag.textContent = '[IOT]';
    span.appendChild(tag);
    span.appendChild(document.createTextNode('实时数据 · ' + String(text).slice(0, 46)));
    li.appendChild(time); li.appendChild(span);
    box.insertBefore(li, box.firstChild);
    while (box.children.length > 5) box.removeChild(box.lastChild);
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

    if (dir === 'RX') {
      tryTelemetry(text);
      pushSceneEvent(text);
    }
  }

  /* ---------------- 状态 ---------------- */
  function localStatus() {
    return {
      ws_connected: b.wsOpen,
      serial_connected: b.connected,
      ws_url: DEFAULT_WS,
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
      if (['ws_connect', 'ws_disconnect', 'serial_open', 'serial_close'].includes(cmd)) setTimeout(refreshStatus, 120);
      return res;
    }).catch((err) => {
      const msg = err && (err.message || err) ? (err.message || err) : String(err);
      appendLog('SYS', 'ERR', cmd + ' → ' + msg);
      setTimeout(refreshStatus, 120);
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
        /* 对话框不可用时退回 Rust 默认目录导出 */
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
    serialOpen: (port, baud) => call('serial_open', { port, baud: Number(baud) }),
    serialClose: () => call('serial_close', {}),
    serialWrite: (data) => call('serial_write', { data }),
    serialAdd,
    refreshPorts,
    injectDemo: () => call('inject_demo', { text: demoPayload() }),
    clearLogs: () => {
      logs.value = [];
      buffer.length = 0;
      rxCount.value = 0;
      /* 不重置 lastId：避免 Rust 增量轮询重放旧数据 */
    },
    togglePause: () => {
      paused.value = !paused.value;
      if (!paused.value) appendLog('SYS', 'INFO', '日志显示已恢复');
    },
    exportLog
  };

  /* ---------------- 启动：事件监听 + 轮询兜底 + 演示参数 ---------------- */
  let unlistens = [];
  let pollTimer = null;

  onMounted(() => {
    appendLog('SYS', 'INFO', '数据接入控制台已启动 · 后端 = ' + (IN_TAURI ? 'TAURI / RUST' : 'BROWSER / FALLBACK'));
    if (IN_TAURI) {
      appendLog('SYS', 'INFO', 'Rust 侧同步写入 iot_data.log 并 println! 输出到启动终端');
      listen('iot://log', (e) => { const p = (e && e.payload) || {}; appendLog(p.source, p.direction, p.text, p.id); })
        .then((u) => { if (unlistens) unlistens.push(u); else u(); });
      listen('iot://status', (e) => applyStatus(e && e.payload))
        .then((u) => { if (unlistens) unlistens.push(u); else u(); });
      pollTimer = setInterval(() => {
        invoke('poll_logs', { since: lastId }).then((list) => {
          (list || []).forEach((p) => appendLog(p.source, p.direction, p.text, p.id));
        }).catch(() => { });
        refreshStatus();
      }, 800);
    } else {
      appendLog('SYS', 'INFO', '浏览器降级模式：WebSocket 用原生 API，串口用 Web Serial（Edge/Chrome + localhost）');
      applyStatus(localStatus());
    }
    refreshPorts();
    refreshStatus();

    /* 调试 / 演示快捷参数：?demo=1 注入示例；?autows=1 或 ?autows=ws://… 自动连接 */
    const qs = new URLSearchParams(window.location.search || '');
    if (qs.get('demo') === '1') setTimeout(() => actions.injectDemo(), 700);
    const auto = qs.get('autows');
    if (auto) setTimeout(() => call('ws_connect', { url: auto === '1' ? DEFAULT_WS : auto }), 1200);
  });

  onBeforeUnmount(() => {
    if (pollTimer) clearInterval(pollTimer);
    unlistens.forEach((u) => u());
    unlistens = null;
  });

  /* reactive() 会自动解包内层 ref：消费方（模板 / 子组件 props）
   * 直接 iot.logs / iot.rxCount 取值即可，无需 .value */
  return reactive({
    mode: IN_TAURI ? 'TAURI / RUST' : 'BROWSER / FALLBACK',
    isTauri: IN_TAURI,
    logs, rxCount, paused, status, ports,
    actions
  });
}

export default useIot;
