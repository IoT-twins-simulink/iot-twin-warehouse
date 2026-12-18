<script setup>
/* 数据接入控制台：WS / TCP / 串口 + 数据源模式 + 告警/历史入口 */
import { computed, nextTick, ref, watch } from 'vue';

const props = defineProps({
  visible: Boolean,
  iot: { type: Object, required: true }
});
defineEmits(['close']);

const minimized = ref(false);
const wsUrl = ref(props.iot.status.ws_url || 'ws://127.0.0.1:9001');
const tcpAddr = ref(props.iot.status.tcp_addr || '127.0.0.1:8000');
const sendTarget = ref('WS');
const sendText = ref('');
const serialSendText = ref('');
const port = ref('');
const baud = ref('115200');
const logEl = ref(null);
let autoScroll = true;

const wsOn = computed(() => props.iot.status.ws_connected);
const tcpOn = computed(() => props.iot.status.tcp_connected);
const serOn = computed(() => props.iot.status.serial_connected);
const alertCount = computed(() => (props.iot.alerts ? props.iot.alerts.length : 0));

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

function onTcpBtn() {
  if (tcpOn.value) props.iot.actions.tcpDisconnect();
  else props.iot.actions.tcpConnect(tcpAddr.value);
}

function onPortBtn() {
  if (serOn.value) props.iot.actions.serialClose();
  else props.iot.actions.serialOpen(port.value, baud.value);
}

function send() {
  if (!sendText.value) return;
  if (sendTarget.value === 'TCP') props.iot.actions.tcpSend(sendText.value);
  else props.iot.actions.wsSend(sendText.value);
  sendText.value = '';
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

const MODES = [
  { id: 'demo', label: '演示' },
  { id: 'live', label: '实时' },
  { id: 'mixed', label: '混合' }
];
</script>

<template>
  <div id="iotRoot" class="iot-root" :class="{ hidden: !visible, min: minimized }">
    <section class="iot-panel" aria-label="数据接入控制台">
      <header class="iot-head">
        <div class="iot-title"><b>09</b> 数据接入 <span>WS / TCP / SERIAL</span></div>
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

        <div class="iot-row">
          <label>TCP 地址</label>
          <input type="text" spellcheck="false" placeholder="127.0.0.1:8000" v-model="tcpAddr" @keydown.enter="onTcpBtn" />
          <button type="button" class="iot-btn" :class="{ on: tcpOn }" @click="onTcpBtn">{{ tcpOn ? '断开' : '连接' }}</button>
        </div>

        <div class="iot-row iot-row-sub">
          <label>发送</label>
          <select v-model="sendTarget" class="iot-target">
            <option value="WS">WS</option>
            <option value="TCP">TCP</option>
          </select>
          <input type="text" spellcheck="false" placeholder='例如 {"cmd":"status"}' v-model="sendText" @keydown.enter="send" />
          <button type="button" class="iot-btn" @click="send">发送</button>
        </div>

        <div class="iot-row">
          <label>串口</label>
          <select v-model="port">
            <option v-if="iot.ports.length === 0" value="">{{ iot.isTauri ? '未检测到串口' : '无已授权串口 · 点击 + 添加' }}</option>
            <option v-for="p in iot.ports" :key="p.port_name" :value="p.port_name">{{ portLabel(p) }}</option>
          </select>
          <select v-model="baud" class="iot-baud">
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

        <div class="iot-mode-row">
          <span class="iot-mode-label">数据源</span>
          <div class="mode-seg">
            <button
              v-for="m in MODES" :key="m.id" type="button"
              :class="{ on: iot.dataMode === m.id }"
              @click="iot.actions.setDataMode(m.id)"
            >{{ m.label }}</button>
          </div>
          <span class="iot-alert-count" :class="{ hot: alertCount > 0 }">告警 {{ alertCount }}</span>
        </div>

        <div class="iot-status">
          <span>WS <i class="iot-dot" :class="{ ok: wsOn }"></i><b>{{ wsOn ? '已连接' : '断开' }}</b></span>
          <span>TCP <i class="iot-dot" :class="{ ok: tcpOn }"></i><b>{{ tcpOn ? '已连接' : '断开' }}</b></span>
          <span>串口 <i class="iot-dot" :class="{ ok: serOn }"></i><b>{{ serOn ? '已打开' : '断开' }}</b></span>
          <span>接收 <b>{{ iot.rxCount }}</b> 条</span>
          <span class="iot-path">{{ iot.status.log_path }}</span>
        </div>

        <div class="iot-log" ref="logEl" @scroll="onLogScroll">
          <div v-if="iot.logs.length === 0" class="iot-empty">等待数据… 连接 WebSocket / TCP / 串口后，接收到的每一帧都会打印在这里与控制台。</div>
          <div v-for="l in iot.logs" :key="l.key" class="iot-line">
            <span class="iot-t">{{ l.ts }}</span>
            <span class="iot-s" :class="l.src === 'SERIAL' ? 'serial' : l.src === 'ALERT' ? 'alert' : l.src === 'SYS' ? 'sys' : l.src === 'DEMO' ? 'demo' : ''">{{ l.src }}</span>
            <span class="iot-d" :class="l.dir === 'ERR' || l.dir === 'WARN' ? 'err' : l.dir === 'TX' ? 'tx' : ''">{{ l.dir }}</span>
            <span class="iot-x">{{ l.text }}</span>
          </div>
        </div>

        <div class="iot-foot">
          <button type="button" class="iot-btn" :class="{ on: iot.paused }" @click="iot.actions.togglePause">{{ iot.paused ? '继续' : '暂停' }}</button>
          <button type="button" class="iot-btn" @click="iot.actions.clearLogs">清空</button>
          <button type="button" class="iot-btn" @click="iot.actions.exportLog">导出日志</button>
          <button type="button" class="iot-btn" @click="iot.actions.exportHistory">历史 CSV</button>
          <button type="button" class="iot-btn" @click="iot.actions.injectDemo">注入示例</button>
          <button type="button" class="iot-btn" @click="iot.actions.injectAlarmTest">告警测试</button>
          <button v-if="iot.isTauri" type="button" class="iot-btn" @click="iot.actions.openLogDir">定位日志</button>
          <button
            v-if="iot.isTauri"
            type="button"
            class="iot-btn"
            :class="{ on: iot.autostart }"
            @click="iot.actions.toggleAutostart"
          >
            {{ iot.autostart ? '自启:开' : '自启:关' }}
          </button>
          <span class="iot-tip">{{ iot.isTauri ? '终端 + iot_data.log + history.db · I' : '内存历史 + 12条规则 · I' }}</span>
        </div>
      </div>
    </section>
  </div>
</template>
