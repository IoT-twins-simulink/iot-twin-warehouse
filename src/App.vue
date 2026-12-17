<script setup>
import { computed, onBeforeUnmount, onErrorCaptured, onMounted, ref } from 'vue';
import TopBar from './components/TopBar.vue';
import LeftPanel from './components/LeftPanel.vue';
import RightPanel from './components/RightPanel.vue';
import BottomBar from './components/BottomBar.vue';
import Overlays from './components/Overlays.vue';
import AlarmBanner from './components/AlarmBanner.vue';
import DemoOverlay from './components/DemoOverlay.vue';
import DataConsole from './components/DataConsole.vue';
import InspectionScreen from './components/InspectionScreen.vue';
import RulesDrawer from './components/RulesDrawer.vue';
import DeviceInspector from './components/DeviceInspector.vue';
import { useIot } from './iot/useIot.js';
import { useDemo } from './demo/useDemo.js';

const iot = useIot();
const {
  active: demoActive,
  index: demoIndex,
  total: demoTotal,
  current: demoCurrent,
  progress: demoProgress,
  start: startDemo,
  stop: stopDemo,
  next: nextDemo,
  prev: prevDemo
} = useDemo(iot);

const consoleOpen = ref(true);
const inspectOpen = ref(false);
const rulesOpen = ref(false);
const fatalError = ref('');

const unackedCount = computed(() => (iot.alerts || []).filter((a) => !a.acked).length);

function toggleConsole(open) {
  consoleOpen.value = open === undefined ? !consoleOpen.value : !!open;
}

function closeInspector() {
  if (iot.actions && typeof iot.actions.clearSelectedDevice === 'function') {
    iot.actions.clearSelectedDevice();
  } else {
    iot.selectedDevice = null;
  }
  if (typeof window !== 'undefined' && window.WH && window.WH.INSTALL && window.WH.INSTALL.selectDevice) {
    window.WH.INSTALL.selectDevice(null);
  }
}

/* 快捷键：I 数据控制台 / O 检测大屏 / B 联动规则与告警处置 */
function onKey(e) {
  const tag = ((e.target && e.target.tagName) || '').toLowerCase();
  if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
  if (e.key === 'i' || e.key === 'I') toggleConsole();
  if (e.key === 'o' || e.key === 'O') inspectOpen.value = !inspectOpen.value;
  if (e.key === 'b' || e.key === 'B') rulesOpen.value = !rulesOpen.value;
}

/* 全局错误边界：防止运行时异常导致整个应用白屏 */
onErrorCaptured((err) => {
  fatalError.value = err && err.message ? err.message : String(err);
  return false;
});

onMounted(() => {
  if (!window.__WH_ENGINE_BOOTED__) {
    window.__WH_ENGINE_BOOTED__ = true;
    import('./engine/start.js')
      .then(() => {
        if (iot.actions && typeof iot.actions.attachEngine === 'function') {
          iot.actions.attachEngine();
        }
      })
      .catch((err) => {
        fatalError.value = err && err.message ? err.message : String(err);
      });
  } else if (iot.actions && typeof iot.actions.attachEngine === 'function') {
    iot.actions.attachEngine();
  }
  document.addEventListener('keydown', onKey);
});

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKey);
});
</script>

<template>
  <canvas id="scene"></canvas>

  <TopBar
    :console-open="consoleOpen"
    :demo-active="demoActive"
    :inspect-open="inspectOpen"
    :rules-open="rulesOpen"
    :unacked-count="unackedCount"
    :light-preset="iot.lightPreset || 'day'"
    @toggle="toggleConsole()"
    @demo="startDemo()"
    @reset="iot.actions.resetAll()"
    @inspect="inspectOpen = !inspectOpen"
    @rules="rulesOpen = !rulesOpen"
    @light="iot.actions.setLightPreset($event)"
  />
  <LeftPanel />
  <RightPanel :iot="iot" @open-rules="rulesOpen = true" />
  <Overlays />
  <BottomBar />

  <AlarmBanner :alert="iot.latestAlert" @close="iot.actions.dismissAlert()" />
  <DemoOverlay
    :active="demoActive"
    :current="demoCurrent"
    :index="demoIndex"
    :total="demoTotal"
    :progress="demoProgress"
    @prev="prevDemo"
    @next="nextDemo"
    @stop="stopDemo"
  />
  <DeviceInspector :device="iot.selectedDevice" :iot="iot" @close="closeInspector" />
  <DataConsole :visible="consoleOpen" :iot="iot" @close="toggleConsole(false)" />
  <RulesDrawer :visible="rulesOpen" :iot="iot" @close="rulesOpen = false" />
  <InspectionScreen v-if="inspectOpen" :iot="iot" @close="inspectOpen = false" />

  <div v-if="fatalError" class="error-overlay" role="alert">
    <div class="error-card">
      <h3>界面遇到异常</h3>
      <p>{{ fatalError }}</p>
      <button type="button" @click="fatalError = ''">关闭提示</button>
    </div>
  </div>
</template>
