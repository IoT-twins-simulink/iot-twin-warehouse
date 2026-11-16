<script setup>
/* 数据接入控制台：沿用 bridge.css 的视觉体系，交互全部走 useIot 组合式函数 */
import { computed, nextTick, ref, watch } from 'vue';

const props = defineProps({
  visible: Boolean,
  iot: { type: Object, required: true }
});
defineEmits(['close']);

const minimized = ref(false);
const wsUrl = ref(props.iot.status.ws_url || 'ws://127.0.0.1:9001');
const wsSendText = ref('');
const serialSendText = ref('');
const port = ref('');
const baud = ref('115200');
const logEl = ref(null);
let autoScroll = true;

const wsOn = computed(() => props.iot.status.ws_connected);
const serOn = computed(() => props.iot.status.serial_connected);

watch(() => props.iot.logs.length, async () => {
  await nextTick();
  if (logEl.value && autoScroll) logEl.value.scrollTop = logEl.value.scrollHeight;
});

function onLogScroll() {
  const el = logEl.value;
  if (!el) return;
  autoScroll = el.scrollHeight - el.scrollTop - el.clientHeight < 26;
}

function onWsBtn() {
  if (wsOn.value) props.iot.actions.wsDisconnect();
  else props.iot.actions.wsConnect(wsUrl.value);
}

function onPortBtn() {
  if (serOn.value) props.iot.actions.serialClose();
  else props.iot.actions.serialOpen(port.value, baud.value);
}

function sendWs() {
  if (!wsSendText.value) return;
  props.iot.actions.wsSend(wsSendText.value);
  wsSendText.value = '';
}

function sendSerial() {
  if (!serialSendText.value) return;
  props.iot.actions.serialWrite(serialSendText.value);
  serialSendText.value = '';
}

function portLabel(p) {
  if (!props.iot.isTauri) return p.port_name + (p.manufacturer ? ' · ' + p.manufacturer : '');
  return p.port_name + ((p.manufacturer ? ' · ' + p.manufacturer : '') || ' · ' + (p.port_type || '系统串口'));
}
</script>

<template>
  <div id="iotRoot" class="iot-root" :class="{ hidden: !visible, min: minimized }">
    <section class="iot-panel" aria-label="数据接入控制台">
      <header class="iot-head">
        <div class="iot-title"><b>09</b> 数据接入 <span>WEBSOCKET / SERIAL</span></div>
        <span class="iot-mode" :class="{ browser: !iot.isTauri }">{{ iot.mode }}</span>
        <div class="iot-head-actions">
          <button type="button" title="最小化 / 展开" @click="minimized = !minimized">—</button>
          <button type="button" title="关闭（顶栏「数据 I」或按 I 重新打开）" @click="$emit('close')">×</button>
        </div>
      </header>

      <div class="iot-body">
        <div class="iot-row">
          <label>WS 地址</label>
          <input type="text" spellcheck="false" v-model="wsUrl" @keydown.enter="onWsBtn" />
          <button type="button" class="iot-btn" :class="{ on: wsOn }" @click="onWsBtn">{{ wsOn ? '断开' : '连接' }}</button>
        </div>

        <div class="iot-row iot-row-sub">
          <label>WS 发送</label>
          <input type="text" spellcheck="false" placeholder='例如 {"cmd":"status"}' v-model="wsSendText" @keydown.enter="sendWs" />
          <button type="button" class="iot-btn" @click="sendWs">发送</button>
        </div>

        <div class="iot-row">
          <label>串口</label>
          <select v-model="port">
            <option v-if="iot.ports.length === 0" value="">{{ iot.isTauri ? '未检测到串口' : '无已授权串口 · 点击 + 添加' }}</option>
            <option v-for="p in iot.ports" :key="p.port_name" :value="p.port_name">{{ portLabel(p) }}</option>
          </select>
          <select v-model="baud">
            <option>9600</option><option>19200</option><option>38400</option>
            <option>57600</option><option>115200</option><option>230400</option>
          </select>
          <button type="button" class="iot-btn icon" title="刷新串口列表" @click="iot.actions.refreshPorts()">↻</button>
          <button v-if="!iot.isTauri" type="button" class="iot-btn icon" title="添加浏览器串口设备" @click="iot.actions.serialAdd()">+</button>
          <button type="button" class="iot-btn" :class="{ on: serOn }" @click="onPortBtn">{{ serOn ? '关闭' : '打开' }}</button>
        </div>

        <div class="iot-row iot-row-sub">
          <label>串口写入</label>
          <input type="text" spellcheck="false" placeholder="写入串口的字符串，例如 AT" v-model="serialSendText" @keydown.enter="sendSerial" />
          <button type="button" class="iot-btn" @click="sendSerial">写入</button>
        </div>

        <div class="iot-status">
          <span>WS <i class="iot-dot" :class="{ ok: wsOn }"></i><b>{{ wsOn ? '已连接' : '断开' }}</b></span>
          <span>串口 <i class="iot-dot" :class="{ ok: serOn }"></i><b>{{ serOn ? '已打开' : '断开' }}</b></span>
          <span>接收 <b>{{ iot.rxCount }}</b> 条</span>
          <span class="iot-path">{{ iot.status.log_path }}</span>
        </div>

        <div class="iot-log" ref="logEl" @scroll="onLogScroll">
          <div v-if="iot.logs.length === 0" class="iot-empty">等待数据… 连接 WebSocket 或打开串口后，接收到的每一帧都会打印在这里与控制台。</div>
          <div v-for="l in iot.logs" :key="l.key" class="iot-line">
            <span class="iot-t">{{ l.ts }}</span>
            <span class="iot-s" :class="l.src === 'SERIAL' ? 'serial' : l.src === 'SYS' ? 'sys' : l.src === 'DEMO' ? 'demo' : ''">{{ l.src }}</span>
            <span class="iot-d" :class="l.dir === 'ERR' ? 'err' : l.dir === 'TX' ? 'tx' : ''">{{ l.dir }}</span>
            <span class="iot-x">{{ l.text }}</span>
          </div>
        </div>

        <div class="iot-foot">
          <button type="button" class="iot-btn" :class="{ on: iot.paused }" @click="iot.actions.togglePause">{{ iot.paused ? '继续' : '暂停' }}</button>
          <button type="button" class="iot-btn" @click="iot.actions.clearLogs">清空</button>
          <button type="button" class="iot-btn" @click="iot.actions.exportLog">导出 .log</button>
          <button type="button" class="iot-btn" @click="iot.actions.injectDemo">注入示例</button>
          <span class="iot-tip">{{ iot.isTauri ? 'Rust 终端 + iot_data.log 同步打印 · 快捷键 I' : '浏览器模式打印到 DevTools Console · 快捷键 I' }}</span>
        </div>
      </div>
    </section>
  </div>
</template>
