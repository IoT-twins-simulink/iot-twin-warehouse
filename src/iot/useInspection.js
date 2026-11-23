/* ============================================================
 * useInspection — 全流程自动化检测大屏数据（Vue 3 组合式函数）
 *
 * 1s tick 产出响应式数据；所有定时器在 onBeforeUnmount 清理。
 * 数据优先级：真实数据（WH.state.hasRealData 时读 WH 暴露的环境值 / 设备值）
 *   > 演示数据（基于 Date.now 的正弦 + 伪随机漂移：确定、平滑、无跳变）。
 * 设备列表实时读 window.WH.INSTALL.devices；引擎加载前 WH 可能不存在，
 * 全部访问走可选链守卫。只读 WH，除 selectView / IOT.pulse 外不调用引擎。
 * ============================================================ */
import { onBeforeUnmount, ref } from 'vue';

const TREND_LEN = 60;
const MAX_ALERTS = 24;
const ALERT_ACTIVE_TICKS = 25;

/* ---------------- 确定性伪随机 / 平滑信号 ---------------- */
function pad(n) { return String(n).padStart(2, '0'); }
/* hash → [0,1)，同一输入永远同一输出 */
function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
/* 一维值噪声：确定、连续、无跳变 */
function noise(t, seed) {
  const i = Math.floor(t);
  const f = t - i;
  const u = f * f * (3 - 2 * f);
  return hash(i + seed * 97) * (1 - u) + hash(i + 1 + seed * 97) * u;
}
/* 演示信号 = 双正弦 + 低频伪随机漂移 */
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
    x: Number.isFinite(+d.x) ? (+d.x).toFixed(1) : '--',
    z: Number.isFinite(+d.z) ? (+d.z).toFixed(1) : '--',
    value: (d.value === undefined || d.value === null || d.value === '') ? '--' : String(d.value),
    unit: d.unit || '',
    online: d.online !== false,
    alarm: !!d.alarm
  }));
}

/* 真实环境值：useIot 把遥测写入 HUD 读数节点，这里解析数值（解析失败回退演示值） */
function readRealEnv(id) {
  try {
    const el = document.getElementById(id);
    if (!el) return null;
    const v = parseFloat(String(el.textContent).replace(/[^\d.\-]/g, ''));
    return Number.isFinite(v) ? v : null;
  } catch (e) {
    return null;
  }
}

/* ---------------- 静态配置 ---------------- */
const ZONES = [
  { id: 'P', name: '生产', full: 'P · 生产区', base: 26.5, hum: 46, view: 'aerial' },
  { id: 'Q', name: '质检', full: 'Q · 质检区', base: 23.0, hum: 50, view: 'cut' },
  { id: 'A', name: '仓储', full: 'A · 仓储区', base: 22.3, hum: 54, view: 'dock' },
  { id: 'B', name: '冷链', full: 'B · 冷链区', base: 4.2, hum: 68, view: 'racks' },
  { id: 'C', name: '分拣', full: 'C · 分拣区', base: 24.2, hum: 49, view: 'cut' },
  { id: 'D', name: '门禁', full: 'D · 门禁区', base: 23.6, hum: 48, view: 'access' },
  { id: 'E', name: '办公', full: 'E · 办公区', base: 24.8, hum: 47, view: 'access' },
  { id: 'F', name: '安防', full: 'F · 安防区', base: 23.2, hum: 51, view: 'access' },
  { id: 'M', name: '机房', full: 'M · 机房', base: 21.5, hum: 42, view: 'mroom' }
];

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

