/* 遥测协议解析（纯函数，便于单测）
 *
 * 仿真平台把虚拟设备映射为本地串口 / TCP，帧格式约定为 JSON（按行或静默切帧）。
 * 这里把不同设备厂商的字段别名归一化成统一指标：
 *   temp / cold / humidity / pm25 / co2 / level
 */

export type AlertLevel = 'P0' | 'P1' | 'P2';

export interface Telemetry {
  device: string;
  zone: string;
  metrics: Record<string, number>;
  alarm: boolean;
  status: string;
  level: AlertLevel | null;
  message: string;
  raw: Record<string, unknown>;
}

export const METRIC_ALIASES: Record<string, string[]> = {
  temp: ['temp', 'temperature', 'temp_a', 't'],
  cold: ['cold', 'temp_b', 'cold_temp'],
  humidity: ['humidity', 'hum', 'rh'],
  pm25: ['pm25', 'pm2_5', 'pm'],
  co2: ['co2', 'CO2'],
  level: ['level', 'liquid'],
  smoke: ['smoke', 'smk'],
  flame: ['flame', 'fire'],
  gas: ['gas', 'lpg', 'ch4'],
  access_fail: ['access_fail', 'rfid_fail'],
  emergency: ['emergency', 'evacuate']
};

/** 把原始字段名归一化为标准指标名；未收录的字段返回 null */
export function canonicalMetric(key: string): string | null {
  for (const canonical of Object.keys(METRIC_ALIASES)) {
    if (METRIC_ALIASES[canonical].includes(key)) return canonical;
  }
  return null;
}

function strOf(raw: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
}

function isAlarm(raw: Record<string, unknown>): boolean {
  const value = raw.alarm;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const s = value.trim().toLowerCase();
    return !!s && !['0', 'false', 'none', 'normal', 'ok'].includes(s);
  }
  return false;
}

function levelOf(raw: Record<string, unknown>): AlertLevel | null {
  const level = raw.level;
  if (level === 'P0' || level === 'P1' || level === 'P2') return level;
  return null;
}

/** 解析一帧 JSON 遥测；非 JSON / 非对象返回 null */
export function parseTelemetry(text: string): Telemetry | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const metrics: Record<string, number> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      metrics[canonicalMetric(key) || key] = value;
    }
  }

  const status = strOf(obj, ['status', 'state']).toLowerCase();
  return {
    device: strOf(obj, ['device', 'dev', 'deviceId', 'id']),
    zone: strOf(obj, ['zone', 'area', 'zoneId']),
    metrics,
    alarm: isAlarm(obj),
    status,
    level: levelOf(obj),
    message: strOf(obj, ['message', 'msg']),
    raw: obj
  };
}

/** 取某个标准指标的值 */
export function metricValue(t: Telemetry | null, metric: string): number | null {
  if (!t) return null;
  const value = t.metrics[metric];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** 显式告警等级：设备上报 > status 异常 > null */
export function explicitLevel(t: Telemetry | null): AlertLevel | null {
  if (!t) return null;
  if (t.level) return t.level;
  if (t.alarm || ['alarm', 'error', 'fault', 'offline', 'critical'].includes(t.status)) return 'P1';
  return null;
}

/** 右侧环境读数映射：指标 → DOM id + 单位 */
export const ENV_FIELDS: Array<{ metric: string; id: string; unit: string }> = [
  { metric: 'temp', id: 'envA', unit: ' ℃' },
  { metric: 'cold', id: 'envB', unit: ' ℃' },
  { metric: 'humidity', id: 'envH', unit: ' %' },
  { metric: 'pm25', id: 'envP', unit: ' μg/m³' }
];
