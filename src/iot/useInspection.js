/* ============================================================
 * useInspection — V6.0 全流程自动化检测大屏数据（Vue 3 组合式函数）
 *
 * 数据优先级：真实物联网通道数据（iot.zoneTelemetry / iot.alerts / WH.state.lineState）
 *   > 已安装 3D 设备实时读数（WH.INSTALL.devices）
 *   > 演示模式平滑信号（仅在 dataMode === 'demo' 且无真实告警时兜底）。
 * ============================================================ */
import { onBeforeUnmount, ref } from 'vue';
import { ZONES_META } from './factoryMeta.js';

const TREND_LEN = 60;
const MAX_ALERTS = 30;
const ALERT_ACTIVE_TICKS = 25;

/* ---------------- 确定性伪随机 / 平滑信号 ---------------- */
function pad(n) { return String(n).padStart(2, '0'); }
function hash(n, salt = 0) {
  const x = Math.sin((n + salt * 17.3) * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
function noise(t, seed) {
  const i = Math.floor(t);
  const f = t - i;
  const u = f * f * (3 - 2 * f);
  return hash(i + seed * 97) * (1 - u) + hash(i + 1 + seed * 97) * u;
}
function demoSignal(t, seed, base, amp) {
  return base +
    Math.sin(t * 0.35 + seed * 1.7) * amp * 0.55 +
    Math.sin(t * 0.09 + seed * 0.6) * amp * 0.3 +
    (noise(t * 0.12, seed) - 0.5) * amp * 0.6;
}
function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

/* ---------------- WH 只读访问 ---------------- */
function wh() { return typeof window !== 'undefined' ? window.WH : null; }

function readDevices() {
  const w = wh();
  const list = (w && w.INSTALL && Array.isArray(w.INSTALL.devices)) ? w.INSTALL.devices : [];
  return list.map((d) => ({
    id: d.id,
    name: d.name || '未命名设备',
    module: d.module || '',
    bindId: d.bindId || '',
    zone: d.zone || '',
    x: Number.isFinite(+d.x) ? (+d.x).toFixed(1) : '--',
    z: Number.isFinite(+d.z) ? (+d.z).toFixed(1) : '--',
    value: (d.value === undefined || d.value === null || d.value === '') ? '--' : String(d.value),
    unit: d.unit || '',
    online: d.online !== false,
    alarm: !!d.alarm
  }));
}

function readRealEnv(id) {
  try {
    const el = document.getElementById(id);
    if (!el) return null;
    const v = parseFloat(String(el.textContent).replace(/[^\d.-]/g, ''));
    return Number.isFinite(v) ? v : null;
  } catch (e) {
    return null;
  }
}

/* ---------------- 静态工单与兜底演示告警 ---------------- */
const ORDER_POOL = [
  { no: 'WO-2606-118', name: '智能网关整机 ×2,400', rate: 0.055 },
  { no: 'WO-2606-121', name: '温湿度传感节点 ×5,000', rate: 0.042 },
  { no: 'WO-2606-125', name: 'UHF 标签封装 ×12,000', rate: 0.068 },
  { no: 'WO-2606-129', name: '边缘计算网关 ×800', rate: 0.030 }
];

const ALERT_POOL = [
  { level: 'P0', zone: 'B', device: 'TEMP-B02', text: '冷链库温度 9.6℃ 越上限，已联动加密制冷' },
  { level: 'P0', zone: 'F', device: 'SMOKE-F01', text: '安防区烟雾探测器报警，联动声光与排烟天窗' },
  { level: 'P1', zone: 'P', device: 'PLC-P1', text: 'P1 产线节拍超时 8%，请检查上料工位' },
  { level: 'P1', zone: 'A', device: 'HUM-A03', text: 'A 区湿度低于 35%RH，加湿机已自动启动' },
  { level: 'P1', zone: 'M', device: 'UPS-M01', text: '机房 UPS 电池内阻偏高，建议安排巡检' },
  { level: 'P2', zone: 'C', device: 'RFID-C01', text: '分拣通道出现未登记标签，已转人工复核' },
  { level: 'P2', zone: 'D', device: 'DOOR-D02', text: '门禁 D2 连续刷卡失败 2 次，请关注' },
  { level: 'P2', zone: 'E', device: 'GW-E02', text: 'E 区边缘网关心跳延迟 320ms，链路冗余正常' },
  { level: 'P2', zone: 'Q', device: 'CAM-Q01', text: '质检工位视觉复判率上升至 3.1%' }
];

export function useInspection(iot = null) {
  const clock = ref('--:--:--');
  const dataMode = ref('demo');
  const systemOk = ref(true);
  const devices = ref([]);
  const kpi = ref({
    onlineRate: null, devicesTotal: 0, devicesOnline: 0,
    output: 0, yieldRate: 0, oee: 0, power: 0, alarms: 0
  });
  const lines = ref([]);
  const orders = ref([]);
  const qualityTrend = ref([]);
  const defects = ref([]);
  const zones = ref([]);
  const energySeries = ref([]);
  const energyShares = ref([]);
  const alerts = ref([]);
  const logistics = ref({ agv: [], conveyors: [], docks: [] });

  let timer = null;
  let tickCount = 0;
  let outputAcc = 0;
  let lastAlertBucket = -1;
  const demoAlerts = [];
  const ackedDemoIds = new Set();
  const seenAtMap = new Map();

  function seedSeries(fn) {
    const t0 = Date.now() / 1000;
    const out = [];
    for (let i = TREND_LEN - 1; i >= 0; i--) out.push(fn(t0 - i));
    return out;
  }
  const yieldAt = (t) => clamp(demoSignal(t, 11, 97.4, 1.6), 93.5, 99.9);
  const powerAt = (t) => clamp(demoSignal(t, 23, 118, 26), 62, 172);

  function ackLocalAlert(id) {
    if (!id) return;
    ackedDemoIds.add(id);
    tick();
  }

  function tick() {
    tickCount += 1;
    const now = Date.now();
    const t = now / 1000;
    const d = new Date(now);
    clock.value = pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());

    /* ---- 数据源模式 ---- */
    const w = wh();
    const st = (w && w.state) || {};
    const mode = (iot && iot.dataMode) || st.dataMode || 'demo';
    dataMode.value = mode === 'live' || mode === 'mixed' ? mode : 'demo';
    const real = st.hasRealData === true || dataMode.value === 'live';

    /* ---- 设备：WH.INSTALL 实时读取 ---- */
    const devs = readDevices();
    devices.value = devs;
    const total = devs.length;
    const online = devs.filter((x) => x.online).length;
    const devAlarms = devs.filter((x) => x.alarm);

    /* ---- 真实规则告警映射 ---- */
    const liveAlertsRaw = (iot && Array.isArray(iot.alerts)) ? iot.alerts : [];
    const realList = liveAlertsRaw.map((a) => {
      if (!seenAtMap.has(a.id)) seenAtMap.set(a.id, now);
      const firstSeen = seenAtMap.get(a.id) || now;
      return {
        id: a.id,
        time: (a.ts || '').slice(0, 8) || clock.value,
        level: a.level || 'P1',
        zone: a.zone || '',
        device: a.device || '',
        ruleId: a.ruleId || '',
        text: a.action ? `${a.message} · ${a.action}` : (a.message || ''),
        acked: !!a.acked,
        fresh: !a.acked && now - firstSeen < 3500,
        real: true
      };
    });

    /* ---- 九大分区：对齐 factoryMeta.js ---- */
    const realTemp = real ? readRealEnv('envA') : null;
    const realCold = real ? readRealEnv('envB') : null;
    const realHum = real ? readRealEnv('envH') : null;
    const zTel = (iot && iot.zoneTelemetry) || {};

    zones.value = ZONES_META.map((z, i) => {
      const zt = zTel[z.id] || null;
      let temp = demoSignal(t, 31 + i * 7, z.baseTemp, z.id === 'B' ? 0.45 : 1.0);
      let hum = demoSignal(t, 57 + i * 5, z.baseHum, 4.2);
      if (zt && typeof zt.temp === 'number') temp = zt.temp;
      else if (z.id === 'B' && zt && typeof zt.cold === 'number') temp = zt.cold;
      else if (real) {
        if (z.id === 'A' && realTemp !== null) temp = realTemp;
        if (z.id === 'B' && realCold !== null) temp = realCold;
      }
      if (zt && typeof zt.humidity === 'number') hum = zt.humidity;
      else if (real && realHum !== null && (z.id === 'A' || z.id === 'Q')) hum = realHum;

      temp = Math.round(temp * 10) / 10;
      hum = Math.round(clamp(hum, 15, 92));

      const zoneAlerts = realList.filter((a) => !a.acked && a.zone === z.id);
      let status = 'ok';
      if (zoneAlerts.some((a) => a.level === 'P0')) status = 'alarm';
      else if (zoneAlerts.length > 0) status = 'warn';
      else {
        const hot = z.id === 'B' ? (temp > 8 || temp < 1) : (temp > 30 || hum > 78);
        if (hot) status = 'warn';
        else if (devs.some((dev) => dev.alarm && dev.zone === z.id)) status = 'alarm';
      }
      return { id: z.id, name: z.name, full: z.full, view: z.view, temp, hum, status };
    });

    /* ---- 兜底演示告警：仅在演示模式且无真实告警时按节律生成 ---- */
    if (dataMode.value === 'demo' && realList.length === 0) {
      const bucket = Math.floor(t / 12);
      if (bucket !== lastAlertBucket && hash(bucket, 5) > 0.62) {
        lastAlertBucket = bucket;
        const tpl = ALERT_POOL[Math.floor(hash(bucket, 13) * ALERT_POOL.length)];
        demoAlerts.unshift({
          id: 'demo-a' + bucket,
          time: clock.value,
          level: tpl.level,
          zone: tpl.zone,
          device: tpl.device,
          ruleId: '',
          text: tpl.text,
          created: tickCount,
          acked: false,
          fresh: true,
          real: false
        });
        if (demoAlerts.length > 16) demoAlerts.length = 16;
      }
    }

    const devAlertItems = devAlarms
      .filter((x) => !realList.some((r) => r.device === (x.bindId || x.name)))
      .map((x) => ({
        id: 'dev-' + x.id,
        time: clock.value,
        level: 'P1',
        zone: x.zone || '',
        device: x.bindId || x.name,
        ruleId: '',
        text: '已安装设备「' + x.name + '」处于告警态，请在 3D 场景中定位核查',
        acked: ackedDemoIds.has('dev-' + x.id),
        fresh: false,
        real: false
      }));

    const demoMapped = (dataMode.value === 'live' && realList.length > 0)
      ? []
      : demoAlerts.map((a) => ({
          ...a,
          acked: a.acked || ackedDemoIds.has(a.id),
          fresh: !ackedDemoIds.has(a.id) && tickCount - a.created <= 2
        }));

    alerts.value = [...realList, ...devAlertItems, ...demoMapped].slice(0, MAX_ALERTS);
    const activeAlerts =
      realList.filter((a) => !a.acked).length +
      devAlertItems.filter((a) => !a.acked).length +
      demoMapped.filter((a) => !a.acked && tickCount - a.created <= ALERT_ACTIVE_TICKS).length;

    /* ---- KPI ---- */
    outputAcc += 1 + Math.floor(noise(t * 0.4, 71) * 3);
    const dayBase = Math.floor((t % 86400) / 7) % 4200;
    const realPowerZone = zTel.P?.power ?? zTel.A?.power ?? null;
    const instPower = typeof realPowerZone === 'number'
      ? Math.max(20, realPowerZone)
      : Math.round(powerAt(t) * 10) / 10;

    kpi.value = {
      onlineRate: total ? Math.round((online / total) * 1000) / 10 : null,
      devicesTotal: total,
      devicesOnline: online,
      output: 1284 + dayBase + outputAcc,
      yieldRate: Math.round(yieldAt(t) * 10) / 10,
      oee: Math.round(clamp(demoSignal(t, 37, 82.5, 5.5), 58, 97) * 10) / 10,
      power: instPower,
      alarms: activeAlerts
    };

    /* ---- 产线 P1 / P2：真实读取 WH.state.lineState 联动态 ---- */
    const lineState = st.lineState || null;
    lines.value = [0, 1].map((i) => {
      const id = 'P' + (i + 1);
      const s = 41 + i * 17;
      const engineLine = lineState && lineState[id];
      let status;
      if (engineLine) {
        status = (engineLine.alarm || !engineLine.running) ? 'stop' : 'run';
      } else {
        const n = noise(t * 0.06, s);
        status = n > 0.9 ? 'stop' : n > 0.78 ? 'idle' : 'run';
      }
      const takt = Math.round(demoSignal(t, s, 4.6 + i * 0.9, 0.7) * 10) / 10;
      const progress = clamp(((t % 86400) / 86400) * 130 + 18 + i * 7 + noise(t * 0.02, s) * 4, 4, 99);
      return {
        id,
        name: '产线 ' + id + (i ? ' · 装配检测' : ' · 贴片封装'),
        status,
        alarm: !!(engineLine && engineLine.alarm),
        takt: status === 'run' ? takt : null,
        progress: Math.round(progress * 10) / 10,
        oee: status === 'stop' ? 0 : Math.round(clamp(demoSignal(t, s + 3, 84 - i * 3, 4), 55, 98) * 10) / 10
      };
    });

    /* ---- 工单 ---- */
    orders.value = ORDER_POOL.map((o, i) => {
      const s = 61 + i * 11;
      const progress = clamp(((t * o.rate + s * 3) % 100) + noise(t * 0.03, s) * 2, 6, 99);
      const remainMin = Math.round((100 - progress) / o.rate / 60 * 10);
      const eta = new Date(now + remainMin * 60000);
      return { no: o.no, name: o.name, progress: Math.round(progress * 10) / 10, eta: pad(eta.getHours()) + ':' + pad(eta.getMinutes()) };
    });

    /* ---- 质量趋势 / 不良分类 ---- */
    qualityTrend.value.push(yieldAt(t));
    if (qualityTrend.value.length > TREND_LEN) qualityTrend.value.shift();
    const dRaw = [
      { name: '划痕', v: 38 + Math.sin(t * 0.07) * 6 },
      { name: '尺寸超差', v: 27 + Math.sin(t * 0.05 + 2) * 5 },
      { name: '装配不良', v: 21 + Math.sin(t * 0.09 + 4) * 4 },
      { name: '其他', v: 14 + Math.sin(t * 0.06 + 1) * 3 }
    ];
    const dSum = dRaw.reduce((a2, x) => a2 + (x.v || 0), 0);
    defects.value = dRaw.map((x) => ({ name: x.name, pct: Math.round(((x.v || 0) / (dSum || 1)) * 1000) / 10 }));

    /* ---- 能耗 ---- */
    energySeries.value.push(instPower);
    if (energySeries.value.length > TREND_LEN) energySeries.value.shift();
    const eRaw = [
      { name: '生产', v: 46 + Math.sin(t * 0.04) * 4 },
      { name: '冷链', v: 22 + Math.sin(t * 0.06 + 1) * 3 },
      { name: '照明', v: 12 + Math.sin(t * 0.08 + 3) * 2 },
      { name: '办公', v: 8 + Math.sin(t * 0.05 + 5) * 1.5 },
      { name: '机房', v: 12 + Math.sin(t * 0.03 + 2) * 1.5 }
    ];
    const eSum = eRaw.reduce((a2, x) => a2 + x.v, 0);
    energyShares.value = eRaw.map((x) => ({ name: x.name, pct: Math.round((x.v / eSum) * 1000) / 10 }));

    /* ---- 物流通道 ---- */
    const anyStop = lines.value.every((ln) => ln.status === 'stop');
    logistics.value = {
      agv: [0, 1].map((i) => ({
        id: 'AGV-0' + (i + 1),
        status: anyStop ? '待命' : '运行中',
        battery: Math.round(50 + 48 * (0.5 + 0.5 * Math.sin(t * 0.02 + i * 2.6)))
      })),
      conveyors: [0, 1].map((i) => {
        const ln = lines.value[i];
        const stopped = ln && ln.status === 'stop';
        return {
          id: 'L' + (i + 1),
          status: stopped ? '停机' : '运行',
          speed: stopped ? '0.0' : Math.round(demoSignal(t, 83 + i * 9, 12 + i * 1.5, 1.8) * 10) / 10
        };
      }),
      docks: [1, 2, 3, 4, 5, 6].map((n) => ({
        id: 'D' + n,
        occupied: hash(Math.floor(t / 47), n * 3) > 0.42
      }))
    };

    systemOk.value = !alerts.value.some((a) => a.level === 'P0' && !a.acked) && devAlarms.length === 0;
  }

  qualityTrend.value = seedSeries(yieldAt);
  energySeries.value = seedSeries(powerAt);
  tick();
  timer = setInterval(tick, 1000);

  onBeforeUnmount(() => {
    if (timer) { clearInterval(timer); timer = null; }
  });

  return {
    clock, dataMode, systemOk, devices, kpi, lines, orders,
    qualityTrend, defects, zones, energySeries, energyShares, alerts, logistics,
    ackLocalAlert
  };
}

export default useInspection;
