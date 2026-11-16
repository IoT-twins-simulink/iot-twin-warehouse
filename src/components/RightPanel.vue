<script setup>
/* 右侧遥测骨架：spark 曲线、envA/B/H/P 读数、#events 事件流
 * 由 main.js（模拟数据）与 useIot（真实数据）按 id 直接更新 DOM，
 * 组件模板无响应式数据，Vue 不会覆盖引擎写入的值。 */
</script>

<template>
  <aside class="panel panel-right reveal reveal-3" aria-label="实时运行态势">
    <section class="pblock">
      <h2><b>06</b> 实时态势 <span>TELEMETRY</span></h2>
      <div class="kpi-grid">
        <div class="kpi"><span>在线设备</span><strong id="kpiOnline">304</strong><small>/ 304 台</small></div>
        <div class="kpi"><span>今日作业</span><strong id="kpiJobs">1,284</strong><small>单 / 累计</small></div>
        <div class="kpi"><span>通信链路</span><strong>112</strong><small>有线 + 无线</small></div>
        <div class="kpi"><span>联动规则</span><strong>12</strong><small>规划 28 条</small></div>
      </div>
    </section>

    <section class="pblock">
      <h2><b>07</b> 库区环境 <span>ENVIRONMENT</span></h2>
      <div class="chart-wrap">
        <div class="chart-label">24H 温湿度趋势 <span>示意数据</span></div>
        <svg id="spark" viewBox="0 0 252 72" preserveAspectRatio="none" aria-label="温湿度趋势曲线">
          <defs>
            <linearGradient id="fillGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#35c5f1" stop-opacity=".34"></stop>
              <stop offset="100%" stop-color="#35c5f1" stop-opacity="0"></stop>
            </linearGradient>
          </defs>
          <path id="sparkFill" fill="url(#fillGrad)" d=""></path>
          <path id="sparkLine" fill="none" stroke="#35c5f1" stroke-width="1.8" d=""></path>
          <path id="sparkLine2" fill="none" stroke="#ff9a3c" stroke-width="1.4" stroke-dasharray="4 3" d="" opacity=".8"></path>
        </svg>
        <div class="chart-axis"><span>00:00</span><span>12:00</span><span>24:00</span></div>
      </div>
      <div class="env-rows">
        <div class="env-row"><span>A 区 · 常温</span><b class="mono" id="envA">22.4 ℃</b><i class="dot ok"></i></div>
        <div class="env-row"><span>B 区 · 冷链</span><b class="mono" id="envB">4.2 ℃</b><i class="dot ok"></i></div>
        <div class="env-row"><span>库内湿度</span><b class="mono" id="envH">54 %</b><i class="dot ok"></i></div>
        <div class="env-row"><span>PM2.5</span><b class="mono" id="envP">28 μg/m³</b><i class="dot ok"></i></div>
      </div>
    </section>

    <section class="pblock">
      <h2><b>08</b> 事件流 <span>EVENT STREAM</span></h2>
      <ul class="events" id="events"></ul>
    </section>
  </aside>
</template>
