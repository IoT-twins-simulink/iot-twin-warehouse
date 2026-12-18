/* ============================================================
 * iotlink.js — V6.0 数据 → 3D 场景脉冲、镜头定位与真实物理联动控制
 * ============================================================ */
import * as THREE from 'three';
import { WH } from './namespace.js';
import { ZONES_BY_ID } from '../iot/factoryMeta.js';

(function (W) {
  'use strict';
  var T = THREE;

  var ZONES = { 入口: [67.6, 2.2, 50] };
  Object.keys(ZONES_BY_ID).forEach(function (id) {
    ZONES[id] = ZONES_BY_ID[id].center;
  });

  var COLORS = {
    P0: 0xff3b30,
    P1: 0xff9a3c,
    P2: 0xffd24a,
    live: 0xf1ac35
  };

  var rings = [];
  var lastPulse = Object.create(null);

  function scene() { return W.SCENE; }

  function devicePos(name) {
    if (!name) return null;
    var q = String(name).toLowerCase();
    var list = (W.INSTALL && W.INSTALL.devices) || [];
    for (var i = 0; i < list.length; i++) {
      var d = list[i];
      if ((d.bindId && d.bindId.toLowerCase() === q) ||
          d.id === name ||
          d.name.toLowerCase() === q) {
        return [d.x, d.y + 0.5, d.z];
      }
    }
    return null;
  }

  function addRing(pos, color, big) {
    var sc = scene();
    if (!sc) return;
    var base = big ? 0.9 : 0.55;
    var geo = new T.RingGeometry(base, base + 0.16, 40);
    var mat = new T.MeshBasicMaterial({
      color: color, transparent: true, opacity: 0.92,
      side: T.DoubleSide, depthWrite: false
    });
    var ring = new T.Mesh(geo, mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos[0], pos[1] + 0.06, pos[2]);
    ring.renderOrder = 3;
    sc.add(ring);

    var beamGeo = new T.CylinderGeometry(0.05, 0.05, 2.6, 8, 1, true);
    var beamMat = new T.MeshBasicMaterial({
      color: color, transparent: true, opacity: 0.45, depthWrite: false
    });
    var beam = new T.Mesh(beamGeo, beamMat);
    beam.position.set(pos[0], pos[1] + 1.3, pos[2]);
    beam.renderOrder = 3;
    sc.add(beam);

    rings.push({ ring: ring, beam: beam, start: performance.now(), dur: big ? 3000 : 2200 });
  }

  function update() {
    var now = performance.now();
    var sc = scene();
    for (var i = rings.length - 1; i >= 0; i--) {
      var r = rings[i];
      var p = (now - r.start) / r.dur;
      if (p >= 1 || !sc) {
        if (sc) { sc.remove(r.ring); sc.remove(r.beam); }
        r.ring.geometry.dispose();
        r.ring.material.dispose();
        r.beam.geometry.dispose();
        r.beam.material.dispose();
        rings.splice(i, 1);
        continue;
      }
      var s = 0.65 + p * 2.4;
      r.ring.scale.set(s, s, s);
      r.ring.material.opacity = 0.9 * (1 - p);
      r.beam.material.opacity = 0.45 * (1 - p);
      r.beam.scale.y = 1 + p * 0.5;
    }
  }

  W.anim(update);

  function pulse(device, zone, level) {
    var key = (device || '') + '|' + (zone || '');
    var now = performance.now();
    var isAlert = level === 'P0' || level === 'P1' || level === 'P2';
    var gap = isAlert ? 1200 : 6000;
    if (lastPulse[key] && now - lastPulse[key] < gap) return;

    var pos = device ? devicePos(device) : null;
    if (!pos) pos = ZONES[zone];
    if (!pos) pos = device ? ZONES.E : null;
    if (!pos) return;

    lastPulse[key] = now;
    addRing(pos, COLORS[level] || COLORS.live, isAlert);
  }

  /* 点击告警/设备后，飞向目标并打强提示光环 */
  function focusTarget(device, zone, exactPos) {
    var pos = exactPos || devicePos(device) || ZONES[zone] || ZONES.E;
    if (!pos) return;
    addRing(pos, COLORS.P0, true);
    if (W.focusPoint) W.focusPoint(pos[0], pos[1], pos[2]);
  }

  /* 12 条规则触发后的真实 3D 物理执行器联动 */
  function applyLinkage(alert) {
    if (!alert) return;
    var S = W.state || {};
    var z = alert.zone || '';
    var m = alert.metric || '';
    var r = alert.ruleId || '';
    var msg = alert.message || '';

    if (z === 'B' || m === 'cold' || r === 'R02' || r === 'R11') {
      S.coldAlarmActive = true;
      S.coldDoorTarget = 0;
    }
    if (z === 'F' || m === 'smoke' || m === 'flame' || m === 'gas' || r === 'R04' || r === 'R05' || r === 'R06' || /烟雾|火/.test(msg)) {
      S.fireAlarmActive = true;
      S.emergencyOpen = true;
    }
    if (r === 'R08' || m === 'emergency') {
      S.emergencyOpen = true;
    }
    if (z === 'D' || m === 'access_fail' || r === 'R07' || /刷卡|门禁/.test(msg)) {
      S.intrusionAlarmActive = true;
      S.accessLocked = true;
      if (S.updateAccessScreen) S.updateAccessScreen('LOCKED', alert.device || 'R07 异常刷卡锁定');
    }
    if (z === 'P' || /产线|PLC|VIB-P/.test(alert.device || '') || /产线/.test(msg)) {
      if (W.setLineAlarm) W.setLineAlarm('P1', true);
    }

    if (W.refreshDynamicScreens) W.refreshDynamicScreens();
    if (W.refreshHeatmap) W.refreshHeatmap();
  }

  function clearLinkage() {
    var S = W.state || {};
    S.coldAlarmActive = false;
    S.coldDoorTarget = null;
    S.fireAlarmActive = false;
    S.intrusionAlarmActive = false;
    S.accessLocked = false;
    S.emergencyOpen = false;
    if (S.updateAccessScreen) S.updateAccessScreen('IDLE', '等待员工刷卡…');
    if (W.setLineRunning) {
      W.setLineRunning('P1', true);
      W.setLineRunning('P2', true);
    }
    if (W.refreshDynamicScreens) W.refreshDynamicScreens();
    if (W.refreshHeatmap) W.refreshHeatmap();
  }

  function clear() {
    var sc = scene();
    rings.forEach(function (r) {
      if (sc) { sc.remove(r.ring); sc.remove(r.beam); }
      r.ring.geometry.dispose();
      r.ring.material.dispose();
      r.beam.geometry.dispose();
      r.beam.material.dispose();
    });
    rings = [];
    lastPulse = Object.create(null);
    clearLinkage();
  }

  W.IOT = {
    pulse: pulse,
    focusTarget: focusTarget,
    applyLinkage: applyLinkage,
    clearLinkage: clearLinkage,
    clear: clear,
    zones: ZONES
  };
})(WH);
