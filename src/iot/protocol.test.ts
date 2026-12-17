import { describe, expect, it } from 'vitest';
import { canonicalMetric, explicitLevel, metricValue, parseTelemetry } from './protocol';

describe('canonicalMetric', () => {
  it('归一化常见温湿度与环境别名', () => {
    expect(canonicalMetric('temperature')).toBe('temp');
    expect(canonicalMetric('temp_b')).toBe('cold');
    expect(canonicalMetric('rh')).toBe('humidity');
    expect(canonicalMetric('pm2_5')).toBe('pm25');
    expect(canonicalMetric('CO2')).toBe('co2');
  });

  it('归一化 V6.0 安防/门禁/液位扩展别名', () => {
    expect(canonicalMetric('smk')).toBe('smoke');
    expect(canonicalMetric('fire')).toBe('flame');
    expect(canonicalMetric('lpg')).toBe('gas');
    expect(canonicalMetric('rfid_fail')).toBe('access_fail');
    expect(canonicalMetric('evacuate')).toBe('emergency');
    expect(canonicalMetric('liquid')).toBe('level');
  });

  it('未知字段返回 null', () => {
    expect(canonicalMetric('seq')).toBeNull();
  });
});

describe('parseTelemetry', () => {
  it('解析标准遥测帧', () => {
    const t = parseTelemetry('{"device":"TEMP-A01","zone":"A","temp":22.6,"humidity":54,"pm25":28}');
    expect(t).not.toBeNull();
    expect(t?.device).toBe('TEMP-A01');
    expect(t?.zone).toBe('A');
    expect(t?.metrics.temp).toBe(22.6);
    expect(metricValue(t, 'humidity')).toBe(54);
    expect(metricValue(t, 'pm25')).toBe(28);
  });

  it('别名归一化后仍可取值', () => {
    const t = parseTelemetry('{"dev":"C-1","area":"C","temperature":5.2,"rh":61,"ch4":12}');
    expect(t?.device).toBe('C-1');
    expect(t?.zone).toBe('C');
    expect(metricValue(t, 'temp')).toBe(5.2);
    expect(metricValue(t, 'humidity')).toBe(61);
    expect(metricValue(t, 'gas')).toBe(12);
  });

  it('非 JSON / 非对象返回 null', () => {
    expect(parseTelemetry('hello')).toBeNull();
    expect(parseTelemetry('[1,2,3]')).toBeNull();
    expect(parseTelemetry('null')).toBeNull();
  });

  it('字符串数字不作为数值指标', () => {
    const t = parseTelemetry('{"device":"X","temp":"22.5"}');
    expect(t).not.toBeNull();
    expect(metricValue(t, 'temp')).toBeNull();
  });
});

describe('explicitLevel', () => {
  it('alarm=true → P1', () => {
    const t = parseTelemetry('{"device":"S-1","alarm":true}');
    expect(explicitLevel(t)).toBe('P1');
  });

  it('status=offline → P1', () => {
    const t = parseTelemetry('{"device":"S-2","status":"offline"}');
    expect(explicitLevel(t)).toBe('P1');
  });

  it('level=P0 优先', () => {
    const t = parseTelemetry('{"device":"S-3","alarm":true,"level":"P0"}');
    expect(explicitLevel(t)).toBe('P0');
  });

  it('正常帧返回 null', () => {
    const t = parseTelemetry('{"device":"S-4","temp":22,"status":"ok"}');
    expect(explicitLevel(t)).toBeNull();
  });

  it('字符串 "normal" 不算告警', () => {
    const t = parseTelemetry('{"device":"S-5","alarm":"normal"}');
    expect(explicitLevel(t)).toBeNull();
  });
});
