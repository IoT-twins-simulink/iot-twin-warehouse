<script setup>
/* 顶栏：静态骨架 + 「数据 / 演示 / 重置」按钮（Vue 状态），其余按钮由引擎按 id 绑定行为 */
defineProps({ consoleOpen: Boolean, demoActive: Boolean, inspectOpen: Boolean });
defineEmits(['toggle', 'demo', 'reset', 'inspect']);
</script>

<template>
  <header class="topbar reveal reveal-1">
    <div class="brand">
      <div class="brand-mark" aria-hidden="true">◈</div>
      <div class="brand-text">
        <p class="eyebrow">FIRST-PERSON DIGITAL TWIN <span>/</span> 物联网设计大赛</p>
        <h1>智慧仓储中心 <em id="brandMode">· 第一人称</em></h1>
      </div>
    </div>
    <div class="topmeta">
      <span class="live"><i></i> LIVE 实时映射</span>
      <span class="divider"></span>
      <span class="mono" id="clock">--:--:--</span>
      <span class="divider"></span>
      <span class="build">V4.1 <b>·</b> 111 类 / 304 台</span>
      <button
        type="button"
        :class="'top-btn' + (consoleOpen ? ' primary' : '')"
        id="topIot"
        title="打开 / 关闭数据接入控制台 (I)"
        @click="$emit('toggle')"
      >
        数据 <kbd>I</kbd>
      </button>
      <button
        type="button"
        :class="'top-btn' + (inspectOpen ? ' primary' : '')"
        id="topInspect"
        title="全流程自动化检测大屏 (O)"
        @click="$emit('inspect')"
      >
        大屏 <kbd>O</kbd>
      </button>
      <button
        type="button"
        :class="'top-btn' + (demoActive ? ' primary' : '')"
        id="topDemo"
        title="一键演示：自动巡场 + 讲解字幕"
        @click="$emit('demo')"
      >
        {{ demoActive ? '演示中' : '演示' }}
      </button>
      <button type="button" class="top-btn" id="topReset" title="重置设备部署 / 日志 / 历史 / 视角" @click="$emit('reset')">
        重置
      </button>
      <button class="top-btn" id="topShot" type="button" title="保存当前画面 (P)">截图 <kbd>P</kbd></button>
      <button class="top-btn primary" id="topFull" type="button" title="全屏沉浸 (F)">沉浸 <kbd>F</kbd></button>
    </div>
  </header>
</template>
