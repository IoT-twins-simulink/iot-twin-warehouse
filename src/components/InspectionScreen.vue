<script setup>
/* 全流程自动化检测大屏 V6.0：设备 / 产线启停 / 工单 / 质量 / 能耗 / 分级告警处置 / 物流一屏管控。
 * 数据来自 useInspection（1s tick + 实时规则引擎同步）；支持产线联动控制、设备点击定位与告警确认。 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useInspection } from '../iot/useInspection.js';

const props = defineProps({
  iot: { type: Object, required: true }
});
const emit = defineEmits(['close']);

const {
  clock, dataMode, systemOk, devices, kpi, lines, orders,
  qualityTrend, defects, zones, energySeries, energyShares, alerts, logistics,
  ackLocalAlert
} = useInspection(props.iot);

/* ---------------- 顶栏 ---------------- */
const modeText = computed(() => ({ demo: '演示数据', live: '实时数据', mixed: '混合模式' })[dataMode.value] || '演示数据');

/* ---------------- KPI ---------------- */
const kpiCards = computed(() => [
  {
    label: '设备在线率',
    value: kpi.value.onlineRate === null ? '--' : kpi.value.onlineRate.toFixed(1) + '%',
    sub: kpi.value.devicesTotal ? kpi.value.devicesOnline + ' / ' + kpi.value.devicesTotal + ' 台在线' : '设备库待安装',
    tone: 'cyan', alert: false
  },
  { label: '今日产量', value: kpi.value.output.toLocaleString('en-US'), sub: '件 · 两线累计', tone: 'green', alert: false },
  { label: '综合良品率', value: kpi.value.yieldRate.toFixed(1) + '%', sub: '目标 ≥ 96.0%', tone: kpi.value.yieldRate >= 96 ? 'green' : 'amber', alert: false },
  { label: '产线 OEE', value: kpi.value.oee.toFixed(1) + '%', sub: 'P1 / P2 加权', tone: 'cyan', alert: false },
  { label: '实时功率', value: kpi.value.power.toFixed(1), sub: 'kW · 全厂瞬时', tone: 'amber', alert: false },
  {
    label: '未处置告警', value: String(kpi.value.alarms),
    sub: kpi.value.alarms > 0 ? '需立即处置' : '无待处置告警',
    tone: kpi.value.alarms > 0 ? 'red' : 'green', alert: kpi.value.alarms > 0
  }
]);

/* ---------------- 产线 ---------------- */
const LINE_STATUS = {
  run: { text: '运行中', cls: 'ok' },
  idle: { text: '待机', cls: 'warn' },
  stop: { text: '停机', cls: 'bad' }
};

function toggleLine(ln) {
  const w = window.WH;
  if (w && typeof w.setLineRunning === 'function') {
    w.setLineRunning(ln.id, ln.status !== 'run');
  }
}

/* ---------------- SVG 趋势 ---------------- */
const TREND_W = 300;
const TREND_H = 84;
function toPoints(list, lo, hi) {
  if (!list || list.length < 2) return '';
  const n = list.length;
  return list.map((v, i) => {
    const x = (i / (n - 1)) * TREND_W;
    const y = TREND_H - 5 - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (TREND_H - 10);
    return x.toFixed(1) + ',' + y.toFixed(1);
  }).join(' ');
}
const qualityPts = computed(() => toPoints(qualityTrend.value, 93, 100));
const qualityArea = computed(() => (qualityPts.value ? '0,' + TREND_H + ' ' + qualityPts.value + ' ' + TREND_W + ',' + TREND_H : ''));
const energyPts = computed(() => toPoints(energySeries.value, 55, 180));
const energyArea = computed(() => (energyPts.value ? '0,' + TREND_H + ' ' + energyPts.value + ' ' + TREND_W + ',' + TREND_H : ''));
const qualityNow = computed(() => (qualityTrend.value.length ? qualityTrend.value[qualityTrend.value.length - 1].toFixed(1) : '--'));
const energyNow = computed(() => (energySeries.value.length ? energySeries.value[energySeries.value.length - 1].toFixed(1) : '--'));

