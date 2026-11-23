/* ============================================================
 * ES Module 化改造：保留原 IIFE 结构，THREE / WH 命名空间改为显式 import。
 * 依赖顺序由 src/engine/start.js 统一保证。
 * ============================================================ */
import * as THREE from 'three';
import { WH } from './namespace.js';
/* ============================================================
 * machine.js — 东侧扩建机房（M 区）
 *  x 80..100 / z -4..16，架空地板 y≈0.37
 *  内容：机柜两排、办公工位（坐着的人）、精密空调、UPS、走线架、
 *        门禁与传感器；数据大屏由 dashboard.js 挂到东墙。
 * ============================================================ */
(function (W) {
  'use strict';
  var T = THREE, M = W.mat, S = W.state, D = W.DEV;
  var FY = 0.37;

  function inst(geo, mat, list, parent, shadow) {
    if (!list.length) return null;
    var im = new T.InstancedMesh(geo, mat, list.length);
    var m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), sv = new T.Vector3();
    list.forEach(function (it, i) {
      var r = it.r || [0, 0, 0], s = it.s || [1, 1, 1];
      e.set(r[0], r[1], r[2]); q.setFromEuler(e);
      v.set(it.p[0], it.p[1], it.p[2]); sv.set(s[0], s[1], s[2]);
      m.compose(v, q, sv); im.setMatrixAt(i, m);
    });
    im.instanceMatrix.needsUpdate = true;
    im.frustumCulled = false;
    im.castShadow = shadow !== false; im.receiveShadow = true;
    if (parent) parent.add(im);
    return im;
  }

  function buildMachineRoom(scene) {
    var g = W.group('M·机房');
    var rackMat = new T.MeshStandardMaterial({ color: 0x1c2733, roughness: 0.5, metalness: 0.45 });
    var floorMat = new T.MeshStandardMaterial({ color: 0x4f606b, roughness: 0.7, metalness: 0.22 });

    /* 机柜基础底座（防静电地板压条） */
    W.box(19.2, 0.04, 19.2, floorMat, 90.1, FY + 0.01, 6, g, false, true);

    /* ---- 两排机柜：7 台 × 2 排，柜顶指示灯 ---- */
    var cabs = [], leds = [], fans = [];
    [0.8, 3.2].forEach(function (cz) {
      for (var i = 0; i < 7; i++) {
        var cx = 85 + i * 1.7;
        cabs.push({ p: [cx, FY + 1.1, cz] });
        leds.push({ p: [cx + 0.42, FY + 1.62, cz + 0.57] });
        leds.push({ p: [cx + 0.42, FY + 1.44, cz + 0.57] });
        leds.push({ p: [cx - 0.3, FY + 0.35, cz + 0.57] });
        fans.push({ p: [cx, FY + 1.6, cz - 0.6] });
      }
    });
    inst(W.geo.box(0.9, 2.2, 1.1), rackMat, cabs, g);
    inst(W.geo.box(0.05, 0.03, 0.02), M.cyan, leds, g, false);
    inst(W.geo.box(0.5, 0.3, 0.05), M.dark, fans, g, false);

    /* ---- 走线架：柜列上方 + 强弱电分离桥架 ---- */
    [0.8, 3.2].forEach(function (cz) {
      W.box(12.6, 0.08, 0.42, M.steel, 90.1, FY + 2.62, cz - 0.2, g, false, false);
      W.box(12.6, 0.06, 0.3, M.steel, 90.1, FY + 2.9, cz - 0.2, g, false, false);
    });

    /* ---- 精密空调（北墙）+ 送风口 ---- */
    [85.2, 89.2, 93.2].forEach(function (cx) {
      W.box(2.2, 2.5, 1.0, M.offWhite, cx, FY + 1.25, -2.9, g);
      W.box(2.0, 1.5, 0.04, M.glassDark, cx, FY + 1.5, -2.38, g, false, false);
      for (var k = 0; k < 7; k++) {
        W.box(1.9, 0.04, 0.06, M.steel, cx, FY + 0.9 + k * 0.18, -2.34, g, false, false);
      }
      W.box(0.4, 0.14, 0.3, M.cyanDim, cx, FY + 2.56, -2.55, g, false, false);
    });

    /* ---- UPS 与配电柜（西墙） ---- */
    [10.2, 12.2, 14.2].forEach(function (cz) {
      W.box(1.1, 2.0, 0.9, rackMat, 81.4, FY + 1.0, cz, g);
      W.box(0.5, 0.26, 0.03, M.greenLed, 81.4, FY + 1.55, cz + 0.47, g, false, false);
      W.box(0.3, 0.5, 0.03, M.dark, 81.4, FY + 0.9, cz + 0.47, g, false, false);
    });
    W.box(1.1, 2.0, 1.6, M.dark, 81.4, FY + 1.0, 7.4, g);
    W.sign('UPS  /  配电  POWER', '2N REDUNDANT  ·  400kVA', 1.5, 0.45,
      81.4, 2.9, 6.2, g, -Math.PI / 2, { bg: '#0d2237', bar: '#39d98a' });

    /* ---- 办公工位：6 个，面朝东墙数据大屏 ---- */
    var shirts = [0x2f6b9e, 0xb8453a, 0x3f7a58, 0x6b5b9e, 0x9a6a2f, 0x356b7a];
    var desks = [[85.6, 10.2], [90.6, 10.2], [95.4, 10.2], [85.6, 13.4], [90.6, 13.4], [95.4, 13.4]];
    desks.forEach(function (p, i) {
      var ws = W.workstation(p[0], p[1], -Math.PI / 2, shirts[i]);
      ws.position.y = FY;
      g.add(ws);
    });
    /* 工位隔断矮屏 */
    [10.2, 13.4].forEach(function (cz) {
      W.box(11.4, 0.9, 0.06, M.glass, 90.2, FY + 0.45, cz - 0.85, g, false, false);
    });

    /* ---- 吊顶：格栅 + 灯带 ---- */
    for (var cx2 = 82; cx2 <= 98; cx2 += 4) {
      for (var cz2 = -1; cz2 <= 14; cz2 += 5) {
        W.box(3.4, 0.12, 0.5, M.lamp, cx2, 7.6, cz2, g, false, false);
        W.box(0.16, 0.4, 0.16, M.steelDark, cx2, 7.9, cz2, g, false, false);
      }
    }

    /* ---- 机房墙面设备：门禁 / 温湿度 / 烟感 / 漏水 ---- */
    var mc = [];
    [[ 'RFID 125K读写器', 80.6, 1.5, 6.5, -Math.PI / 2],
     [ '温湿度传感器', 99.4, 2.3, 1.6, Math.PI / 2],
     [ '温湿度传感器(WiFi)', 99.4, 2.3, 15.4, Math.PI / 2],
     [ '烟雾传感器', 99.4, 3.4, 4.2, Math.PI / 2],
     [ '门磁报警器', 80.6, 2.6, 8.8, -Math.PI / 2]].forEach(function (it) {
      var dev = D.create(it[0], { w: 0.26, h: 0.32, d: 0.1, noHalo: true });
      dev.position.set(it[1], it[2] - 0.16, it[3]);
      dev.rotation.y = it[4];
      g.add(dev);
      mc.push(dev);
    });
    W.tubeMesh([
      { color: 0xa03b2c, r: 0.008, pts: [[99.3, 2.0, 1.6], [99.3, 1.2, 1.6], [99.3, FY + 0.1, 1.6]] },
      { color: 0x2f86ad, r: 0.007, pts: [[99.36, 2.0, 1.68], [99.36, 1.1, 1.68], [99.36, FY + 0.1, 1.68]] },
      { color: 0xa03b2c, r: 0.008, pts: [[99.3, 3.1, 4.2], [99.3, 1.4, 4.2], [99.3, FY + 0.1, 4.2]] }
    ], { parent: g, name: '机房设备线缆', step: 0.12, maxSeg: 12 });

    scene.add(g);
    S.machineRoom = { group: g, fy: FY };
  }

  W.buildMachineRoom = buildMachineRoom;
})(WH);
