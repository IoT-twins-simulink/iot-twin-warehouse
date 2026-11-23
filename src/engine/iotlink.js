/* ============================================================
 * iotlink.js — 数据 → 3D 场景联动
 *
 * 收到遥测 / 告警时，在对应设备或区域上方打一圈扩散光环：
 *   · 实时数据（正常）：青色，每 6 秒最多一次
 *   · P1 / P2 告警：橙 / 黄，每 1.2 秒最多一次
 *   · P0 告警：红色
 * 设备优先按名称匹配已安装设备坐标，匹配不到则落到功能区中心。
 * ============================================================ */
import * as THREE from 'three';
import { WH } from './namespace.js';

(function (W) {
  'use strict';
  var T = THREE;

  var ZONES = {
    P: [-47, 1.2, -27],
    Q: [-47, 1.2, 12],
    A: [9, 1.2, -23],
    B: [54, 1.2, -30],
    C: [-24, 1.2, 38],
    D: [53, 1.2, 38],
    E: [54, 1.2, 25],
    F: [54, 1.2, -2],
    M: [90, 2.2, 6],
    入口: [67.6, 2.2, 50]
  };

  var COLORS = {
    P0: 0xff3b30,
    P1: 0xff9a3c,
    P2: 0xffd24a,
    live: 0x35c5f1
  };

  var rings = [];
  var lastPulse = Object.create(null);

  function scene() { return W.SCENE; }

  function devicePos(name) {
    var list = (W.INSTALL && W.INSTALL.devices) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].name === name) {
        return [list[i].x, list[i].y + 0.5, list[i].z];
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

  /**
   * 打一圈联动光环
   * @param {string} device 设备名（可为空）
   * @param {string} zone   功能区 P/Q/A/B/C/D/E/F/M
   * @param {string} level  P0 / P1 / P2 / 空
   */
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
  }

  W.IOT = { pulse: pulse, clear: clear, zones: ZONES };
})(WH);
