/* 一键演示：自动巡场 + 字幕讲解
 * 每一步切换到一个机位，底部显示讲解字幕；Esc 或点「结束」退出。 */
import { computed, onBeforeUnmount, ref } from 'vue';

export const DEMO_STEPS = [
  { view: 'cut', title: '入口 · RFID 门禁', text: '员工刷卡 → 平台鉴权 → 自动门与闸机联动放行；异常卡连续 3 次触发 R07 锁定与声光告警。', ms: 9000 },
  { view: 'aerial', title: 'A 区 · 存储环境感知', text: '7 排 4 层货架，端头布设温湿度 / CO2 / PM2.5 / 光照 / 震动节点，超限自动联动排风、加湿与空调。', ms: 9000 },
  { view: 'dock', title: 'B 区 · 冷链 2~8℃', text: '封闭冷库内墙贴装传感器与执行器，空调 / 加热 / 加湿 / 水帘闭环调节，LoRa 远端冗余监测。', ms: 9000 },
  { view: 'racks', title: 'F 区 · 安防与消防', text: '烟感、火焰、红外对射与声光报警联动；告警帧实时推到桌面通知和 3D 场景光环。', ms: 9000 },
  { view: 'access', title: 'E 区 · 机柜与人工核验', text: '机柜列、办公工位与人工核验台；设备部署方案可导出 JSON，与设计图逐台对账。', ms: 9000 },
  { view: 'mroom', title: 'M 机房 · 数据大屏', text: '扩建机房数据大屏实时刷新：设备类型分布、五区状态总览、已装设备明细与链路状态。', ms: 10000 },
  { view: 'plan', title: '空中俯瞰 · 五网融合', text: 'ZigBee / LoRa / NB-IoT / WiFi / 有线五网融合；仿真平台通过本地串口 / TCP 把虚拟设备接入本系统。', ms: 10000 }
];

export function useDemo(iot) {
  const active = ref(false);
  const index = ref(-1);
  let timer = null;

  const current = computed(() => (index.value >= 0 ? DEMO_STEPS[index.value] : null));
  const progress = computed(() => (index.value < 0 ? 0 : (index.value + 1) / DEMO_STEPS.length));

  function onKey(e) {
    if (!active.value) return;
    if (e.key === 'Escape') { stop(); return; }
    if (e.key === 'ArrowRight') { next(); return; }
    if (e.key === 'ArrowLeft') { prev(); }
  }

  function clearTimer() {
    if (timer) { clearTimeout(timer); timer = null; }
  }

  function runStep() {
    clearTimer();
    if (!active.value) return;
    if (index.value >= DEMO_STEPS.length) { stop(); return; }
    const step = DEMO_STEPS[index.value];
    try {
      const wh = window.WH;
      const view = wh && wh.VIEWS ? wh.VIEWS.find((v) => v.id === step.view) : null;
      if (view && wh.selectView) wh.selectView(view);
    } catch (e) { /* 场景尚未就绪 */ }
    timer = setTimeout(() => {
      if (!active.value) return;
      index.value += 1;
      runStep();
    }, step.ms);
  }

  function start() {
    if (active.value) return;
    active.value = true;
    index.value = 0;
    iot.actions.setDataMode('demo');
    document.addEventListener('keydown', onKey);
    runStep();
  }

  function stop() {
    active.value = false;
    index.value = -1;
    clearTimer();
    document.removeEventListener('keydown', onKey);
  }

  function next() {
    if (!active.value) return;
    index.value = Math.min(index.value + 1, DEMO_STEPS.length);
    runStep();
  }

  function prev() {
    if (!active.value) return;
    index.value = Math.max(index.value - 1, 0);
    runStep();
  }

  onBeforeUnmount(() => {
    clearTimer();
    document.removeEventListener('keydown', onKey);
  });

  return { active, index, current, progress, total: DEMO_STEPS.length, start, stop, next, prev };
}

export default useDemo;
