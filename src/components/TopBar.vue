<script setup>
/* 顶栏：V6.0 标识 + 光照时段切换 + 联动规则抽屉 + 控制台 / 大屏 / 演示 / 重置 */
defineProps({
  consoleOpen: Boolean,
  demoActive: Boolean,
  inspectOpen: Boolean,
  rulesOpen: Boolean,
  unackedCount: { type: Number, default: 0 },
  lightPreset: { type: String, default: 'day' }
});
defineEmits(['toggle', 'demo', 'reset', 'inspect', 'rules', 'light']);

const LIGHTS = [
  { id: 'day', label: '昼', title: '晴昼工业光照' },
  { id: 'dusk', label: '昏', title: '黄昏黄金时刻' },
  { id: 'night', label: '夜', title: '夜间厂区照明' }
];
</script>

<template>
  <header class="topbar reveal reveal-1">
    <div class="brand">
      <div class="brand-mark" aria-hidden="true">◈</div>
      <div class="brand-text">
        <p class="eyebrow">FIRST-PERSON DIGITAL TWIN <span>/</span> 物联网设计大赛</p>
        <h1>智慧数字工厂 <em id="brandMode">· 第一人称</em></h1>
      </div>
    </div>
    <div class="topmeta">
      <span class="live"><i></i> LIVE 实时映射</span>
      <span class="divider"></span>
      <span class="mono" id="clock">--:--:--</span>
      <span class="divider"></span>
      <span class="build">V6.0 <b>·</b> 111 类 / 304 台</span>
      <div class="light-seg" role="group" aria-label="场景光照">
        <button
          v-for="l in LIGHTS"
          :key="l.id"
          type="button"
          :class="{ active: lightPreset === l.id }"
          :title="l.title"
          @click="$emit('light', l.id)"
        >
          {{ l.label }}
        </button>
      </div>
      <button
        type="button"
        :class="'top-btn' + (rulesOpen ? ' primary' : '')"
        id="topRules"
        title="联动规则与告警处置 (B)"
        @click="$emit('rules')"
      >
        联动
        <em v-if="unackedCount > 0" class="top-badge">{{ unackedCount }}</em>
        <kbd v-else>B</kbd>
      </button>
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