/* ---------------- 设备巡检轮播 ---------------- */
const PAGE = 6;
const pageIdx = ref(0);
const pagedDevices = computed(() => {
  const list = devices.value;
  if (!list.length) return [];
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const start = (pageIdx.value % pages) * PAGE;
  return list.slice(start, start + PAGE);
});
const devicePageInfo = computed(() => {
  const pages = Math.max(1, Math.ceil(devices.value.length / PAGE));
  return (pageIdx.value % pages) + 1 + ' / ' + pages;
});

function focusDevice(d) {
  const w = window.WH;
  if (w && w.INSTALL && typeof w.INSTALL.focusDevice === 'function') {
    w.INSTALL.focusDevice(d.id);
    emit('close');
  }
}

/* ---------------- 告警过滤与定位 ---------------- */
const sevFilter = ref('ALL');
const filteredAlerts = computed(() => {
  if (sevFilter.value === 'ALL') return alerts.value;
  return alerts.value.filter((a) => a.level === sevFilter.value);
});

/* ---------------- 联动跳转 ---------------- */
function jump(viewId) {
  const w = window.WH;
  if (!w || !w.selectView) return;
  w.selectView(viewId);
  emit('close');
}
function locate(a) {
  if (props.iot && props.iot.actions && typeof props.iot.actions.focusTarget === 'function') {
    props.iot.actions.focusTarget(a.device || '', a.zone || '');
  } else {
    const w = window.WH;
    if (w && w.IOT && w.IOT.pulse) w.IOT.pulse(a.device || '', a.zone || '', a.level || '');
  }
  emit('close');
}
function ack(a) {
  if (a.acked) return;
  if (a.real && props.iot && props.iot.actions && typeof props.iot.actions.ackAlert === 'function') {
    props.iot.actions.ackAlert(a.id);
  } else {
    ackLocalAlert(a.id);
  }
}

/* ---------------- 键盘 / 轮播定时器 ---------------- */
function onEsc(e) {
  if (e.key === 'Escape') emit('close');
}
let pageTimer = null;
onMounted(() => {
  document.addEventListener('keydown', onEsc);
  pageTimer = setInterval(() => { pageIdx.value += 1; }, 2500);
});
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onEsc);
  if (pageTimer) { clearInterval(pageTimer); pageTimer = null; }
});
</script>

