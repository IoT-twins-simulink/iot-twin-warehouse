/* ============================================================
 * factoryMeta.js — V6.0 数字工厂统一空间与联动规则元数据（单一数据源）
 *
 * 供 3D 引擎（iotlink / interior / main / installer）与 Vue 业务层
 * （useIot / useInspection / RulesDrawer / rules.ts）共同引用，
 * 确保九大分区坐标、视点映射、告警阈值与 12 条联动规则 100% 一致。
 * ============================================================ */

/**
 * @typedef {Object} ZoneMeta
 * @property {string} id
 * @property {string} name
 * @property {string} full
 * @property {string} view
 * @property {[number, number, number]} center
 * @property {[number, number, number, number]} bounds - [x0, z0, x1, z1]
 * @property {number} baseTemp
 * @property {number} baseHum
 */

/** @type {ZoneMeta[]} */
export const ZONES_META = [
  {
    id: 'P',
    name: '生产',
    full: 'P · 智能制造区',
    view: 'aerial',
    center: [-47, 1.2, -27],
    bounds: [-76, -44, -18, -10],
    baseTemp: 26.2,
    baseHum: 46
  },
  {
    id: 'Q',
    name: '质检',
    full: 'Q · 质检包装区',
    view: 'qc',
    center: [-47, 1.2, 12],
    bounds: [-76, -4, -18, 28],
    baseTemp: 23.0,
    baseHum: 50
  },
  {
    id: 'A',
    name: '仓储',
    full: 'A · 立体仓储区',
    view: 'dock',
    center: [9, 1.2, -23],
    bounds: [-12, -44, 30, -2],
    baseTemp: 22.3,
    baseHum: 54
  },
  {
    id: 'B',
    name: '冷链',
    full: 'B · 冷链仓储区',
    view: 'racks',
    center: [54, 1.2, -30],
    bounds: [36, -44, 72, -16],
    baseTemp: 4.2,
    baseHum: 64
  },
  {
    id: 'F',
    name: '安防',
    full: 'F · 安防消防区',
    view: 'security',
    center: [54, 1.2, -2],
    bounds: [36, -10, 72, 6],
    baseTemp: 23.2,
    baseHum: 51
  },
  {
    id: 'E',
    name: '办公',
    full: 'E · 综合办公区',
    view: 'access',
    center: [54, 1.2, 25],
    bounds: [36, 10, 72, 38],
    baseTemp: 24.4,
    baseHum: 48
  },
  {
    id: 'C',
    name: '分拣',
    full: 'C · 出入库分拣区',
    view: 'sort',
    center: [-24, 1.2, 38],
    bounds: [-76, 32, 28, 44],
    baseTemp: 24.0,
    baseHum: 49
  },
  {
    id: 'D',
    name: '门禁',
    full: 'D · 人员门禁区',
    view: 'access',
    center: [67, 1.2, 42],
    bounds: [34, 38, 72, 47.5],
    baseTemp: 23.6,
    baseHum: 48
  },
  {
    id: 'M',
    name: '机房',
    full: 'M · 扩建数据机房',
    view: 'mroom',
    center: [90, 2.2, 6],
    bounds: [80, -4, 100, 16],
    baseTemp: 21.5,
    baseHum: 43
  }
];

/** @type {Record<string, ZoneMeta>} */
export const ZONES_BY_ID = Object.fromEntries(ZONES_META.map((z) => [z.id, z]));

/**
 * 根据世界坐标 (x, z) 归属到最近的九大功能区
 * @param {number} x
 * @param {number} z
 * @returns {string}
 */
export function inferZone(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 'E';
  for (let i = 0; i < ZONES_META.length; i++) {
    const b = ZONES_META[i].bounds;
    if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3]) {
      return ZONES_META[i].id;
    }
  }
  let best = 'E';
  let bestDist = Infinity;
  for (let i = 0; i < ZONES_META.length; i++) {
    const c = ZONES_META[i].center;
    const dx = x - c[0];
    const dz = z - c[2];
    const d2 = dx * dx + dz * dz;
    if (d2 < bestDist) {
      bestDist = d2;
      best = ZONES_META[i].id;
    }
  }
  return best;
}

/**
 * @typedef {Object} LinkageRuleMeta
 * @property {string} id
 * @property {string} name
 * @property {string} metric
 * @property {string} label
 * @property {number | null} min
 * @property {number | null} max
 * @property {'P0' | 'P1' | 'P2'} level
 * @property {string} zone
 * @property {string} action
 * @property {boolean} enabled
 * @property {number} holdMs
 * @property {number} cooldownMs
 */

