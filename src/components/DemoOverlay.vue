<script setup>
/* 一键演示字幕条：底部居中，显示当前机位讲解与进度 */
defineProps({
  active: Boolean,
  current: { type: Object, default: null },
  index: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
  progress: { type: Number, default: 0 }
});
defineEmits(['stop', 'prev', 'next']);
</script>

<template>
  <transition name="demo">
    <div v-if="active && current" class="demo-overlay">
      <div class="demo-progress"><i :style="{ width: (progress * 100).toFixed(1) + '%' }"></i></div>
      <div class="demo-caption">
        <div class="demo-head">
          <span class="demo-step">{{ index + 1 }} / {{ total }}</span>
          <b>{{ current.title }}</b>
        </div>
        <p>{{ current.text }}</p>
        <div class="demo-controls">
          <button type="button" @click="$emit('prev')">上一步</button>
          <button type="button" @click="$emit('next')">下一步</button>
          <button type="button" class="stop" @click="$emit('stop')">结束演示 (Esc)</button>
        </div>
      </div>
    </div>
  </transition>
</template>
