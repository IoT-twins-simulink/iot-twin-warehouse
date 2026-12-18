import { describe, expect, it } from 'vitest';
import { DEFAULT_LINKAGE_RULES, inferZone, ZONES_BY_ID, ZONES_META } from './factoryMeta.js';
import { parseTelemetry } from './protocol';
import { BrowserHistoryStore, buildDrillPayload, RuleEngine } from './rules';

describe('factoryMeta', () => {
  it('包含全部 9 个功能区及唯一 ID 索引', () => {
    expect(ZONES_META).toHaveLength(9);
    const ids = ZONES_META.map((z) => z.id);
    expect(ids).toEqual(['P', 'Q', 'A', 'B', 'F', 'E', 'C', 'D', 'M']);
    ids.forEach((id) => {
      expect(ZONES_BY_ID[id]).toBeDefined();
      expect(ZONES_BY_ID[id].center).toHaveLength(3);
    });
  });

  it('inferZone 能准确命中 9 个分区内部边界', () => {
    ZONES_META.forEach((z) => {
      expect(inferZone(z.center[0], z.center[2])).toBe(z.id);
    });
  });

  it('inferZone 对区域外坐标返回最近区域，非法坐标回退到 E', () => {
    expect(inferZone(130, 8)).toBe('M');
    expect(inferZone(-90, -30)).toBe('P');
    expect(inferZone(Number.NaN, 10)).toBe('E');
  });

  it('默认提供 R01–R12 共 12 条启用规则', () => {
    expect(DEFAULT_LINKAGE_RULES).toHaveLength(12);
    expect(DEFAULT_LINKAGE_RULES.map((r) => r.id)).toEqual([
      'R01', 'R02', 'R03', 'R04', 'R05', 'R06',
      'R07', 'R08', 'R09', 'R10', 'R11', 'R12'
    ]);
    expect(DEFAULT_LINKAGE_RULES.every((r) => r.enabled)).toBe(true);
  });
});

describe('RuleEngine', () => {
  it('3s 持续越限去抖与 30s 冷却去重（R01 高温排风）', () => {
    const engine = new RuleEngine();
    const frame = parseTelemetry('{"device":"TEMP-A01","zone":"A","temp":33.2}');

    expect(engine.evaluate(frame, 1000)).toEqual([]);
    expect(engine.evaluate(frame, 3500)).toEqual([]);

    const fired = engine.evaluate(frame, 4200);
    expect(fired).toHaveLength(1);
    expect(fired[0].ruleId).toBe('R01');
    expect(fired[0].level).toBe('P1');

    // 冷却期内不重复触发
    expect(engine.evaluate(frame, 15000)).toEqual([]);

    // 恢复正常后再超限，经过保持时间可再次触发
    const okFrame = parseTelemetry('{"device":"TEMP-A01","zone":"A","temp":24.0}');
    expect(engine.evaluate(okFrame, 36000)).toEqual([]);
    expect(engine.evaluate(frame, 37000)).toEqual([]);
    const refired = engine.evaluate(frame, 40500);
    expect(refired).toHaveLength(1);
  });

  it('即时联动规则（R04 烟雾 / R07 非法刷卡 / R06 燃气）无需 3s 等待即刻触发', () => {
    const engine = new RuleEngine();
    const smokeFrame = parseTelemetry('{"device":"SMOKE-F01","zone":"F","smoke":2.4}');
    const rfidFrame = parseTelemetry('{"device":"RFID-D01","zone":"D","access_fail":4}');
    const gasFrame = parseTelemetry('{"device":"GAS-F02","zone":"F","lpg":65}');

    const a1 = engine.evaluate(smokeFrame, 100);
    const a2 = engine.evaluate(rfidFrame, 100);
    const a3 = engine.evaluate(gasFrame, 100);

    expect(a1.some((a) => a.ruleId === 'R04' && a.level === 'P0')).toBe(true);
    expect(a2.some((a) => a.ruleId === 'R07' && a.level === 'P1')).toBe(true);
    expect(a3.some((a) => a.ruleId === 'R06' && a.level === 'P0')).toBe(true);
  });

  it('R11 cold_low 自动映射 cold 低温防冻保护', () => {
    const engine = new RuleEngine();
    const freezeFrame = parseTelemetry('{"device":"COLD-B02","zone":"B","cold":0.6}');
    expect(engine.evaluate(freezeFrame, 1000)).toEqual([]);
    const fired = engine.evaluate(freezeFrame, 4200);
    const ruleIds = fired.map((a) => a.ruleId);
    expect(ruleIds).toContain('R02');
    expect(ruleIds).toContain('R11');
  });

  it('支持 updateRule 热更新阈值与停用屏蔽，并支持 reset 清零统计', () => {
    const engine = new RuleEngine();
    engine.updateRule('R01', { max: 28, enabled: false });
    const frame = parseTelemetry('{"device":"TEMP-A02","zone":"A","temp":29.5}');
    expect(engine.evaluate(frame, 1000)).toEqual([]);
    expect(engine.evaluate(frame, 6000)).toEqual([]);

    engine.updateRule('R01', { enabled: true });
    expect(engine.evaluate(frame, 7000)).toEqual([]);
    const fired = engine.evaluate(frame, 10200);
    expect(fired).toHaveLength(1);
    expect(engine.getRules().find((r) => r.id === 'R01')?.triggerCount).toBe(1);

    engine.reset();
    expect(engine.getRules().find((r) => r.id === 'R01')?.triggerCount).toBe(0);
  });

  it('显式 alarm / fault 状态帧立即上报告警并继承自定义 level', () => {
    const engine = new RuleEngine();
    const faultFrame = parseTelemetry('{"device":"PLC-P1","zone":"P","status":"fault","level":"P0"}');
    const fired = engine.evaluate(faultFrame, 500);
    expect(fired).toHaveLength(1);
    expect(fired[0].level).toBe('P0');
    expect(fired[0].device).toBe('PLC-P1');
    expect(fired[0].message).toContain('fault');
  });
});

