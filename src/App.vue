<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';
import TopBar from './components/TopBar.vue';
import LeftPanel from './components/LeftPanel.vue';
import RightPanel from './components/RightPanel.vue';
import BottomBar from './components/BottomBar.vue';
import Overlays from './components/Overlays.vue';
import DataConsole from './components/DataConsole.vue';
import { useIot } from './iot/useIot.js';

const iot = useIot();
const consoleOpen = ref(true);

function toggleConsole(force) {
  consoleOpen.value = force === undefined ? !consoleOpen.value : !!force;
}

/* 快捷键 I：开关数据接入控制台（输入控件聚焦时不响应，与原 bridge.js 一致） */
function onKey(e) {
  if (e.key !== 'i' && e.key !== 'I') return;
  const tag = ((e.target && e.target.tagName) || '').toLowerCase();
  if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
  toggleConsole();
}

/* HUD DOM 提交后再动态加载场景引擎：各模块初始化时按 id 查询面板节点。
 * 全局标志防重入（热更新 / 重复挂载不双绑定 WebGL 与事件） */
onMounted(() => {
  if (!window.__WH_ENGINE_BOOTED__) {
    window.__WH_ENGINE_BOOTED__ = true;
    import('./engine/start.js').catch((err) => {
      console.error('场景引擎启动失败', err);
      const el = document.getElementById('loadingStep');
      if (el) {
        el.textContent = '引擎错误：' + (err && err.message ? err.message : err);
        el.style.color = '#ff9a3c';
      }
    });
  }
  document.addEventListener('keydown', onKey);
});

onBeforeUnmount(() => document.removeEventListener('keydown', onKey));
</script>

<template>
  <canvas id="scene" aria-label="智慧仓储中心三维场景"></canvas>

  <TopBar :console-open="consoleOpen" @toggle="toggleConsole()" />
  <LeftPanel />
  <RightPanel />
  <Overlays />
  <BottomBar />

  <DataConsole :visible="consoleOpen" :iot="iot" @close="toggleConsole(false)" />
</template>