<template>
  <div class="inspect-mask" role="dialog" aria-label="全流程自动化检测大屏">
    <div class="inspect-screen">
      <!-- 顶栏 -->
      <header class="is-top">
        <div class="is-title">
          <h2>全流程自动化检测大屏</h2>
          <p>FULL-PROCESS AUTOMATED INSPECTION · 数字工厂管控中心 V6.0</p>
        </div>
        <div class="is-meta">
          <span class="mode-badge" :data-mode="dataMode">{{ modeText }}</span>
          <span class="sys" :class="{ bad: !systemOk }"><i></i>{{ systemOk ? '系统正常' : '存在 P0 告警' }}</span>
          <span class="clock">{{ clock }}</span>
          <button type="button" class="is-close" title="关闭 (Esc)" @click="emit('close')">✕ 关闭</button>
        </div>
      </header>

      <!-- KPI 行 -->
      <section class="is-kpis">
        <div v-for="c in kpiCards" :key="c.label" class="is-kpi" :data-tone="c.tone" :class="{ alert: c.alert }">
          <p class="kpi-label">{{ c.label }}</p>
          <p class="kpi-value">{{ c.value }}</p>
          <p class="kpi-sub">{{ c.sub }}</p>
        </div>
      </section>

      <!-- 三列主体 -->
      <main class="is-grid">
        <!-- 左列：产线 + 设备巡检 -->
        <div class="is-col">
          <section class="is-panel">
            <header class="panel-head"><h3>产线运行状态</h3><span>LINE STATUS · 联动控制</span></header>
            <div v-for="ln in lines" :key="ln.id" class="line-card">
              <div class="line-top">
                <span class="dot" :class="LINE_STATUS[ln.status].cls"></span>
                <b>{{ ln.name }}</b>
                <span class="line-state" :class="LINE_STATUS[ln.status].cls">{{ LINE_STATUS[ln.status].text }}</span>
                <button
                  type="button"
                  class="line-ctrl-btn"
                  :class="{ stopped: ln.status !== 'run' }"
                  @click="toggleLine(ln)"
                >
                  {{ ln.status === 'run' ? '停机' : '启动' }}
                </button>
              </div>
              <div class="line-meta">
                <span>节拍 <b class="mono">{{ ln.takt === null ? '--' : ln.takt + ' s/件' }}</b></span>
                <span>OEE <b class="mono">{{ ln.oee.toFixed(1) }}%</b></span>
                <span class="mono">当日 {{ ln.progress.toFixed(1) }}%</span>
              </div>
              <div class="bar"><i :style="{ width: ln.progress + '%' }"></i></div>
            </div>
          </section>

          <section class="is-panel grow">
            <header class="panel-head">
              <h3>设备巡检</h3>
              <span>INSTALLED · {{ devicePageInfo }} · 点击定位</span>
            </header>
            <p v-if="!devices.length" class="empty">尚未安装设备 —— 打开左侧「设备库」，选一台设备后点击场景安装或一键布置，此处自动开始巡检</p>
            <transition-group v-else name="flip" tag="div" class="dev-list">
              <button
                v-for="d in pagedDevices"
                :key="d.id"
                type="button"
                class="dev-row"
                :class="{ alarm: d.alarm }"
                :title="'点击飞向 3D 设备：' + (d.bindId || d.name)"
                @click="focusDevice(d)"
              >
                <span class="dot" :class="d.alarm ? 'bad' : (d.online ? 'ok' : 'warn')"></span>
                <span class="dev-name">{{ d.name }}</span>
                <span class="mono dev-pos">X{{ d.x }} Z{{ d.z }}</span>
                <span class="mono dev-val">{{ d.value }}{{ d.unit }}</span>
                <span class="dev-state">{{ d.alarm ? '告警' : (d.online ? '在线' : '离线') }}</span>
              </button>
            </transition-group>
          </section>
        </div>

        <!-- 中列：工单 + 质量 + 分区环境 -->
        <div class="is-col">
          <section class="is-panel">
            <header class="panel-head"><h3>生产工单进度</h3><span>WORK ORDERS</span></header>
            <div v-for="o in orders" :key="o.no" class="order-row">
              <div class="order-top">
                <span class="mono">{{ o.no }}</span>
                <span class="order-name">{{ o.name }}</span>
                <span class="mono order-eta">ETA {{ o.eta }}</span>
              </div>
              <div class="bar"><i :style="{ width: o.progress + '%' }"></i></div>
            </div>
          </section>

          <section class="is-panel">
            <header class="panel-head"><h3>质量检测</h3><span>QUALITY · 良品率 {{ qualityNow }}%</span></header>
            <svg class="trend" :viewBox="'0 0 ' + TREND_W + ' ' + TREND_H" preserveAspectRatio="none">
              <polygon v-if="qualityArea" :points="qualityArea" class="area area-green" />
              <polyline v-if="qualityPts" :points="qualityPts" class="stroke stroke-green" />
            </svg>
            <div class="defects">
              <div v-for="d in defects" :key="d.name" class="defect-row">
                <span class="defect-name">{{ d.name }}</span>
                <div class="bar slim"><i class="amber" :style="{ width: d.pct + '%' }"></i></div>
                <span class="mono defect-pct">{{ d.pct }}%</span>
              </div>
            </div>
          </section>

          <section class="is-panel grow">
            <header class="panel-head"><h3>分区环境</h3><span>ZONES · 点击钻取</span></header>
            <div class="zone-grid">
              <button
                v-for="z in zones" :key="z.id" type="button"
                class="zone-cell" :data-status="z.status"
                :title="z.full + ' · 点击跳转 3D 机位'"
                @click="jump(z.view)"
              >
                <b>{{ z.id }}</b>
                <span class="zone-name">{{ z.name }}</span>
                <span class="mono zone-temp">{{ z.temp.toFixed(1) }}℃</span>
                <span class="mono zone-hum">{{ z.hum }}%</span>
              </button>
            </div>
          </section>
        </div>

        <!-- 右列：能耗 + 告警 -->
        <div class="is-col">
          <section class="is-panel">
            <header class="panel-head"><h3>能耗指标</h3><span>ENERGY · {{ energyNow }} kW</span></header>
            <svg class="trend" :viewBox="'0 0 ' + TREND_W + ' ' + TREND_H" preserveAspectRatio="none">
              <polygon v-if="energyArea" :points="energyArea" class="area area-cyan" />
              <polyline v-if="energyPts" :points="energyPts" class="stroke stroke-cyan" />
            </svg>
            <div class="defects">
              <div v-for="e in energyShares" :key="e.name" class="defect-row">
                <span class="defect-name">{{ e.name }}</span>
                <div class="bar slim"><i :style="{ width: e.pct + '%' }"></i></div>
                <span class="mono defect-pct">{{ e.pct }}%</span>
              </div>
            </div>
          </section>

          <section class="is-panel grow">
            <header class="panel-head">
              <h3>告警中心</h3>
              <div class="sev-pills">
                <button
                  v-for="lv in ['ALL', 'P0', 'P1', 'P2']"
                  :key="lv"
                  type="button"
                  :class="{ active: sevFilter === lv }"
                  @click="sevFilter = lv"
                >
                  {{ lv === 'ALL' ? '全部' : lv }}
                </button>
              </div>
            </header>
            <div class="alert-list">
              <p v-if="!filteredAlerts.length" class="empty">当前筛选下暂无告警</p>
              <div
                v-for="a in filteredAlerts"
                :key="a.id"
                class="alert-row"
                :class="['lv-' + a.level, { fresh: a.fresh, acked: a.acked }]"
              >
                <button
                  type="button"
                  class="alert-main"
                  :title="'点击飞向 3D 场景定位 ' + (a.device || a.zone)"
                  @click="locate(a)"
                >
                  <span class="mono alert-time">{{ a.time }}</span>
                  <span class="alert-lv">{{ a.level }}</span>
                  <span class="alert-text">{{ a.text }}</span>
                </button>
                <button
                  type="button"
                  class="alert-ack"
                  :disabled="a.acked"
                  @click="ack(a)"
                >
                  {{ a.acked ? '已处置' : '确认' }}
                </button>
              </div>
            </div>
          </section>
        </div>
      </main>

      <!-- 底部物流通道 -->
      <footer class="is-logistics">
        <div class="lg-group">
          <span class="lg-label">AGV</span>
          <span v-for="a in logistics.agv" :key="a.id" class="lg-item">
            <span class="dot" :class="a.status === '待命' ? 'warn' : 'ok'"></span>{{ a.id }} {{ a.status }} <b class="mono">{{ a.battery }}%</b>
          </span>
        </div>
        <div class="lg-group">
          <span class="lg-label">输送线</span>
          <span v-for="c in logistics.conveyors" :key="c.id" class="lg-item">
            <span class="dot" :class="c.status === '停机' ? 'bad' : 'ok'"></span>{{ c.id }} {{ c.status }} <b class="mono">{{ c.speed }} m/min</b>
          </span>
        </div>
        <div class="lg-group">
          <span class="lg-label">月台</span>
          <span v-for="d in logistics.docks" :key="d.id" class="lg-item">
            <span class="dot" :class="d.occupied ? 'warn' : 'ok'"></span>{{ d.id }}{{ d.occupied ? ' 占用' : ' 空闲' }}
          </span>
        </div>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.inspect-mask {
  position: fixed; inset: 0; z-index: 900;
  background: rgba(3, 8, 14, 0.78);
  backdrop-filter: blur(6px);
  display: flex; align-items: stretch; justify-content: center;
  padding: 12px;
}
.inspect-screen {
  flex: 1; max-width: 1760px;
  display: flex; flex-direction: column; gap: 9px;
  background: linear-gradient(180deg, #071522 0%, #061220 55%, #040c14 100%);
  border: 1px solid rgba(90, 160, 195, 0.30);
  border-radius: 14px;
  padding: 12px 16px;
  color: #dff2ff;
  font-family: 'Microsoft YaHei', 'PingFang SC', sans-serif;
  overflow: hidden;
}
.mono { font-family: 'IBM Plex Mono', Consolas, monospace; }

/* ---------- 顶栏 ---------- */
.is-top { display: flex; justify-content: space-between; align-items: center; gap: 16px; flex: none; }
.is-title h2 {
  margin: 0; font-size: 22px; letter-spacing: 2px;
  font-family: 'Chakra Petch', 'Microsoft YaHei', sans-serif;
  color: #e9f7ff;
}
.is-title h2::before { content: ''; display: inline-block; width: 24px; height: 4px; background: #35c5f1; margin-right: 10px; vertical-align: middle; }
.is-title p { margin: 2px 0 0; font-size: 11px; letter-spacing: 3px; color: rgba(140, 205, 235, 0.55); }
.is-meta { display: flex; align-items: center; gap: 14px; }
.mode-badge {
  padding: 4px 12px; border-radius: 20px; font-size: 12px;
  border: 1px solid rgba(53, 197, 241, 0.5); color: #7fe3ff; background: rgba(53, 197, 241, 0.10);
}
.mode-badge[data-mode='live'] { border-color: rgba(57, 217, 138, 0.55); color: #7ff0b8; background: rgba(57, 217, 138, 0.10); }
.mode-badge[data-mode='mixed'] { border-color: rgba(240, 189, 44, 0.55); color: #ffd97a; background: rgba(240, 189, 44, 0.10); }
.sys { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #7ff0b8; }
.sys.bad { color: #ff9a3c; }
.sys i { width: 8px; height: 8px; border-radius: 50%; background: currentColor; box-shadow: 0 0 8px currentColor; }
.clock { font-family: 'IBM Plex Mono', monospace; font-size: 19px; color: #9fe4ff; }
.is-close {
  padding: 6px 13px; border-radius: 8px; cursor: pointer;
  background: rgba(53, 197, 241, 0.12); color: #bfeaff;
  border: 1px solid rgba(53, 197, 241, 0.4); font-size: 13px;
}
.is-close:hover { background: rgba(53, 197, 241, 0.28); }

/* ---------- KPI ---------- */
.is-kpis { display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; flex: none; }
.is-kpi {
  position: relative; padding: 9px 12px 8px 16px; border-radius: 10px;
  background: rgba(14, 32, 48, 0.85); border: 1px solid rgba(90, 160, 195, 0.24);
  overflow: hidden;
}
.is-kpi::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: #35c5f1; }
.is-kpi[data-tone='green']::before { background: #39d98a; }
.is-kpi[data-tone='amber']::before { background: #f0bd2c; }
.is-kpi[data-tone='red']::before { background: #ff6257; }
.is-kpi.alert { animation: alertPulse 1.2s ease-in-out infinite; border-color: rgba(255, 98, 87, 0.6); }
@keyframes alertPulse { 50% { box-shadow: 0 0 18px rgba(255, 98, 87, 0.35); } }
.kpi-label { margin: 0; font-size: 11px; color: rgba(160, 205, 230, 0.72); }
.kpi-value { margin: 3px 0 1px; font-size: 22px; font-weight: 700; font-family: 'IBM Plex Mono', monospace; color: #f2fbff; }
.kpi-sub { margin: 0; font-size: 11px; color: rgba(160, 205, 230, 0.55); }

/* ---------- 三列 ---------- */
.is-grid { flex: 1; display: grid; grid-template-columns: 1fr 1.1fr 1fr; grid-template-rows: minmax(0, 1fr); gap: 10px; min-height: 0; overflow: hidden; }
.is-col { display: flex; flex-direction: column; gap: 9px; min-height: 0; overflow: hidden; }
.is-panel {
  display: flex; flex-direction: column; gap: 7px;
  padding: 10px 12px; border-radius: 10px;
  background: rgba(12, 28, 42, 0.82); border: 1px solid rgba(90, 160, 195, 0.22);
  min-height: 0; overflow: hidden;
}
.is-panel.grow { flex: 1; overflow-y: auto; }
.panel-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.panel-head h3 { margin: 0; font-size: 15px; color: #dff2ff; letter-spacing: 1px; }
.panel-head span { font-size: 10px; letter-spacing: 2px; color: rgba(140, 195, 225, 0.5); font-family: 'IBM Plex Mono', monospace; }
.empty { margin: 8px 0; font-size: 12px; line-height: 1.8; color: rgba(160, 205, 230, 0.5); }

/* 产线 */
.line-card { padding: 10px 12px; border-radius: 8px; background: rgba(255, 255, 255, 0.04); }
.line-top { display: flex; align-items: center; gap: 8px; font-size: 14px; }
.line-state { margin-left: auto; font-size: 12px; }
.line-state.ok { color: #7ff0b8; } .line-state.warn { color: #ffd97a; } .line-state.bad { color: #ff8d84; }
.line-ctrl-btn {
  padding: 2px 9px; border-radius: 4px; font-size: 11px; cursor: pointer;
  border: 1px solid rgba(255, 154, 60, 0.45); background: rgba(255, 154, 60, 0.14); color: #ffd09b;
}
.line-ctrl-btn.stopped {
  border-color: rgba(57, 217, 138, 0.5); background: rgba(57, 217, 138, 0.14); color: #8af0bf;
}
.line-meta { display: flex; gap: 16px; margin: 8px 0; font-size: 12px; color: rgba(160, 205, 230, 0.75); }
.line-meta b { color: #bfeaff; }

.dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; flex: none; }
.dot.ok { background: #39d98a; box-shadow: 0 0 6px rgba(57, 217, 138, 0.8); }
.dot.warn { background: #f0bd2c; box-shadow: 0 0 6px rgba(240, 189, 44, 0.8); }
.dot.bad { background: #ff6257; box-shadow: 0 0 6px rgba(255, 98, 87, 0.8); }

.bar { height: 8px; border-radius: 4px; background: rgba(255, 255, 255, 0.07); overflow: hidden; }
.bar i { display: block; height: 100%; border-radius: 8px; background: linear-gradient(90deg, #1d7fa8, #35c5f1); transition: width 0.8s ease; }
.bar.slim { height: 6px; flex: 1; }
.bar i.amber { background: linear-gradient(90deg, #b8860b, #f0bd2c); }

/* 设备巡检 */
.dev-list { display: flex; flex-direction: column; gap: 6px; overflow: hidden; }
.dev-row {
  display: grid; grid-template-columns: 10px 1.4fr 1fr 0.8fr 0.5fr; align-items: center; gap: 8px;
  padding: 7px 10px; border-radius: 6px; font-size: 12px; text-align: left;
  background: rgba(255, 255, 255, 0.035); border: 1px solid transparent;
  color: inherit; cursor: pointer; font-family: inherit;
}
.dev-row:hover { border-color: rgba(53, 197, 241, 0.5); background: rgba(53, 197, 241, 0.1); }
.dev-row.alarm { background: rgba(255, 98, 87, 0.12); border-color: rgba(255, 98, 87, 0.35); }
.dev-name { color: #dff2ff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dev-pos { color: rgba(160, 205, 230, 0.7); }
.dev-val { color: #7fe3ff; font-weight: 700; }
.dev-state { text-align: right; color: rgba(160, 205, 230, 0.85); }
.dev-row.alarm .dev-state { color: #ff8d84; }
.flip-enter-active, .flip-leave-active { transition: opacity 0.35s ease, transform 0.35s ease; }
.flip-enter-from { opacity: 0; transform: translateY(8px); }
.flip-leave-to { opacity: 0; transform: translateY(-8px); }

/* 工单 */
.order-row { padding: 3px 2px; }
.order-top { display: flex; gap: 10px; font-size: 12px; margin-bottom: 3px; color: rgba(200, 228, 244, 0.9); }
.order-name { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.order-eta { color: rgba(140, 195, 225, 0.6); }

/* 趋势图 */
.trend { width: 100%; height: 56px; display: block; background: rgba(4, 12, 20, 0.5); border-radius: 6px; }
.stroke { fill: none; stroke-width: 2; }
.stroke-green { stroke: #39d98a; } .stroke-cyan { stroke: #35c5f1; }
.area-green { fill: rgba(57, 217, 138, 0.15); } .area-cyan { fill: rgba(53, 197, 241, 0.15); }

.defects { display: flex; flex-direction: column; gap: 4px; }
.defect-row { display: flex; align-items: center; gap: 10px; font-size: 12px; }
.defect-name { width: 58px; flex: none; color: rgba(160, 205, 230, 0.85); }
.defect-pct { width: 44px; text-align: right; color: #eaf7ff; }

/* 分区九宫格 */
.zone-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.zone-cell {
  display: flex; flex-direction: column; align-items: flex-start; gap: 1px;
  padding: 6px 9px; border-radius: 8px; cursor: pointer; text-align: left;
  background: rgba(255, 255, 255, 0.045); border: 1px solid transparent;
  color: #dff2ff; font-family: inherit;
  transition: border-color 0.2s ease, background 0.2s ease;
}
.zone-cell:hover { border-color: rgba(53, 197, 241, 0.55); background: rgba(53, 197, 241, 0.10); }
.zone-cell b { font-size: 13px; font-family: 'IBM Plex Mono', monospace; color: #35c5f1; }
.zone-name { font-size: 11px; color: rgba(200, 228, 244, 0.85); }
.zone-temp { font-size: 13px; font-weight: 700; color: #eaf7ff; }
.zone-hum { font-size: 10px; color: rgba(160, 205, 230, 0.6); }
.zone-cell[data-status='warn'] { border-color: rgba(240, 189, 44, 0.5); }
.zone-cell[data-status='warn'] b { color: #f0bd2c; }
.zone-cell[data-status='alarm'] { border-color: rgba(255, 98, 87, 0.65); animation: alertPulse 1.2s ease-in-out infinite; }
.zone-cell[data-status='alarm'] b { color: #ff6257; }

/* 告警 */
.sev-pills { display: flex; gap: 4px; }
.sev-pills button {
  padding: 2px 7px; border-radius: 4px; font-size: 10px; font-family: 'IBM Plex Mono', monospace;
  border: 1px solid rgba(120, 190, 230, 0.24); background: rgba(14, 38, 60, 0.6); color: #9ec0d5;
  cursor: pointer;
}
.sev-pills button.active { background: #35c5f1; border-color: #35c5f1; color: #061520; font-weight: 700; }

.alert-list { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 5px; min-height: 0; }
.alert-list::-webkit-scrollbar { width: 6px; }
.alert-list::-webkit-scrollbar-thumb { background: rgba(90, 160, 195, 0.35); border-radius: 3px; }
.alert-row {
  display: flex; align-items: center; gap: 6px;
  padding: 4px 6px; border-radius: 6px;
  background: rgba(255, 255, 255, 0.035); border: 1px solid transparent;
  transition: border-color 0.2s ease, opacity 0.2s ease;
}
.alert-row:hover { border-color: rgba(53, 197, 241, 0.5); }
.alert-row.acked { opacity: 0.52; }
.alert-row.fresh { animation: freshFlash 1.6s ease-out 1; }
@keyframes freshFlash { 0% { background: rgba(53, 197, 241, 0.30); } }
.alert-main {
  flex: 1; min-width: 0; display: grid; grid-template-columns: 58px 32px 1fr; gap: 8px; align-items: center;
  padding: 2px; border: 0; background: transparent; color: rgba(200, 228, 244, 0.92);
  font-size: 12px; font-family: inherit; text-align: left; cursor: pointer;
}
.alert-time { color: rgba(140, 195, 225, 0.6); }
.alert-lv { font-family: 'IBM Plex Mono', monospace; font-weight: 700; text-align: center; border-radius: 4px; padding: 1px 0; }
.lv-P0 .alert-lv { color: #ff6257; background: rgba(255, 98, 87, 0.15); }
.lv-P1 .alert-lv { color: #ff9a3c; background: rgba(255, 154, 60, 0.15); }
.lv-P2 .alert-lv { color: #ffd24a; background: rgba(255, 210, 74, 0.12); }
.alert-row.lv-P0 { border-color: rgba(255, 98, 87, 0.35); }
.alert-text { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.alert-ack {
  flex: none; padding: 3px 8px; border-radius: 4px; font-size: 11px; cursor: pointer;
  border: 1px solid rgba(57, 217, 138, 0.45); background: rgba(57, 217, 138, 0.14); color: #8af0bf;
}
.alert-ack:disabled {
  border-color: rgba(120, 190, 230, 0.2); background: transparent; color: rgba(160, 205, 230, 0.5); cursor: default;
}

/* ---------- 底部物流 ---------- */
.is-logistics {
  display: flex; gap: 28px; align-items: center; flex-wrap: wrap; flex: none;
  padding: 8px 14px; border-radius: 10px;
  background: rgba(12, 28, 42, 0.82); border: 1px solid rgba(90, 160, 195, 0.22);
  font-size: 12px;
}
.lg-group { display: flex; align-items: center; gap: 14px; }
.lg-label, .lg-group > .lg-label { color: rgba(140, 195, 225, 0.55); letter-spacing: 2px; font-size: 11px; }
.lg-group > span:first-child { color: rgba(140, 195, 225, 0.55); letter-spacing: 2px; font-size: 11px; }
.lg-item { display: flex; align-items: center; gap: 6px; color: rgba(200, 228, 244, 0.9); }
.lg-item b { color: #7fe3ff; }

@media (max-width: 1280px) {
  .is-grid { grid-template-columns: 1fr 1fr; overflow-y: auto; }
  .is-kpis { grid-template-columns: repeat(3, 1fr); }
}
</style>
