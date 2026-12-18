<script setup>
/* 3D 已安装设备选中属性检查器：查看坐标/实时读数、绑定遥测 ID、调整分区与在线态、飞向定位与拆除 */
import { ref, watch } from 'vue';
import { ZONES_META } from '../iot/factoryMeta.js';

const props = defineProps({
  device: { type: Object, default: null },
  iot: { type: Object, required: true }
});
defineEmits(['close']);

const bindId = ref('');
const zone = ref('A');
const online = ref(true);

watch(
  () => props.device,
  (d) => {
    if (!d) return;
    bindId.value = d.bindId || '';
    zone.value = d.zone || 'A';
    online.value = d.online !== false;
  },
  { immediate: true }
);

function saveBind() {
  props.iot.actions.updateSelectedDevice({
    bindId: bindId.value.trim(),
    zone: zone.value,
    online: online.value
  });
}

function locate() {
  if (!props.device) return;
  props.iot.actions.focusTarget(props.device.bindId || props.device.name, props.device.zone);
}

const PRESET_IDS = ['TEMP-A01', 'COLD-B01', 'SMOKE-F01', 'RFID-D01', 'VIB-P01'];
</script>

<template>
  <aside v-if="device" class="inspector-card" role="dialog" aria-label="设备属性与遥测绑定">
    <header class="ins-head">
      <div>
        <span class="ins-tag">{{ device.module.toUpperCase() }} · {{ device.wall ? '墙装' : '地面基座' }}</span>
        <h4>{{ device.name }}</h4>
      </div>
      <button type="button" class="ins-close" title="取消选中" @click="$emit('close')">×</button>
    </header>

    <div class="ins-meta">
      <div><span>坐标</span><b class="mono">X{{ device.x.toFixed(1) }} Y{{ device.y.toFixed(1) }} Z{{ device.z.toFixed(1) }}</b></div>
      <div><span>实时值</span><b class="mono val">{{ device.value || '--' }}{{ device.unit || '' }}</b></div>
    </div>

    <div class="ins-field">
      <label>绑定遥测 ID</label>
      <input v-model="bindId" type="text" spellcheck="false" placeholder="例如 TEMP-A01" @keydown.enter="saveBind" />
      <div class="ins-chips">
        <button v-for="p in PRESET_IDS" :key="p" type="button" @click="bindId = p">{{ p }}</button>
      </div>
    </div>

    <div class="ins-row">
      <label>
        分区
        <select v-model="zone">
          <option v-for="z in ZONES_META" :key="z.id" :value="z.id">{{ z.id }} · {{ z.name }}</option>
        </select>
      </label>
      <label class="chk">
        <input v-model="online" type="checkbox" />
        设备在线
      </label>
    </div>

    <footer class="ins-actions">
      <button type="button" class="primary" @click="saveBind">保存绑定</button>
      <button type="button" @click="locate">定位</button>
      <button type="button" class="danger" @click="iot.actions.removeSelectedDevice()">拆除 (Del)</button>
    </footer>
  </aside>
</template>

<style scoped>
.inspector-card {
  position: fixed;
  right: 316px;
  top: 88px;
  z-index: 38;
  width: 288px;
  padding: 13px 15px;
  border-radius: 8px;
  background: rgba(8, 24, 38, 0.94);
  border: 1px solid rgba(53, 197, 241, 0.45);
  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.52);
  backdrop-filter: blur(12px);
  color: #e4f2fb;
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.ins-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
.ins-tag { font-family: var(--font-mono); font-size: 9px; letter-spacing: 0.08em; color: #35c5f1; }
.ins-head h4 { margin: 2px 0 0; font-size: 14px; color: #fff; }
.ins-close {
  width: 24px; height: 24px; border-radius: 4px; font-size: 16px; line-height: 1;
  border: 1px solid rgba(120, 190, 230, 0.25); background: rgba(14, 38, 60, 0.7); color: #a8cbe0;
}
.ins-meta { display: grid; grid-template-columns: 1.3fr 0.9fr; gap: 6px; }
.ins-meta div {
  padding: 5px 8px; border-radius: 4px;
  background: rgba(4, 15, 25, 0.68); border: 1px solid rgba(120, 190, 230, 0.14);
}
.ins-meta span { display: block; font-size: 9px; color: #7fa3bc; }
.ins-meta b { font-size: 11px; color: #dceef8; }
.ins-meta b.val { color: #35c5f1; font-size: 13px; }
.ins-field label { display: block; font-size: 11px; color: #9fc0d4; margin-bottom: 4px; }
.ins-field input, .ins-row select {
  width: 100%; height: 28px; padding: 0 8px; border-radius: 4px;
  border: 1px solid rgba(120, 190, 230, 0.28); background: rgba(4, 15, 25, 0.85);
  color: #e4f2fb; font-family: var(--font-mono); font-size: 11px;
}
.ins-chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 5px; }
.ins-chips button {
  padding: 2px 6px; border-radius: 3px; font-family: var(--font-mono); font-size: 9px;
  border: 1px solid rgba(53, 197, 241, 0.25); background: rgba(53, 197, 241, 0.08); color: #8ad6f5;
}
.ins-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11px; color: #9fc0d4; }
.ins-row label { display: flex; align-items: center; gap: 6px; }
.ins-row select { width: 110px; height: 26px; }
.ins-row .chk { cursor: pointer; }
.ins-actions { display: flex; gap: 6px; margin-top: 2px; }
.ins-actions button {
  flex: 1; height: 28px; border-radius: 4px; font-size: 11px;
  border: 1px solid rgba(120, 190, 230, 0.28); background: rgba(14, 38, 60, 0.72); color: #cfe6f4;
}
.ins-actions button.primary { background: #35c5f1; border-color: #35c5f1; color: #06151f; font-weight: 600; }
.ins-actions button.danger { border-color: rgba(255, 98, 87, 0.45); background: rgba(255, 98, 87, 0.14); color: #ffaaa2; }
@media (max-width: 1220px) { .inspector-card { right: 278px; } }
</style>
