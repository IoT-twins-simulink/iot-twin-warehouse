/* ============================================================
 * rules.ts — 浏览器/桌面双端一致的 12 条联动规则引擎 + 内存历史库
 *
 * 纯 TypeScript 实现（不依赖 DOM / Tauri），便于 Vitest 单测：
 *   1) RuleEngine: 阈值越限持续 holdMs（默认 3s）+ 冷却 dedup（默认 30s）
 *      + 显式 alarm / status 帧立即触发；支持规则启用/阈值热更新。
 *   2) BrowserHistoryStore: 内存环形历史库（上限 2000 行），与 Rust SQLite
 *      提供完全一致的 query / recent / stats / exportCsv / clear 接口。
 *   3) buildDrillPayload: 生成 4 类场景联动演练遥测载荷。
 * ============================================================ */
import { DEFAULT_LINKAGE_RULES } from './factoryMeta.js';
import { canonicalMetric, explicitLevel, type AlertLevel, type Telemetry } from './protocol';

export interface RuleConfig {
  id: string;
  name: string;
  metric: string;
  label: string;
  min: number | null;
  max: number | null;
  level: AlertLevel;
  zone: string;
  action: string;
  enabled: boolean;
  holdMs: number;
  cooldownMs: number;
  triggerCount?: number;
}

export interface TriggeredAlert {
  id: number;
  ruleId: string;
  ts: string;
  level: AlertLevel;
  device: string;
  zone: string;
  metric: string;
  value: number | null;
  message: string;
  action: string;
  acked: boolean;
}

export interface HistoryPoint {
  ts: string;
  value: number;
}

export interface HistoryRow {
  id: number;
  ts: string;
  device: string;
  zone: string;
  metric: string;
  value: number;
}

export interface HistoryStats {
  count: number;
  min: number;
  max: number;
  avg: number;
}

interface RuleRuntimeState {
  since: number;
  lastEmit: number | null;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatClock(nowMs: number): string {
  const d = new Date(nowMs);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, '0')}`;
}

function formatDateTime(nowMs: number): string {
  const d = new Date(nowMs);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${formatClock(nowMs)}`;
}

