<script setup>
/* 底栏：fps / draw 读数与画质档位按钮由 main.js 按 id / data-q 绑定 */
</script>

<template>
  <footer class="bottombar reveal reveal-4">
    <div class="legend">
      <span class="lg-title">图例</span>
      <span class="lg"><i class="sw cyan"></i>感知节点</span>
      <span class="lg"><i class="sw amber"></i>作业车辆</span>
      <span class="lg"><i class="sw green"></i>门禁通行</span>
      <span class="lg"><i class="sw blue"></i>数据链路</span>
    </div>
    <div class="footnote">
      <span class="mono" id="fps">-- FPS</span>
      <span class="sep">/</span>
      <span class="mono" id="draw">-- DRAW</span>
      <span class="sep">/</span>
      <span class="q-label">画质</span>
      <button class="q-btn active" data-q="high" type="button" aria-pressed="true">高</button>
      <button class="q-btn" data-q="balanced" type="button" aria-pressed="false">均衡</button>
      <button class="q-btn" data-q="eco" type="button" aria-pressed="false">省电</button>
      <span class="sep">/</span>
      <span>九大功能区 · 五网融合 · PBR 工业写实 · WS / TCP / SERIAL 数据接入</span>
    </div>
  </footer>
</template>