describe('BrowserHistoryStore', () => {
  it('记录归一化指标并支持 query / recent / stats', () => {
    const store = new BrowserHistoryStore();
    const t0 = new Date('2026-12-16T12:00:00Z').getTime();

    expect(store.stats('temp', 60, t0)).toEqual({ count: 0, min: 0, max: 0, avg: 0 });

    store.record(parseTelemetry('{"device":"T1","zone":"A","temperature":20,"humidity":50}'), t0 - 120000);
    store.record(parseTelemetry('{"device":"T1","zone":"A","temp":24}'), t0 - 60000);
    store.record(parseTelemetry('{"device":"T1","zone":"A","temp":28}'), t0);

    const pts = store.query('temp', 60, 10, t0);
    expect(pts.map((p) => p.value)).toEqual([20, 24, 28]);

    const st = store.stats('temp', 60, t0);
    expect(st.count).toBe(3);
    expect(st.min).toBe(20);
    expect(st.max).toBe(28);
    expect(st.avg).toBeCloseTo(24, 5);

    const rec = store.recent(2);
    expect(rec).toHaveLength(2);
    expect(rec[0].value).toBe(28);
  });

  it('环形缓冲上限 2000 条、支持 BOM CSV 导出与 clear', () => {
    const store = new BrowserHistoryStore();
    const base = Date.now();
    for (let i = 0; i < 2050; i++) {
      store.record(parseTelemetry(`{"device":"D1","temp":${20 + (i % 10)}}`), base + i);
    }
    expect(store.query('temp', 60, 5000, base + 3000)).toHaveLength(2000);

    const { csv, count } = store.exportCsv(60, base + 3000);
    expect(count).toBe(2000);
    expect(csv.startsWith('\ufeff时间,设备,区域,指标,数值')).toBe(true);

    store.clear();
    expect(store.recent(10)).toEqual([]);
  });
  it('R02 冷链高温越限同样遵循 3s 保持并在超限后触发 P0', () => {
    const engine = new RuleEngine();
    const hotCold = parseTelemetry('{"device":"COLD-B01","zone":"B","cold":9.8}');
    expect(engine.evaluate(hotCold, 1000)).toEqual([]);
    const fired = engine.evaluate(hotCold, 4200);
    expect(fired).toHaveLength(1);
    expect(fired[0].ruleId).toBe('R02');
    expect(fired[0].level).toBe('P0');
  });

  it('R05 火焰探测与 R08 紧急疏散即刻触发 P0', () => {
    const engine = new RuleEngine();
    const f1 = parseTelemetry('{"device":"FLAME-F01","zone":"F","fire":2}');
    const f2 = parseTelemetry('{"device":"BTN-D01","zone":"D","evacuate":1.5}');
    expect(engine.evaluate(f1, 100).some((a) => a.ruleId === 'R05' && a.level === 'P0')).toBe(true);
    expect(engine.evaluate(f2, 100).some((a) => a.ruleId === 'R08' && a.level === 'P0')).toBe(true);
  });

  it('按时间窗口与条数限制过滤历史采样', () => {
    const store = new BrowserHistoryStore();
    const now = new Date('2026-12-16T12:00:00Z').getTime();
    store.record(parseTelemetry('{"device":"T1","temp":19}'), now - 90 * 60 * 1000);
    store.record(parseTelemetry('{"device":"T1","temp":23}'), now - 10 * 60 * 1000);
    store.record(parseTelemetry('{"device":"T1","temp":25}'), now);

    const within60m = store.query('temp', 60, 10, now);
    expect(within60m.map((p) => p.value)).toEqual([23, 25]);
    expect(store.query('temp', 60, 1, now).map((p) => p.value)).toEqual([25]);
  });
});

describe('buildDrillPayload', () => {
  it('4 类一键联动演练载荷均可解析并立即激活对应规则告警', () => {
    const engine = new RuleEngine();
    const cases: Array<['cold' | 'fire' | 'access' | 'line', string, string]> = [
      ['cold', 'B', 'P0'],
      ['fire', 'F', 'P0'],
      ['access', 'D', 'P1'],
      ['line', 'P', 'P0']
    ];

    cases.forEach(([kind, zone, expectedLevel]) => {
      const payload = buildDrillPayload(kind);
      const t = parseTelemetry(payload);
      expect(t).not.toBeNull();
      expect(t?.zone).toBe(zone);
      const alerts = engine.evaluate(t, 1000);
      expect(alerts.some((a) => a.level === expectedLevel)).toBe(true);
    });
  });
});