/** @type {LinkageRuleMeta[]} */
export const DEFAULT_LINKAGE_RULES = [
  {
    id: 'R01',
    name: 'A区高温排风',
    metric: 'temp',
    label: '库区温度',
    min: 0,
    max: 30,
    level: 'P1',
    zone: 'A',
    action: '启动排风扇与新风降温',
    enabled: true,
    holdMs: 3000,
    cooldownMs: 30000
  },
  {
    id: 'R02',
    name: 'B区冷链超温闭环',
    metric: 'cold',
    label: '冷链温度',
    min: 2,
    max: 8,
    level: 'P0',
    zone: 'B',
    action: '关闭冷库平移门 + 加密制冷',
    enabled: true,
    holdMs: 3000,
    cooldownMs: 30000
  },
  {
    id: 'R03',
    name: 'A区湿度越限调节',
    metric: 'humidity',
    label: '库内湿度',
    min: 20,
    max: 80,
    level: 'P2',
    zone: 'A',
    action: '联动加湿/除湿机组',
    enabled: true,
    holdMs: 3000,
    cooldownMs: 30000
  },
  {
    id: 'R04',
    name: 'F区烟雾火警联动',
    metric: 'smoke',
    label: '烟雾浓度',
    min: null,
    max: 1,
    level: 'P0',
    zone: 'F',
    action: '声光爆闪 + 喷淋启动 + 门禁应急全开',
    enabled: true,
    holdMs: 0,
    cooldownMs: 30000
  },
  {
    id: 'R05',
    name: '火焰探测应急',
    metric: 'flame',
    label: '火焰信号',
    min: null,
    max: 1,
    level: 'P0',
    zone: 'F',
    action: '紧急消防喷淋 + 产线急停',
    enabled: true,
    holdMs: 0,
    cooldownMs: 30000
  },
  {
    id: 'R06',
    name: '燃气/LPG 泄漏排烟',
    metric: 'gas',
    label: '可燃气体',
    min: null,
    max: 50,
    level: 'P0',
    zone: 'F',
    action: '排烟天窗与强排风机全速启动',
    enabled: true,
    holdMs: 0,
    cooldownMs: 30000
  },
  {
    id: 'R07',
    name: 'D区非法刷卡锁定',
    metric: 'access_fail',
    label: '异常刷卡',
    min: null,
    max: 3,
    level: 'P1',
    zone: 'D',
    action: '电磁锁锁定 + 蜂鸣声光告警',
    enabled: true,
    holdMs: 0,
    cooldownMs: 30000
  },
  {
    id: 'R08',
    name: '紧急疏散门禁全开',
    metric: 'emergency',
    label: '疏散指令',
    min: null,
    max: 1,
    level: 'P0',
    zone: 'D',
    action: '全区自动门与摆臂闸机强制常开',
    enabled: true,
    holdMs: 0,
    cooldownMs: 30000
  },
  {
    id: 'R09',
    name: 'PM2.5 超标净化',
    metric: 'pm25',
    label: 'PM2.5',
    min: null,
    max: 75,
    level: 'P1',
    zone: 'A',
    action: '空气净化与新风系统提速',
    enabled: true,
    holdMs: 3000,
    cooldownMs: 30000
  },
  {
    id: 'R10',
    name: 'CO2 浓度超标换气',
    metric: 'co2',
    label: 'CO2 浓度',
    min: null,
    max: 1000,
    level: 'P1',
    zone: 'A',
    action: '联动顶棚排风换气',
    enabled: true,
    holdMs: 3000,
    cooldownMs: 30000
  },
  {
    id: 'R11',
    name: '冷链低温防冻保护',
    metric: 'cold_low',
    label: '冷链防冻',
    min: 2,
    max: null,
    level: 'P1',
    zone: 'B',
    action: '启动冷库辅助加热防冻',
    enabled: true,
    holdMs: 3000,
    cooldownMs: 30000
  },
  {
    id: 'R12',
    name: '液位异常联动',
    metric: 'level',
    label: '液位',
    min: 10,
    max: 90,
    level: 'P2',
    zone: 'P',
    action: '水泵启停与液位保护联动',
    enabled: true,
    holdMs: 3000,
    cooldownMs: 30000
  }
];
