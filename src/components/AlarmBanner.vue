<script setup>
/* 顶部告警横幅：P0 红 / P1 橙 / P2 黄，6 秒后自动消失，可手动关闭 */
defineProps({ alert: { type: Object, default: null } });
defineEmits(['close']);
</script>

<template>
  <transition name="alarm">
    <div v-if="alert" class="alarm-banner" :class="alert.level">
      <span class="alarm-level">{{ alert.level }}</span>
      <span class="alarm-body">
        <b>{{ alert.device || '未知设备' }}</b>
        <i v-if="alert.zone"> · {{ alert.zone }} 区</i>
        <em>{{ alert.message }}</em>
        <small v-if="alert.metric">（{{ alert.metric }} = {{ alert.value }}）</small>
      </span>
      <button type="button" aria-label="关闭告警" @click="$emit('close')">×</button>
    </div>
  </transition>
</template>