export function useInspection() {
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
  let outputAcc = 0;               // 今日产量累计（确定性增量叠加）
  let realAlarmSeen = Object.create(null);
  let lastAlertBucket = -1;        // 演示告警节流：同一 9s 窗口最多产生一条

  /* 回填 60 点历史，让曲线首屏即完整 */
  function seedSeries(fn) {
    const t0 = Date.now() / 1000;
    const out = [];
    for (let i = TREND_LEN - 1; i >= 0; i--) out.push(fn(t0 - i));
    return out;
  }
  const yieldAt = (t) => clamp(demoSignal(t, 11, 97.4, 1.6), 93.5, 99.9);
  const powerAt = (t) => clamp(demoSignal(t, 23, 118, 26), 62, 172);

  function pushAlert(a) {
    alerts.value.unshift(a);
    if (alerts.value.length > MAX_ALERTS) alerts.value.length = MAX_ALERTS;
  }

  function tick() {
    tickCount += 1;
    const now = Date.now();
    const t = now / 1000;
    const d = new Date(now);
    clock.value = pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());

    /* ---- 数据源模式 / 真实数据标记（WH 守卫） ---- */
    const w = wh();
    const st = (w && w.state) || {};
    dataMode.value = st.dataMode === 'live' || st.dataMode === 'mixed' ? st.dataMode : 'demo';
    const real = st.hasRealData === true;

    /* ---- 设备：WH.INSTALL 实时读取 ---- */
    const devs = readDevices();
    devices.value = devs;
    const total = devs.length;
    const online = devs.filter((x) => x.online).length;
    const devAlarms = devs.filter((x) => x.alarm);

    /* ---- 环境分区：真实数据优先，否则演示信号 ---- */
    const realTemp = real ? readRealEnv('envA') : null;
    const realCold = real ? readRealEnv('envB') : null;
    const realHum = real ? readRealEnv('envH') : null;
    zones.value = ZONES.map((z, i) => {
      let temp = demoSignal(t, 31 + i * 7, z.base, z.id === 'B' ? 0.5 : 1.1);
      let hum = demoSignal(t, 57 + i * 5, z.hum, 4.5);
      if (real) {
        if (z.id === 'A' && realTemp !== null) temp = realTemp;
        if (z.id === 'B' && realCold !== null) temp = realCold;
        if (realHum !== null && (z.id === 'A' || z.id === 'Q')) hum = realHum;
      }
      temp = Math.round(temp * 10) / 10;
      hum = Math.round(clamp(hum, 15, 92));
      /* 状态：越限 warn；极低频伪随机 alarm；有真实设备告警的分区联动 alarm */
      let status = 'ok';
      const hot = z.id === 'B' ? (temp > 8 || temp < 1) : (temp > 30 || hum > 78);
      if (hot) status = 'warn';
      if (noise(t * 0.05, 90 + i) > 0.965) status = 'alarm';
      return { id: z.id, name: z.name, full: z.full, view: z.view, temp, hum, status };
    });

    /* ---- 演示告警：确定性节律产生，新告警从顶部插入（同窗口只发一条，避免重复 key） ---- */
    const bucket = Math.floor(t / 9);
    if (bucket !== lastAlertBucket && hash(bucket, 5) > 0.58) {
      lastAlertBucket = bucket;
      const tpl = ALERT_POOL[Math.floor(hash(bucket, 13) * ALERT_POOL.length)];
      pushAlert({
        id: 'a' + bucket,
        time: clock.value,
        level: tpl.level, zone: tpl.zone, device: tpl.device, text: tpl.text,
        created: tickCount, fresh: true
      });
    }
    /* 真实设备告警 → 告警中心（按设备去重，告警持续期间只入一次） */
    devAlarms.forEach((x) => {
      if (realAlarmSeen[x.id]) return;
      realAlarmSeen[x.id] = 1;
      pushAlert({
        id: 'd-' + x.id,
        time: clock.value,
        level: 'P1', zone: '', device: x.name,
        text: '已安装设备「' + x.name + '」上报告警，请在场景中定位核查',
        created: tickCount, fresh: true
      });
    });
    Object.keys(realAlarmSeen).forEach((k) => {
      if (!devAlarms.some((x) => x.id === k)) delete realAlarmSeen[k];
    });
    alerts.value.forEach((a) => { a.fresh = tickCount - a.created <= 2; });
    const activeAlerts = alerts.value.filter((a) => tickCount - a.created <= ALERT_ACTIVE_TICKS).length + devAlarms.length;

    /* ---- KPI ---- */
    outputAcc += 1 + Math.floor(noise(t * 0.4, 71) * 3);
    const dayBase = Math.floor((t % 86400) / 7) % 4200;
    kpi.value = {
      onlineRate: total ? Math.round((online / total) * 1000) / 10 : null,
      devicesTotal: total,
      devicesOnline: online,
      output: 1284 + dayBase + outputAcc,
      yieldRate: Math.round(yieldAt(t) * 10) / 10,
      oee: Math.round(clamp(demoSignal(t, 37, 82.5, 5.5), 58, 97) * 10) / 10,
      power: Math.round(powerAt(t) * 10) / 10,
      alarms: activeAlerts
    };

    /* ---- 产线 P1 / P2 ---- */
    lines.value = [0, 1].map((i) => {
      const s = 41 + i * 17;
      const n = noise(t * 0.06, s);
      const status = n > 0.9 ? 'stop' : n > 0.78 ? 'idle' : 'run';
      const takt = Math.round(demoSignal(t, s, 4.6 + i * 0.9, 0.7) * 10) / 10;
      const progress = clamp(((t % 86400) / 86400) * 130 + 18 + i * 7 + noise(t * 0.02, s) * 4, 4, 99);
      return {
        id: 'P' + (i + 1),
        name: '产线 P' + (i + 1) + (i ? ' · 装配检测' : ' · 贴片封装'),
        status,
        takt: status === 'run' ? takt : null,
        progress: Math.round(progress * 10) / 10,
        oee: Math.round(clamp(demoSignal(t, s + 3, 84 - i * 3, 4), 55, 98) * 10) / 10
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
    const dSum = dRaw.reduce((a2, x) => a2 + (x.v !== undefined ? x.v : x.v2 || 0), 0) ||
      dRaw.reduce((a2, x) => a2 + (x.v || 0), 0);
    defects.value = dRaw.map((x) => ({ name: x.name, pct: Math.round(((x.v || 0) / (dSum || 1)) * 1000) / 10 }));

    /* ---- 能耗 ---- */
    energySeries.value.push(powerAt(t));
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
    logistics.value = {
      agv: [0, 1].map((i) => ({
        id: 'AGV-0' + (i + 1),
        status: '运行中',
        battery: Math.round(50 + 48 * (0.5 + 0.5 * Math.sin(t * 0.02 + i * 2.6)))
      })),
      conveyors: [0, 1].map((i) => ({
        id: 'L' + (i + 1),
        status: '运行',
        speed: Math.round(demoSignal(t, 83 + i * 9, 12 + i * 1.5, 1.8) * 10) / 10
      })),
      docks: [1, 2, 3, 4, 5, 6].map((n) => ({
        id: 'D' + n,
        occupied: hash(Math.floor(t / 47), n * 3) > 0.42
      }))
    };

    systemOk.value = !alerts.value.some((a) => a.level === 'P0' && tickCount - a.created <= ALERT_ACTIVE_TICKS) && devAlarms.length === 0;
  }

  /* 首屏曲线预热 */
  qualityTrend.value = seedSeries(yieldAt);
  energySeries.value = seedSeries(powerAt);
  tick();
  timer = setInterval(tick, 1000);

  onBeforeUnmount(() => {
    if (timer) { clearInterval(timer); timer = null; }
  });

  return {
    clock, dataMode, systemOk, devices, kpi, lines, orders,
    qualityTrend, defects, zones, energySeries, energyShares, alerts, logistics
  };
}

export default useInspection;
