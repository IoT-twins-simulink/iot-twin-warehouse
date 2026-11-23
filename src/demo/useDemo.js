/* 一键演示：自动巡场 + 字幕讲解
 * 每一步切换到一个机位，底部显示讲解字幕；Esc 或点「结束」退出。 */
import { computed, onBeforeUnmount, ref } from 'vue';

export const DEMO_STEPS = [
  { view: 'cut', title: '入口 · RFID 门禁', text: '员工刷卡 → 平台鉴权 → 自动门与闸机联动放行；异常卡连续 3 次触发 R07 锁定与声光告警。', ms: 9000 },
  { view: 'aerial', title: 'P 区 · 智能制造产线', text: '两条自动化产线：输送带流转、工位机台三色灯、机械臂协同；转速 / 扭矩 / 震动传感器实时采集设备健康。', ms: 9000 },
  { view: 'sort', title: 'C 区 · 出入库分拣', text: '输送线穿过 RFID 超高频龙门，整托货物行进中完成一物一码复核；AGV 沿物流通道自动配送。', ms: 9000 },
  { view: 'dock', title: 'A 区 · 立体仓储', text: '7 排 4 层货架，端头布设温湿度 / CO2 / PM2.5 / 光照 / 震动节点，超限自动联动排风、加湿与空调。', ms: 9000 },
  { view: 'racks', title: 'B 区 · 冷链 2~8℃', text: '封闭冷库内墙贴装传感器与执行器，空调 / 加热 / 加湿 / 水帘闭环调节，LoRa 远端冗余监测。', ms: 9000 },
  { view: 'access', title: 'D 区 · 门禁与办公', text: '三通道摆臂闸机、人脸识别与考勤屏构成人员闭环；玻璃隔断办公区内调度工位实时核验。', ms: 9000 },
  { view: 'mroom', title: 'M 机房 · 数据大屏', text: '扩建机房数据大屏实时刷新：设备类型分布、分区状态总览、已装设备明细与链路状态。', ms: 10000 },
  { view: 'plan', title: '空中俯瞰 · 数字工厂', text: '生产 / 仓储 / 冷链 / 办公 / 物流全域一张图；按 O 键打开全流程自动化检测大屏，掌握产量、质量、能耗与告警。', ms: 10000 }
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
