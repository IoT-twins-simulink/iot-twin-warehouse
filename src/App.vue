<script setup>
import { onBeforeUnmount, onErrorCaptured, onMounted, ref } from 'vue';
import TopBar from './components/TopBar.vue';
import LeftPanel from './components/LeftPanel.vue';
import RightPanel from './components/RightPanel.vue';
import BottomBar from './components/BottomBar.vue';
import Overlays from './components/Overlays.vue';
import DataConsole from './components/DataConsole.vue';
import InspectionScreen from './components/InspectionScreen.vue';
import AlarmBanner from './components/AlarmBanner.vue';
import DemoOverlay from './components/DemoOverlay.vue';
import { useIot } from './iot/useIot.js';
import { useDemo } from './demo/useDemo.js';

const iot = useIot();
/* 解构为顶层 ref，模板才会自动解包（直接传 demo.xxx 会把 ref 对象传进子组件） */
const {
  active: demoActive,
  index: demoIndex,
  current: demoCurrent,
  progress: demoProgress,
  total: demoTotal,
  start: startDemo,
  stop: stopDemo,
  next: demoNext,
  prev: demoPrev
} = useDemo(iot);
const consoleOpen = ref(true);
const inspectOpen = ref(false);
const fatalError = ref('');

function toggleConsole(force) {
  consoleOpen.value = force === undefined ? !consoleOpen.value : !!force;
}

/* 快捷键：I 数据控制台 / O 检测大屏（输入控件聚焦时不响应，与原 bridge.js 一致） */
function onKey(e) {
  const tag = ((e.target && e.target.tagName) || '').toLowerCase();
  if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
  if (e.key === 'i' || e.key === 'I') toggleConsole();
  if (e.key === 'o' || e.key === 'O') inspectOpen.value = !inspectOpen.value;
}

/* Vue 层异常兜底：不让白屏，直接把错误显示出来 */
onErrorCaptured((err) => {
  fatalError.value = err && err.message ? err.message : String(err);
  console.error('Vue 组件异常', err);
  return false;
});

/* HUD DOM 提交后再动态加载场景引擎：各模块初始化时按 id 查询面板节点。
 * 全局标志防重入（热更新 / 重复挂载不双绑定 WebGL 与事件） */
onMounted(() => {
  if (!window.__WH_ENGINE_BOOTED__) {
    window.__WH_ENGINE_BOOTED__ = true;
    import('./engine/start.js').catch((err) => {
      console.error('场景引擎启动失败', err);
      fatalError.value = '引擎启动失败：' + (err && err.message ? err.message : err);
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

  <TopBar
    :console-open="consoleOpen"
    :demo-active="demoActive"
    :inspect-open="inspectOpen"
    @toggle="toggleConsole()"
    @demo="startDemo()"
    @reset="iot.actions.resetAll()"
    @inspect="inspectOpen = !inspectOpen"
  />
  <LeftPanel />
  <RightPanel />
  <Overlays />
  <BottomBar />

  <AlarmBanner :alert="iot.latestAlert" @close="iot.actions.dismissAlert()" />
  <DemoOverlay
    :active="demoActive"
    :current="demoCurrent"
    :index="demoIndex"
    :total="demoTotal"
    :progress="demoProgress"
    @stop="stopDemo()"
    @prev="demoPrev()"
    @next="demoNext()"
  />

  <DataConsole :visible="consoleOpen" :iot="iot" @close="toggleConsole(false)" />
  <InspectionScreen v-if="inspectOpen" @close="inspectOpen = false" />

  <div v-if="fatalError" class="error-overlay" role="alert">
    <div class="error-card">
      <h3>运行异常</h3>
      <p>{{ fatalError }}</p>
      <button type="button" @click="fatalError = ''">关闭提示</button>
    </div>
  </div>
</template>