function fmtNum(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return '-';
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

function cloneDefaultRules(): RuleConfig[] {
  return DEFAULT_LINKAGE_RULES.map((r) => ({
    ...r,
    triggerCount: 0
  }));
}

export class RuleEngine {
  private rules: RuleConfig[];
  private stateMap = new Map<string, RuleRuntimeState>();
  private nextAlertId = 1;

  constructor(initialRules?: RuleConfig[]) {
    this.rules = initialRules
      ? initialRules.map((r) => ({ ...r, triggerCount: r.triggerCount || 0 }))
      : cloneDefaultRules();
  }

  getRules(): RuleConfig[] {
    return this.rules.map((r) => ({ ...r }));
  }

  setRules(next: RuleConfig[]): void {
    const counts = new Map(this.rules.map((r) => [r.id, r.triggerCount || 0]));
    this.rules = next.map((r) => ({
      ...r,
      triggerCount: r.triggerCount ?? counts.get(r.id) ?? 0
    }));
  }

  updateRule(id: string, patch: Partial<RuleConfig>): RuleConfig | null {
    const target = this.rules.find((r) => r.id === id);
    if (!target) return null;
    Object.assign(target, patch);
    if (!target.enabled) {
      for (const key of Array.from(this.stateMap.keys())) {
        if (key.includes(`|${target.id}|`)) {
          this.stateMap.delete(key);
        }
      }
    }
    return { ...target };
  }

  reset(): void {
    this.stateMap.clear();
    this.rules.forEach((r) => {
      r.triggerCount = 0;
    });
  }

  private shouldFire(key: string, breach: boolean, nowMs: number, holdMs: number, cooldownMs: number): boolean {
    if (!breach) {
      this.stateMap.delete(key);
      return false;
    }
    let entry = this.stateMap.get(key);
    if (!entry) {
      entry = { since: nowMs, lastEmit: null };
      this.stateMap.set(key, entry);
    }
    if (nowMs - entry.since < holdMs) {
      return false;
    }
    if (entry.lastEmit !== null && nowMs - entry.lastEmit < cooldownMs) {
      return false;
    }
    entry.lastEmit = nowMs;
    return true;
  }

  evaluate(t: Telemetry | null, nowMs = Date.now()): TriggeredAlert[] {
    if (!t) return [];
    const out: TriggeredAlert[] = [];
    const device = t.device || '';
    const ts = formatClock(nowMs);

    for (const rule of this.rules) {
      if (!rule.enabled) continue;
      // R11 cold_low maps to metric 'cold'
      const lookupMetric = rule.metric === 'cold_low' ? 'cold' : rule.metric;
      const val = t.metrics[lookupMetric];
      if (typeof val !== 'number' || !Number.isFinite(val)) continue;

      const highKey = `${device}|${rule.id}|${rule.metric}|high`;
      const lowKey = `${device}|${rule.id}|${rule.metric}|low`;
      const zone = t.zone || rule.zone;

      if (rule.max !== null && val > rule.max) {
        if (this.shouldFire(highKey, true, nowMs, rule.holdMs, rule.cooldownMs)) {
          rule.triggerCount = (rule.triggerCount || 0) + 1;
          out.push({
            id: this.nextAlertId++,
            ruleId: rule.id,
            ts,
            level: rule.level,
            device: device || `${rule.zone}-NODE`,
            zone,
            metric: lookupMetric,
            value: val,
            message: `${rule.label} 超过上限 ${fmtNum(rule.max)}（当前 ${fmtNum(val)}）`,
            action: rule.action,
            acked: false
          });
        }
        this.stateMap.delete(lowKey);
        continue;
      }

      if (rule.min !== null && val < rule.min) {
        if (this.shouldFire(lowKey, true, nowMs, rule.holdMs, rule.cooldownMs)) {
          rule.triggerCount = (rule.triggerCount || 0) + 1;
          out.push({
            id: this.nextAlertId++,
            ruleId: rule.id,
            ts,
            level: rule.level,
            device: device || `${rule.zone}-NODE`,
            zone,
            metric: lookupMetric,
            value: val,
            message: `${rule.label} 低于下限 ${fmtNum(rule.min)}（当前 ${fmtNum(val)}）`,
            action: rule.action,
            acked: false
          });
        }
        this.stateMap.delete(highKey);
        continue;
      }

      this.shouldFire(highKey, false, nowMs, rule.holdMs, rule.cooldownMs);
      this.shouldFire(lowKey, false, nowMs, rule.holdMs, rule.cooldownMs);
    }

    const expLevel = explicitLevel(t);
    const statusBad = ['alarm', 'error', 'fault', 'offline', 'critical'].includes(t.status);
    if (expLevel) {
      const msg = t.message
        ? t.message
        : statusBad
          ? `设备状态异常：${t.status}`
          : '设备主动上报告警';
      const explicitKey = `${device}|explicit|${msg}`;
      if (this.shouldFire(explicitKey, true, nowMs, 0, 30000)) {
        const val = typeof t.metrics.value === 'number' ? t.metrics.value : null;
        const matchedRule = this.rules.find((r) => t.zone && r.zone === t.zone && r.enabled);
        out.push({
          id: this.nextAlertId++,
          ruleId: matchedRule ? matchedRule.id : 'EXT',
          ts,
          level: expLevel,
          device: device || '未知设备',
          zone: t.zone || (matchedRule ? matchedRule.zone : ''),
          metric: 'alarm',
          value: val,
          message: msg,
          action: matchedRule ? matchedRule.action : '定位核查并确认告警状态',
          acked: false
        });
      }
    } else {
      const prefix = `${device}|explicit|`;
      for (const k of Array.from(this.stateMap.keys())) {
        if (k.startsWith(prefix)) this.stateMap.delete(k);
      }
    }

    // Drop stale states (> 10 min)
    for (const [k, st] of this.stateMap.entries()) {
      if (nowMs - st.since > 600000) {
        this.stateMap.delete(k);
      }
    }

    return out;
  }
}

interface StoredRow extends HistoryRow {
  tsMs: number;
}

const MAX_HISTORY_ROWS = 2000;

export class BrowserHistoryStore {
  private rows: StoredRow[] = [];
  private nextId = 1;

  record(t: Telemetry | null, nowMs = Date.now()): number {
    if (!t) return 0;
    const ts = formatDateTime(nowMs);
    let inserted = 0;
    const entries = Object.entries(t.metrics).slice(0, 32);
    for (const [rawKey, value] of entries) {
      if (typeof value !== 'number' || !Number.isFinite(value)) continue;
      const metric = canonicalMetric(rawKey) || rawKey;
      this.rows.push({
        id: this.nextId++,
        ts,
        tsMs: nowMs,
        device: t.device || '',
        zone: t.zone || '',
        metric,
        value
      });
      inserted++;
    }
    if (this.rows.length > MAX_HISTORY_ROWS) {
      this.rows = this.rows.slice(this.rows.length - MAX_HISTORY_ROWS);
    }
    return inserted;
  }

  query(metric: string, minutes = 60, limit = 80, nowMs = Date.now()): HistoryPoint[] {
    const canon = canonicalMetric(metric) || metric;
    const cutoff = nowMs - Math.max(1, minutes) * 60 * 1000;
    const filtered = this.rows.filter((r) => r.metric === canon && r.tsMs >= cutoff);
    const sliced = filtered.slice(-Math.max(1, limit));
    return sliced.map((r) => ({ ts: r.ts, value: r.value }));
  }

  recent(limit = 50): HistoryRow[] {
    return this.rows
      .slice(-Math.max(1, limit))
      .reverse()
      .map(({ id, ts, device, zone, metric, value }) => ({ id, ts, device, zone, metric, value }));
  }

  stats(metric: string, minutes = 60, nowMs = Date.now()): HistoryStats {
    const canon = canonicalMetric(metric) || metric;
    const cutoff = nowMs - Math.max(1, minutes) * 60 * 1000;
    const vals = this.rows
      .filter((r) => r.metric === canon && r.tsMs >= cutoff)
      .map((r) => r.value);
    if (!vals.length) {
      return { count: 0, min: 0, max: 0, avg: 0 };
    }
    let min = vals[0];
    let max = vals[0];
    let sum = 0;
    for (const v of vals) {
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v;
    }
    return {
      count: vals.length,
      min,
      max,
      avg: sum / vals.length
    };
  }

  exportCsv(minutes = 120, nowMs = Date.now()): { csv: string; count: number } {
    const cutoff = nowMs - Math.max(1, minutes) * 60 * 1000;
    const matched = this.rows.filter((r) => r.tsMs >= cutoff);
    const lines = ['\ufeff时间,设备,区域,指标,数值'];
    for (const r of matched) {
      lines.push(`${r.ts},${r.device},${r.zone},${r.metric},${r.value}`);
    }
    return { csv: lines.join('\r\n') + '\r\n', count: matched.length };
  }

  clear(): void {
    this.rows = [];
  }
}

export type DrillKind = 'cold' | 'fire' | 'access' | 'line';

export function buildDrillPayload(kind: DrillKind): string {
  const ts = new Date().toISOString();
  switch (kind) {
    case 'cold':
      return JSON.stringify({
        device: 'COLD-B01',
        zone: 'B',
        cold: 11.4,
        humidity: 76,
        alarm: true,
        level: 'P0',
        message: '冷链库温度 11.4℃ 严重超限，已自动关闭冷库平移门并加密制冷',
        ts
      });
    case 'fire':
      return JSON.stringify({
        device: 'SMOKE-F01',
        zone: 'F',
        smoke: 3.6,
        temp: 44.2,
        alarm: true,
        level: 'P0',
        message: 'F区烟雾浓度超限，触发声光报警、消防喷淋与应急疏散开门',
        ts
      });
    case 'access':
      return JSON.stringify({
        device: 'RFID-D01',
        zone: 'D',
        access_fail: 4,
        alarm: true,
        level: 'P1',
        message: 'D区门禁连续 3 次异常刷卡，触发 R07 电磁锁锁定与声光警戒',
        ts
      });
    case 'line':
      return JSON.stringify({
        device: 'VIB-P01',
        zone: 'P',
        temp: 33.8,
        status: 'fault',
        alarm: true,
        level: 'P0',
        message: 'P1 产线伺服振动超限故障，触发 R05 产线急停联锁',
        ts
      });
  }
}
