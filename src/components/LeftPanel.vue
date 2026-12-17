<script setup>
/* 左侧控制台骨架：libTabs / libGrid / viewlist / layerlist 由 installer.js 与 main.js 填充 */
</script>

<template>
  <aside class="panel panel-left reveal reveal-2" aria-label="漫游与场景控制">
    <section class="pblock pblock-lib">
      <h2><b>01</b> 设备库 <span>LIBRARY</span><small id="libCount">0 类</small></h2>
      <div class="lib-search"><input id="libSearch" type="search" placeholder="搜索设备 / 型号…" autocomplete="off" /></div>
      <div class="lib-tabs" id="libTabs"></div>
      <div class="lib-grid" id="libGrid"></div>
      <p class="lib-hint" id="libHint">选择设备 → 点击场景安装 · 非安装模式点设备可绑定遥测/删除</p>
      <div class="lib-actions">
        <span class="lib-total">已装 <b id="libTotal">0 台</b></span>
        <button class="tool-btn" id="libSeed" type="button">示例</button>
        <button class="tool-btn" id="libUndo" type="button" title="撤销安装/删除 (Ctrl+Z)">撤销</button>
        <button class="tool-btn" id="libExport" type="button">导出</button>
        <button class="tool-btn" id="libImport" type="button">导入</button>
        <button class="tool-btn" id="libClear" type="button">清空</button>
        <button class="tool-btn" id="libCancel" type="button">退出</button>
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
      <h2><b>03</b> 传送点 <span>WAYPOINTS</span><small>快捷键 1–9</small></h2>
      <div class="viewlist" id="viewlist"></div>
    </section>

    <section class="pblock">
      <h2><b>04</b> 图层 <span>LAYERS</span><small>R G N K T L V</small></h2>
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
      <p class="hint-text" id="motionHint">门口 RFID 每 12 秒演示刷卡联动；支持点击已装设备绑定遥测 ID，图层「温度热力」可查看全厂温度分布。</p>
    </section>
  </aside>
</template>
