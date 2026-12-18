<script setup>
/* 12 条联动规则管理 & 告警处置中心抽屉 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

const props = defineProps({
  visible: Boolean,
  iot: { type: Object, required: true }
});
const emit = defineEmits(['close']);

const tab = ref('rules'); // 'rules' | 'alerts'
const sevFilter = ref('ALL');

const unackedCount = computed(() => (props.iot.alerts || []).filter((a) => !a.acked).length);
const filteredAlerts = computed(() => {
  const list = props.iot.alerts || [];
  if (sevFilter.value === 'ALL') return list;
  return list.filter((a) => a.level === sevFilter.value);
});

function toggleRule(r) {
  props.iot.actions.updateRule({ id: r.id, enabled: !r.enabled });
}

function updateThreshold(r, key, val) {
  const parsed = val === '' ? null : Number(val);
  if (parsed !== null && !Number.isFinite(parsed)) return;
  props.iot.actions.updateRule({ id: r.id, [key]: parsed });
}

function locateAlert(a) {
  props.iot.actions.focusTarget(a.device, a.zone);
  emit('close');
}

function onEsc(e) {
  if (props.visible && e.key === 'Escape') emit('close');
}
onMounted(() => document.addEventListener('keydown', onEsc));
onBeforeUnmount(() => document.removeEventListener('keydown', onEsc));

const DRILLS = [
  { id: 'cold', label: '冷链超温 R02', tone: 'cyan' },
  { id: 'fire', label: '消防火警 R04', tone: 'red' },
  { id: 'access', label: '门禁锁定 R07', tone: 'amber' },
  { id: 'line', label: '产线停机 R05', tone: 'amber' }
];
</script>

<template>
  <div v-if="visible" class="drawer-mask" role="dialog" aria-label="联动规则与告警处置" @click.self="$emit('close')">
    <section class="rules-drawer">
      <header class="rd-head">
        <div>
          <h3>联动规则与告警处置</h3>
          <p>12 LINKAGE RULES · 3D ACTUATOR INTERLOCK · REAL-TIME ACK</p>
        </div>
        <div class="rd-tabs">
          <button type="button" :class="{ active: tab === 'rules' }" @click="tab = 'rules'">
            联动规则 ({{ iot.rules.length }})
          </button>
          <button type="button" :class="{ active: tab === 'alerts' }" @click="tab = 'alerts'">
            告警处置 <em v-if="unackedCount" class="rd-badge">{{ unackedCount }}</em>
          </button>
        </div>
        <button type="button" class="rd-close" title="关闭 (Esc)" @click="$emit('close')">×</button>
      </header>

      <!-- 一键联动演练区 -->
      <div class="rd-drills">
        <span class="rd-drill-label">联动演练</span>
        <button
          v-for="d in DRILLS"
          :key="d.id"
          type="button"
          class="rd-drill-btn"
          :data-tone="d.tone"
          :class="{ on: iot.activeDrill === d.id }"
          @click="iot.actions.triggerDrill(d.id)"
        >
          {{ d.label }}
        </button>
        <button type="button" class="rd-drill-reset" @click="iot.actions.clearDrill()">解除演练</button>
      </div>

      <!-- Tab 1: 12 条联动规则 -->
      <div v-if="tab === 'rules'" class="rd-body">
        <div v-for="r in iot.rules" :key="r.id" class="rd-rule" :class="{ disabled: !r.enabled }">
          <div class="rd-rule-main">
            <span class="rd-id">{{ r.id }}</span>
            <span class="rd-lv" :class="'lv-' + r.level">{{ r.level }}</span>
            <span class="rd-zone">{{ r.zone }}区</span>
            <b class="rd-name">{{ r.name }}</b>
            <span class="rd-action">{{ r.action }}</span>
            <span v-if="r.triggerCount" class="rd-hits">触发 {{ r.triggerCount }} 次</span>
          </div>
          <div class="rd-rule-ctrl">
            <label v-if="r.min !== null">
              下限
              <input
                type="number"
                step="0.5"
                :value="r.min"
                @change="updateThreshold(r, 'min', $event.target.value)"
              />
            </label>
            <label v-if="r.max !== null">
              上限
              <input
                type="number"
                step="0.5"
                :value="r.max"
                @change="updateThreshold(r, 'max', $event.target.value)"
              />
            </label>
            <button
              type="button"
              class="rd-switch"
              :class="{ on: r.enabled }"
              @click="toggleRule(r)"
            >
              {{ r.enabled ? '启用' : '停用' }}
            </button>
          </div>
        </div>
      </div>

      <!-- Tab 2: 告警处置中心 -->
      <div v-else class="rd-body">
        <div class="rd-filter">
          <button
            v-for="lv in ['ALL', 'P0', 'P1', 'P2']"
            :key="lv"
            type="button"
            :class="{ active: sevFilter === lv }"
            @click="sevFilter = lv"
          >
            {{ lv === 'ALL' ? '全部' : lv }}
          </button>
        </div>

        <p v-if="!filteredAlerts.length" class="rd-empty">当前无待处理告警，系统运行平稳。</p>
        <div v-for="a in filteredAlerts" :key="a.id" class="rd-alert" :class="{ acked: a.acked }">
          <span class="rd-lv" :class="'lv-' + a.level">{{ a.level }}</span>
          <div class="rd-alert-info">
            <div class="rd-alert-top">
              <b>{{ a.device || '未知设备' }}</b>
              <span v-if="a.zone">{{ a.zone }}区</span>
              <span class="mono">{{ a.ts }}</span>
              <span v-if="a.ruleId" class="rd-id">{{ a.ruleId }}</span>
            </div>
            <p class="rd-alert-msg">{{ a.message }}</p>
            <p v-if="a.action" class="rd-alert-act">联动：{{ a.action }}</p>
          </div>
          <div class="rd-alert-btns">
            <button type="button" @click="locateAlert(a)">定位</button>
            <button
              type="button"
              class="ack"
              :disabled="a.acked"
              @click="iot.actions.ackAlert(a.id)"
            >
              {{ a.acked ? '已处置' : '确认' }}
            </button>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.drawer-mask {
  position: fixed; inset: 0; z-index: 820;
  background: rgba(4, 10, 18, 0.56);
  backdrop-filter: blur(4px);
  display: flex; justify-content: flex-end; padding: 14px;
}
.rules-drawer {
  width: min(680px, 95vw);
  display: flex; flex-direction: column; gap: 10px;
  background: linear-gradient(180deg, rgba(8, 22, 36, 0.98), rgba(6, 16, 26, 0.98));
  border: 1px solid rgba(90, 160, 195, 0.34);
  border-radius: 10px;
  padding: 14px 16px;
  color: #e4f2fb;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
}
.rd-head { display: flex; align-items: center; gap: 12px; border-bottom: 1px solid rgba(120, 190, 230, 0.16); padding-bottom: 10px; }
.rd-head h3 { margin: 0; font-size: 16px; font-family: var(--font-display); }
.rd-head p { margin: 2px 0 0; font-size: 10px; font-family: var(--font-mono); color: #7fa3bc; letter-spacing: 0.08em; }
.rd-tabs { margin-left: auto; display: flex; gap: 6px; }
.rd-tabs button {
  padding: 5px 11px; border-radius: 5px; font-size: 12px;
  border: 1px solid rgba(120, 190, 230, 0.24);
  background: rgba(14, 38, 60, 0.6); color: #9fc0d4;
}
.rd-tabs button.active { background: rgba(53, 197, 241, 0.22); border-color: #35c5f1; color: #eef8ff; }
.rd-badge {
  font-style: normal; display: inline-block; margin-left: 4px; padding: 0 5px; border-radius: 9px;
  background: #ff5345; color: #fff; font-size: 10px; font-family: var(--font-mono);
}
.rd-close {
  width: 28px; height: 28px; border-radius: 6px; font-size: 18px; line-height: 1;
  border: 1px solid rgba(120, 190, 230, 0.24); background: rgba(14, 38, 60, 0.6); color: #b7d5e8;
}
.rd-drills {
  display: flex; align-items: center; gap: 7px; flex-wrap: wrap;
  padding: 8px 10px; border-radius: 7px;
  background: rgba(12, 32, 50, 0.72); border: 1px solid rgba(90, 160, 195, 0.2);
}
.rd-drill-label { font-size: 11px; color: #8db0c7; font-family: var(--font-mono); margin-right: 4px; }
.rd-drill-btn {
  padding: 4px 10px; border-radius: 5px; font-size: 12px;
  border: 1px solid rgba(53, 197, 241, 0.35); background: rgba(53, 197, 241, 0.12); color: #bae8fc;
}
.rd-drill-btn[data-tone='red'] { border-color: rgba(255, 98, 87, 0.45); background: rgba(255, 98, 87, 0.14); color: #ffb2aa; }
.rd-drill-btn[data-tone='amber'] { border-color: rgba(255, 178, 63, 0.45); background: rgba(255, 178, 63, 0.14); color: #ffd99a; }
.rd-drill-btn.on { box-shadow: 0 0 0 1px currentColor inset; font-weight: 600; }
.rd-drill-reset {
  margin-left: auto; padding: 4px 10px; border-radius: 5px; font-size: 12px;
  border: 1px solid rgba(69, 214, 160, 0.45); background: rgba(69, 214, 160, 0.14); color: #9cf2d0;
}
.rd-body { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 7px; padding-right: 3px; }
.rd-rule {
  display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
  padding: 9px 11px; border-radius: 7px;
  background: rgba(14, 34, 52, 0.72); border: 1px solid rgba(90, 160, 195, 0.2);
}
.rd-rule.disabled { opacity: 0.55; }
.rd-rule-main { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; flex: 1 1 320px; }
.rd-id { font-family: var(--font-mono); font-size: 11px; color: #35c5f1; font-weight: 600; }
.rd-lv { font-family: var(--font-mono); font-size: 10px; padding: 2px 6px; border-radius: 4px; font-weight: 700; }
.lv-P0 { background: rgba(255, 83, 69, 0.22); color: #ff8f86; }
.lv-P1 { background: rgba(255, 154, 60, 0.20); color: #ffc080; }
.lv-P2 { background: rgba(240, 189, 44, 0.18); color: #ffe08a; }
.rd-zone { font-size: 11px; color: #9ac0d6; background: rgba(255, 255, 255, 0.06); padding: 1px 6px; border-radius: 4px; }
.rd-name { font-size: 13px; color: #ebf7ff; }
.rd-action { font-size: 11px; color: #8db0c7; }
.rd-hits { font-family: var(--font-mono); font-size: 10px; color: #ffb23f; }
.rd-rule-ctrl { display: flex; align-items: center; gap: 8px; }
.rd-rule-ctrl label { display: flex; align-items: center; gap: 4px; font-size: 11px; color: #8db0c7; }
.rd-rule-ctrl input {
  width: 62px; height: 24px; padding: 0 5px; border-radius: 4px;
  border: 1px solid rgba(120, 190, 230, 0.28); background: rgba(5, 16, 26, 0.9);
  color: #e4f2fb; font-family: var(--font-mono); font-size: 11px;
}
.rd-switch {
  padding: 4px 10px; border-radius: 4px; font-size: 11px;
  border: 1px solid rgba(120, 190, 230, 0.28); background: rgba(20, 42, 62, 0.7); color: #9fc0d4;
}
.rd-switch.on { border-color: rgba(69, 214, 160, 0.55); background: rgba(69, 214, 160, 0.18); color: #9cf2d0; }
.rd-filter { display: flex; gap: 6px; margin-bottom: 4px; }
.rd-filter button {
  padding: 3px 10px; border-radius: 4px; font-size: 11px; font-family: var(--font-mono);
  border: 1px solid rgba(120, 190, 230, 0.22); background: rgba(14, 38, 60, 0.5); color: #9fc0d4;
}
.rd-filter button.active { border-color: #35c5f1; background: rgba(53, 197, 241, 0.22); color: #eef8ff; }
.rd-empty { font-size: 12px; color: #7fa3bc; text-align: center; padding: 28px 0; }
.rd-alert {
  display: flex; align-items: center; gap: 10px;
  padding: 9px 11px; border-radius: 7px;
  background: rgba(14, 34, 52, 0.72); border: 1px solid rgba(255, 154, 60, 0.28);
}
.rd-alert.acked { opacity: 0.55; border-color: rgba(90, 160, 195, 0.16); }
.rd-alert-info { flex: 1; min-width: 0; }
.rd-alert-top { display: flex; align-items: center; gap: 8px; font-size: 12px; color: #9fc0d4; }
.rd-alert-top b { color: #eef8ff; }
.rd-alert-msg { margin: 3px 0 0; font-size: 12px; color: #ffd9b3; }
.rd-alert-act { margin: 2px 0 0; font-size: 11px; color: #83d8bc; }
.rd-alert-btns { display: flex; gap: 6px; }
.rd-alert-btns button {
  padding: 4px 9px; border-radius: 4px; font-size: 11px;
  border: 1px solid rgba(53, 197, 241, 0.38); background: rgba(53, 197, 241, 0.14); color: #aee7ff;
}
.rd-alert-btns button.ack { border-color: rgba(69, 214, 160, 0.45); background: rgba(69, 214, 160, 0.14); color: #9cf2d0; }
.rd-alert-btns button:disabled { opacity: 0.45; cursor: not-allowed; }
</style>
