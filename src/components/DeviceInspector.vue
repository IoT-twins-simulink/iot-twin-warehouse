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
  background: rgba(26,23,20, 0.94);
  border: 1px solid rgba(241,172,53, 0.45);
  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.52);
  backdrop-filter: blur(12px);
  color: #fbf3e4;
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.ins-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
.ins-tag { font-family: var(--font-mono); font-size: 9px; letter-spacing: 0.08em; color: #f1ac35; }
.ins-head h4 { margin: 2px 0 0; font-size: 14px; color: #fff; }
.ins-close {
  width: 24px; height: 24px; border-radius: 4px; font-size: 16px; line-height: 1;
  border: 1px solid rgba(230,190,120, 0.25); background: rgba(42,37,32, 0.7); color: #cac4be;
}
.ins-meta { display: grid; grid-template-columns: 1.3fr 0.9fr; gap: 6px; }
.ins-meta div {
  padding: 5px 8px; border-radius: 4px;
  background: rgba(17,14,12, 0.68); border: 1px solid rgba(230,190,120, 0.14);
}
.ins-meta span { display: block; font-size: 9px; color: #a49e97; }
.ins-meta b { font-size: 11px; color: #f8eedc; }
.ins-meta b.val { color: #f1ac35; font-size: 13px; }
.ins-field label { display: block; font-size: 11px; color: #bfbab4; margin-bottom: 4px; }
.ins-field input, .ins-row select {
  width: 100%; height: 28px; padding: 0 8px; border-radius: 4px;
  border: 1px solid rgba(230,190,120, 0.28); background: rgba(17,14,12, 0.85);
  color: #fbf3e4; font-family: var(--font-mono); font-size: 11px;
}
.ins-chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 5px; }
.ins-chips button {
  padding: 2px 6px; border-radius: 3px; font-family: var(--font-mono); font-size: 9px;
  border: 1px solid rgba(241,172,53, 0.25); background: rgba(241,172,53, 0.08); color: #f5ce8a;
}
.ins-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11px; color: #bfbab4; }
.ins-row label { display: flex; align-items: center; gap: 6px; }
.ins-row select { width: 110px; height: 26px; }
.ins-row .chk { cursor: pointer; }
.ins-actions { display: flex; gap: 6px; margin-top: 2px; }
.ins-actions button {
  flex: 1; height: 28px; border-radius: 4px; font-size: 11px;
  border: 1px solid rgba(230,190,120, 0.28); background: rgba(42,37,32, 0.72); color: #f4e6cf;
}
.ins-actions button.primary { background: #f1ac35; border-color: #f1ac35; color: #151210; font-weight: 600; }
.ins-actions button.danger { border-color: rgba(255, 98, 87, 0.45); background: rgba(255, 98, 87, 0.14); color: #ffaaa2; }
@media (max-width: 1220px) { .inspector-card { right: 278px; } }
</style>
