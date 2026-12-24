<script setup>
/* 载入遮罩 / 热点层 / 详情卡 / 触屏方向键 / Toast / 沉浸提示 */
</script>

<template>
  <div class="vignette" aria-hidden="true"></div>
  <div class="grain" aria-hidden="true"></div>
  <div class="crosshair" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
  <div class="fp-cross" aria-hidden="true"><i></i><i></i><b></b></div>

  <div id="loading" class="loading">
    <div class="loading-inner">
      <div class="loading-mark">◈</div>
      <div class="loading-title">智慧数字工厂</div>
      <div class="loading-sub">FIRST-PERSON DIGITAL TWIN · V6.0 · VUE / TAURI</div>
      <div class="loading-bar"><i></i></div>
      <div class="loading-step" id="loadingStep">正在构建几何…</div>
    </div>
  </div>

  <div id="hotspots" class="hotspots" aria-label="场景热点"></div>

  <div id="infocard" class="infocard" role="dialog" aria-label="区域详情" hidden>
    <button class="info-close" id="infoClose" type="button" aria-label="关闭详情">×</button>
    <p class="info-tag" id="infoTag"></p>
    <h3 id="infoTitle"></h3>
    <p class="info-body" id="infoBody"></p>
    <div class="info-stats" id="infoStats"></div>
  </div>

  <div class="dpad" id="dpad" aria-label="移动控制">
    <button data-k="w" class="dp-w" type="button" aria-label="前进">▲</button>
    <button data-k="a" class="dp-a" type="button" aria-label="左移">◀</button>
    <button data-k="s" class="dp-s" type="button" aria-label="后退">▼</button>
    <button data-k="d" class="dp-d" type="button" aria-label="右移">▶</button>
    <button data-k="e" class="dp-e" type="button" aria-label="上升">＋</button>
    <button data-k="q" class="dp-q" type="button" aria-label="下降">－</button>
    <button data-k="shift" class="dp-boost" type="button" aria-label="加速">快</button>
  </div>

  <div class="toast" id="toast" role="status" aria-live="polite"></div>
  <div class="immersive-tip" id="immersiveTip">全屏沉浸 · 鼠标环视 &nbsp;|&nbsp; W A S D 移动 &nbsp;|&nbsp; Q / E 升降 &nbsp;|&nbsp; P 截图 &nbsp;|&nbsp; H 界面 &nbsp;|&nbsp; F 退出</div>
</template>
