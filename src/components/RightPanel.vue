<script setup>
/* 右侧遥测面板：06 实时态势 / 07 库区环境（多指标历史曲线 + Min/Avg/Max 统计） / 08 事件流
 * 每个 .pblock 显式保留 <div class="pbody">，避免 main.js 折叠脚本重排 Vue VDOM 节点。 */
import { computed } from 'vue';

const props = defineProps({
  iot: { type: Object, required: true }
});
defineEmits(['open-rules']);

const METRICS = [
  { id: 'temp', label: 'A温', unit: '℃' },
  { id: 'cold', label: '冷链', unit: '℃' },
  { id: 'humidity', label: '湿度', unit: '%' },
  { id: 'pm25', label: 'PM2.5', unit: '' },
  { id: 'co2', label: 'CO2', unit: '' }
];

const enabledRules = computed(() => (props.iot.rules || []).filter((r) => r.enabled).length);
const hasRealHistory = computed(() => (props.iot.historyStats && props.iot.historyStats.count >= 2));

const aStatus = computed(() => {
  const t = props.iot.zoneTelemetry?.A?.temp;
  if (typeof t !== 'number') return 'ok';
  return t > 30 || t < 0 ? 'bad' : t > 28 ? 'warn' : 'ok';
});
const bStatus = computed(() => {
  const t = props.iot.zoneTelemetry?.B?.cold ?? props.iot.zoneTelemetry?.B?.temp;
  if (typeof t !== 'number') return 'ok';
  return t > 8 || t < 2 ? 'bad' : 'ok';
});
const hStatus = computed(() => {
  const h = props.iot.zoneTelemetry?.A?.humidity;
  if (typeof h !== 'number') return 'ok';
  return h > 80 || h < 20 ? 'warn' : 'ok';
});
const pStatus = computed(() => {
  const p = props.iot.zoneTelemetry?.A?.pm25;
  if (typeof p !== 'number') return 'ok';
  return p > 75 ? 'bad' : p > 55 ? 'warn' : 'ok';
});
</script>

<template>
  <aside class="panel panel-right reveal reveal-3" aria-label="实时运行态势">
    <section class="pblock">
      <h2><b>06</b> 实时态势 <span>TELEMETRY</span></h2>
      <div class="pbody">
        <div class="kpi-grid">
          <div class="kpi"><span>在线设备</span><strong id="kpiOnline">304</strong><small>/ 304 台</small></div>
          <div class="kpi"><span>今日作业</span><strong id="kpiJobs">1,284</strong><small>单 / 累计</small></div>
          <div class="kpi"><span>通信链路</span><strong>112</strong><small>有线 + 无线</small></div>
          <button type="button" class="kpi kpi-btn" title="点击配置 12 条联动规则与演练" @click="$emit('open-rules')">
            <span>联动规则</span>
            <strong>{{ enabledRules }}</strong>
            <small>12 条已就绪 ↗</small>
          </button>
        </div>
      </div>
    </section>

    <section class="pblock">
      <h2><b>07</b> 库区环境 <span>ENVIRONMENT</span></h2>
      <div class="pbody">
        <div class="metric-tabs">
          <button
            v-for="m in METRICS"
            :key="m.id"
            type="button"
            :class="{ active: iot.selectedMetric === m.id }"
            @click="iot.actions.selectMetric(m.id)"
          >
            {{ m.label }}
          </button>
        </div>
        <div class="chart-wrap">
          <div class="chart-label">
            <span>{{ METRICS.find((m) => m.id === iot.selectedMetric)?.label }}趋势</span>
            <span :class="{ live: hasRealHistory }">{{ hasRealHistory ? '实时历史' : '示意数据' }}</span>
          </div>
          <svg id="spark" viewBox="0 0 252 72" preserveAspectRatio="none" aria-label="环境趋势曲线">
            <defs>
              <linearGradient id="fillGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#f1ac35" stop-opacity=".34"></stop>
                <stop offset="100%" stop-color="#f1ac35" stop-opacity="0"></stop>
              </linearGradient>
            </defs>
            <path id="sparkFill" fill="url(#fillGrad)" d=""></path>
            <path id="sparkLine" fill="none" stroke="#f1ac35" stroke-width="1.8" d=""></path>
            <path id="sparkLine2" fill="none" stroke="#ff9a3c" stroke-width="1.4" stroke-dasharray="4 3" d="" opacity=".8"></path>
          </svg>
          <div v-if="hasRealHistory" class="chart-stats mono">
            <span>MIN {{ iot.historyStats.min.toFixed(1) }}</span>
            <span>AVG {{ iot.historyStats.avg.toFixed(1) }}</span>
            <span>MAX {{ iot.historyStats.max.toFixed(1) }}</span>
          </div>
          <div v-else class="chart-axis"><span>00:00</span><span>12:00</span><span>24:00</span></div>
        </div>
        <div class="env-rows">
          <div class="env-row"><span>A 区 · 常温</span><b class="mono" id="envA">22.4 ℃</b><i class="dot" :class="aStatus"></i></div>
          <div class="env-row"><span>B 区 · 冷链</span><b class="mono" id="envB">4.2 ℃</b><i class="dot" :class="bStatus"></i></div>
          <div class="env-row"><span>库内湿度</span><b class="mono" id="envH">54 %</b><i class="dot" :class="hStatus"></i></div>
          <div class="env-row"><span>PM2.5</span><b class="mono" id="envP">28 μg/m³</b><i class="dot" :class="pStatus"></i></div>
        </div>
      </div>
    </section>

    <section class="pblock">
      <h2><b>08</b> 事件流 <span>EVENT STREAM</span></h2>
      <div class="pbody">
        <ul class="events" id="events"></ul>
      </div>
    </section>
  </aside>
</template>
