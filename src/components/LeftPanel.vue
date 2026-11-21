<script setup>
/* 左侧控制台骨架：libTabs / libGrid / viewlist / layerlist 等容器由
 * installer.js 与 main.js 按原 id 契约填充，本组件模板无响应式数据，
 * Vue 不会重渲染覆盖引擎写入的 DOM。 */
</script>

<template>
  <aside class="panel panel-left reveal reveal-2" aria-label="漫游与场景控制">
    <section class="pblock pblock-lib">
      <h2><b>01</b> 设备库 <span>LIBRARY</span><small id="libCount">0 类</small></h2>
      <div class="lib-search"><input id="libSearch" type="search" placeholder="搜索设备 / 型号…" autocomplete="off" /></div>
      <div class="lib-tabs" id="libTabs"></div>
      <div class="lib-grid" id="libGrid"></div>
      <p class="lib-hint" id="libHint">选择设备 → 在场景中点击安装 · <kbd>R</kbd> 旋转 · 右键拆除</p>
      <div class="lib-actions">
        <span class="lib-total">已装 <b id="libTotal">0 台</b></span>
        <button class="tool-btn" id="libSeed" type="button">示例</button>
        <button class="tool-btn" id="libExport" type="button">导出</button>
        <button class="tool-btn" id="libImport" type="button">导入</button>
        <button class="tool-btn" id="libClear" type="button">清空</button>
        <button class="tool-btn" id="libCancel" type="button">退出安装</button>
      </div>
    </section>

    <section class="pblock">
      <h2><b>02</b> 漫游 <span>MODE</span><small>M 切换</small></h2>
      <div class="mode-row">
        <button class="mode-btn active" id="modeFp" type="button" aria-pressed="true">第一人称 <span>FPV</span></button>
        <button class="mode-btn" id="modeGod" type="button" aria-pressed="false">上帝视角 <span>GOD</span></button>
      </div>
      <p class="hint-text" id="controlHint">WASD 移动 · E/空格上升 · Q/C/Shift 下降 · Ctrl 加速 · 拖拽转头 · 滚轮调速 14 m/s</p>
    </section>

    <section class="pblock">
      <h2><b>03</b> 传送点 <span>WAYPOINTS</span><small>快捷键 1–7</small></h2>
      <div class="viewlist" id="viewlist"></div>
    </section>

    <section class="pblock">
      <h2><b>04</b> 图层 <span>LAYERS</span><small>R G N K T L</small></h2>
      <div class="layerlist" id="layerlist"></div>
    </section>

    <section class="pblock pblock-tight">
      <h2><b>05</b> 工具 <span>TOOLS</span></h2>
      <div class="tool-grid">
        <button class="tool-btn" id="btnShot" type="button">截图 <kbd>P</kbd></button>
        <button class="tool-btn" id="btnFull" type="button">全屏沉浸 <kbd>F</kbd></button>
        <button class="tool-btn" id="btnLock" type="button" aria-pressed="false">锁定鼠标</button>
        <button class="tool-btn" id="btnHud" type="button" aria-pressed="false">隐藏界面 <kbd>H</kbd></button>
        <button class="tool-btn" id="btnOrbit" type="button" aria-pressed="false">自动环绕</button>
        <button class="tool-btn" id="btnPause" type="button" aria-pressed="false">暂停作业 <kbd>X</kbd></button>
      </div>
      <p class="hint-text" id="motionHint">门口 RFID 每 12 秒演示一次刷卡 → 自动开门 → 闸机放行 → 考勤登记；深色外壳设备为实景贴图，绿色铭牌为暂缺贴图的占位设备。</p>
    </section>
  </aside>
</template>
