/* ============================================================
 * environment.js — V6.0 写实厂区外部环境、建筑外壳与机房扩建
 *
 * 1) 天空由 lighting.js 物理瑞利散射 + 云层接管；本模块补充远景工业园区天际线；
 * 2) 自然多层次冠层乔木 + 树池；流线型比例汽车；女儿墙/泛水压顶/雨水管/AO 阴影带；
 * 3) 路灯 / 高杆灯接入 S.nightLights，支持晴昼/黄昏/夜间三时态自动亮灯。
 * ============================================================ */
import * as THREE from 'three';
import { WH } from './namespace.js';

(function (W) {
  'use strict';
  var T = THREE, M = W.mat, S = W.state;

  W.CFG = { HW: 80, HD: 48, EAVE: 16, RIDGE: 20.4, DOORS: [-60, -36, -12, 12, 36, 60], DOOR_W: 8, DOOR_H: 6.2 };
  W.ANNEX = { x0: 80, x1: 100, z0: -4, z1: 16, h: 8.4, floorY: 0.37 };
  var WIN_LO = W.CFG.EAVE * 0.70, WIN_HI = W.CFG.EAVE * 0.86;
  var WIN_MID = (WIN_LO + WIN_HI) / 2;

  var shellOuter = M.wallOuter.clone();
  var shellInner = M.wallInner.clone();
  S.shellMats = [shellOuter, shellInner];
  var D = W.DEV;

  function wallZ(parent, z, x0, x1, y0, y1) {
    if (x1 - x0 < 0.02 || y1 - y0 < 0.02) return;
    var bands = [[y0, Math.min(y1, WIN_LO), 'wall'], [Math.max(y0, WIN_LO), Math.min(y1, WIN_HI), 'win'], [Math.max(y0, WIN_HI), y1, 'wall']];
    bands.forEach(function (b) {
      if (b[1] - b[0] < 0.05) return;
      var isWin = b[2] === 'win';
      var mat = z > 0 ? (isWin ? M.glassDark : shellOuter) : (isWin ? M.glassDark : shellInner);
      var seg = W.box(x1 - x0, b[1] - b[0], 0.32, mat,
        (x0 + x1) / 2, (b[0] + b[1]) / 2, z, parent, true, true);
      if (isWin) {
        seg.castShadow = false;
        for (var wx = x0 + 2.5; wx < x1; wx += 4) {
          W.box(0.14, WIN_HI - WIN_LO, 0.42, M.steelDark, wx, WIN_MID, z, parent, false, false);
        }
        W.box(x1 - x0, 0.14, 0.44, M.steelDark, (x0 + x1) / 2, WIN_LO, z, parent, false, false);
        W.box(x1 - x0, 0.14, 0.44, M.steelDark, (x0 + x1) / 2, WIN_HI, z, parent, false, false);
      }
    });
  }

  function wallX(parent, x, z0, z1, y0, y1) {
    if (z1 - z0 < 0.02 || y1 - y0 < 0.02) return;
    var bands = [[y0, Math.min(y1, WIN_LO), 'wall'], [Math.max(y0, WIN_LO), Math.min(y1, WIN_HI), 'win'], [Math.max(y0, WIN_HI), y1, 'wall']];
    bands.forEach(function (b) {
      if (b[1] - b[0] < 0.05) return;
      var isWin = b[2] === 'win';
      var mat = isWin ? M.glassDark : (x > 0 ? shellOuter : shellInner);
      var seg = W.box(0.32, b[1] - b[0], z1 - z0, mat,
        x, (b[0] + b[1]) / 2, (z0 + z1) / 2, parent, true, true);
      if (isWin) {
        seg.castShadow = false;
        for (var wz = z0 + 2.5; wz < z1; wz += 4) {
          W.box(0.42, WIN_HI - WIN_LO, 0.14, M.steelDark, x, WIN_MID, wz, parent, false, false);
        }
        W.box(0.44, 0.14, z1 - z0, M.steelDark, x, WIN_LO, (z0 + z1) / 2, parent, false, false);
        W.box(0.44, 0.14, z1 - z0, M.steelDark, x, WIN_HI, (z0 + z1) / 2, parent, false, false);
      }
    });
  }

  /* ---------------- 远景工业园区天际线（消除“绿桌布”边界） ---------------- */
  function buildHorizon(scene) {
    var g = W.group('远景天际线');
    var blockMat = new T.MeshStandardMaterial({ color: 0x2e373d, roughness: 0.85, metalness: 0.2 });
    var roofMat = new T.MeshStandardMaterial({ color: 0x242b30, roughness: 0.85, metalness: 0.2 });
    var blocks = [];
    for (var i = 0; i < 28; i++) {
      var ang = (i / 28) * Math.PI * 2;
      var r = 340 + W.rr(-45, 75);
      var x = Math.cos(ang) * r;
      var z = Math.sin(ang) * r;
      var w = W.rr(28, 74);
      var d = W.rr(20, 52);
      var h = W.rr(9, 24);
      blocks.push({ p: [x, h / 2, z], s: [w, h, d], r: [0, -ang + W.rr(-0.25, 0.25), 0] });
    }
    var bm = new T.InstancedMesh(W.geo.box(1, 1, 1), blockMat, blocks.length);
    var rm = new T.InstancedMesh(W.geo.box(1.02, 0.08, 1.02), roofMat, blocks.length);
    var mtx = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), sv = new T.Vector3();
    blocks.forEach(function (b, i) {
      e.set(b.r[0], b.r[1], b.r[2]);
      q.setFromEuler(e);
      v.set(b.p[0], b.p[1], b.p[2]);
      sv.set(b.s[0], b.s[1], b.s[2]);
      mtx.compose(v, q, sv);
      bm.setMatrixAt(i, mtx);
      v.set(b.p[0], b.s[1] + 0.3, b.p[2]);
      mtx.compose(v, q, sv);
      rm.setMatrixAt(i, mtx);
    });
    bm.frustumCulled = false; rm.frustumCulled = false;
    g.add(bm); g.add(rm);
    scene.add(g);
  }

  /* ---------------- 场地 ---------------- */
  function buildGround(scene) {
    var g = W.group('场地');
    var base = W.plane(1600, 1600, M.ground, 0, -0.06, 0, g);
    base.receiveShadow = true; base.castShadow = false;
    var yard = W.plane(360, 260, M.yard, 0, 0, 0, g);
    yard.receiveShadow = true; yard.castShadow = false;

    [[-179, 0, 1, 258], [179, 0, 1, 258], [0, -129, 358, 1], [0, 129, 358, 1]].forEach(function (b) {
      W.box(b[2], 0.28, b[3], M.curb, b[0], 0.12, b[1], g, false, true);
    });

    // 月台水泥作业平台：172m 通长 + 泊位分隔线
    W.box(172, 0.16, 9, M.floor, 0, 0.06, 53.5, g, false, true);
    for (var mx = -84; mx <= 84; mx += 8) {
      W.box(0.1, 0.02, 8, M.yellow, mx, 0.15, 53.5, g, false, false);
    }
    for (var i = -86; i < 86; i += 3.2) {
      W.box(3.2, 0.03, 1.1, (Math.round((i + 86) / 3.2) % 2) ? M.yellow : M.yellowDark,
        i + 1.6, 0.16, 49.3, g, false, false);
    }
    scene.add(g);
  }

  /* ---------------- 厂房主体 ---------------- */
  function buildShell(scene) {
    var C = W.CFG, b = W.group('厂房外壳');
    var outer = W.group('墙体', b);

    // 混凝土矮墙基 + 建筑周边 AO 阴影带
    W.box(160.6, 0.6, 0.55, M.concrete, 0, 0.3, 48, outer, false, true);
    W.box(160.6, 0.6, 0.55, M.concrete, 0, 0.3, -48, outer, false, true);
    W.box(0.55, 0.6, 96.6, M.concrete, 80, 0.3, 0, outer, false, true);
    W.box(0.55, 0.6, 96.6, M.concrete, -80, 0.3, 0, outer, false, true);
    W.aoStrip(162, 1.6, 0, 0.038, 48.6, outer);
    W.aoStrip(162, 1.6, 0, 0.038, -48.6, outer);
    W.aoStrip(98, 1.6, -80.6, 0.038, 0, outer, Math.PI / 2);

    // 南墙：6 个卷帘门 + 1 个人行门
    var openings = C.DOORS.map(function (cx) {
      return { l: cx - C.DOOR_W / 2, r: cx + C.DOOR_W / 2, t: C.DOOR_H };
    });
    openings.push({ l: 66.2, r: 69.0, t: 2.9 });
    openings.sort(function (a, c) { return a.l - c.l; });
    var cursor = -C.HW;
    openings.forEach(function (o) {
      if (o.l > cursor) wallZ(outer, 48, cursor, o.l, 0.6, C.EAVE);
      wallZ(outer, 48, o.l, o.r, o.t, C.EAVE);
      cursor = o.r;
    });
    if (cursor < C.HW) wallZ(outer, 48, cursor, C.HW, 0.6, C.EAVE);
    wallZ(outer, -48, -C.HW, C.HW, 0.6, C.EAVE);
    wallX(outer, -80, -48, 48, 0.6, C.EAVE);
    wallX(outer, 80, -48, 4, 0.6, C.EAVE);
    wallX(outer, 80, 9, 48, 0.6, C.EAVE);
    wallX(outer, 80, 4, 9, 4.8, C.EAVE);
    [4, 9].forEach(function (dz) {
      W.box(0.34, 4.8, 0.34, M.steelDark, 80, 2.4, dz, outer, false, false);
    });
    W.box(0.36, 0.34, 5.3, M.steelDark, 80, 4.8, 6.5, outer, false, false);

    // 檐口钢收边与落水管（增加建筑真实工业细节）
    W.box(160.8, 0.42, 0.56, M.steelDark, 0, C.EAVE, 48.05, outer, false, false);
    W.box(160.8, 0.42, 0.56, M.steelDark, 0, C.EAVE, -48.05, outer, false, false);
    W.box(0.56, 0.42, 96.8, M.steelDark, -80.05, C.EAVE, 0, outer, false, false);
    W.box(0.56, 0.42, 96.8, M.steelDark, 80.05, C.EAVE, 0, outer, false, false);
    for (var rx2 = -72; rx2 <= 72; rx2 += 24) {
      [-48.25, 48.25].forEach(function (rz) {
        W.cyl(0.08, 0.08, C.EAVE - 0.5, M.steelDark, rx2, C.EAVE / 2, rz, outer, 8, false);
      });
    }

    // 卷帘门
    var doorStates = [0.06, 0.55, 0.06, 1, 0.5, 0.08];
    C.DOORS.forEach(function (cx, i) {
      var d = W.group('卷帘门D' + (i + 1), b);
      var leafGroup = W.group('门板', d);
      W.box(C.DOOR_W - 0.2, C.DOOR_H - 0.15, 0.14, M.steel, cx, (C.DOOR_H - 0.15) / 2 + 0.08, 48.04, leafGroup, false, true);
      for (var y = 0.45; y < C.DOOR_H - 0.2; y += 0.42) {
        W.box(C.DOOR_W - 0.3, 0.05, 0.05, M.steelDark, cx, y, 48.14, leafGroup, false, false);
      }
      function setDoor(r) {
        leafGroup.scale.y = Math.max(0.035, r);
        leafGroup.position.y = C.DOOR_H * (1 - r);
      }
      setDoor(doorStates[i]);
      if (i === 1) {
        W.anim(function (t) { setDoor(0.12 + 0.82 * (0.5 - 0.5 * Math.cos(t * 0.16))); });
      }
      W.box(C.DOOR_W + 0.3, 0.7, 0.7, M.steelDark, cx, C.DOOR_H + 0.36, 48.2, d, true, false);
      W.box(0.22, C.DOOR_H, 0.3, M.steelDark, cx - C.DOOR_W / 2, C.DOOR_H / 2, 48.16, d, false, false);
      W.box(0.22, C.DOOR_H, 0.3, M.steelDark, cx + C.DOOR_W / 2, C.DOOR_H / 2, 48.16, d, false, false);
      W.sign('D' + (i + 1) + '  装卸口', 'DOCK  /  RFID 18000 GATE', 3.4, 1.05,
        cx, 7.4, 48.3, d, 0, { bg: '#10283d' });
      // 门封海绵垫 + 登车桥 + 防撞胶块
      W.box(0.32, C.DOOR_H, 0.42, M.rubber, cx - C.DOOR_W / 2 + 0.1, C.DOOR_H / 2, 48.3, b, false, false);
      W.box(0.32, C.DOOR_H, 0.42, M.rubber, cx + C.DOOR_W / 2 - 0.1, C.DOOR_H / 2, 48.3, b, false, false);
      W.box(C.DOOR_W - 0.6, 0.12, 2.6, M.steel, cx, 0.62, 50.4, b, true, true)
        .rotation.x = -0.34;
      W.box(0.7, 0.7, 0.42, M.rubber, cx - 3.1, 0.75, 48.35, b, true, true);
      W.box(0.7, 0.7, 0.42, M.rubber, cx + 3.1, 0.75, 48.35, b, true, true);
      W.cyl(0.12, 0.12, 0.42, M.greenLed, cx + 3.7, 6.8, 48.35, b, 10, false);
      W.box(0.3, 0.12, 0.3, M.dark, cx + 3.7, 7.05, 48.35, b, false, false);
      var gate = W.group('RFID龙门' + (i + 1), b);
      W.box(0.28, 5.2, 0.28, M.steel, cx - 3.8, 2.6, 45.0, gate);
      W.box(0.28, 5.2, 0.28, M.steel, cx + 3.8, 2.6, 45.0, gate);
      W.box(7.9, 0.34, 0.34, M.steel, cx, 5.2, 45.0, gate);
      W.box(0.5, 0.2, 0.5, M.cyan, cx, 5.0, 45.0, gate, false, false);
    });

    /* 人行入口：RFID 读卡器 + 自动平移门 */
    var ped = W.group('人行入口', b);
    W.box(0.12, 2.9, 0.32, M.steelDark, 66.2, 1.45, 48.16, ped);
    W.box(0.12, 2.9, 0.32, M.steelDark, 69.0, 1.45, 48.16, ped);
    W.box(2.8, 0.14, 0.32, M.steelDark, 67.6, 2.9, 48.16, ped);
    var dl = W.box(1.3, 2.7, 0.1, M.glass, 66.85, 1.4, 48.1, ped, false, false);
    var dr = W.box(1.3, 2.7, 0.1, M.glass, 68.35, 1.4, 48.1, ped, false, false);
    W.box(0.05, 2.7, 0.14, M.steel, 66.85, 1.4, 48.1, ped, false, false);
    W.box(0.05, 2.7, 0.14, M.steel, 68.35, 1.4, 48.1, ped, false, false);
    S.autoDoors = { left: dl, right: dr, lx: 66.85, rx: 68.35 };
    S.doorLight = W.box(2.6, 0.12, 0.12, M.redLed, 67.6, 3.02, 48.3, ped, false, false);
    W.box(4.4, 0.18, 2.6, M.steel, 67.6, 3.5, 49.4, ped, true, true);
    S.rfidRings = [];
    [66.0, 69.2].forEach(function (rx, ri) {
      W.cyl(0.09, 0.12, 1.45, M.steelDark, rx, 0.72, 49.6, ped, 10);
      var dev = D.create(ri === 0 ? 'RFID 125K读写器' : 'RFID125K门禁');
      dev.position.set(rx - 0.17, 0.92, 49.6);
      dev.scale.setScalar(0.95);
      ped.add(dev);
      for (var k = 0; k < 3; k++) {
        var ring = new T.Mesh(
          new T.RingGeometry(0.3, 0.34, 40),
          new T.MeshBasicMaterial({
            color: 0xf1ac35, transparent: true, opacity: 0.32,
            side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending
          })
        );
        ring.position.set(rx, 1.3, 49.6);
        ring.userData.phase = k / 3;
        ped.add(ring);
        S.rfidRings.push(ring);
      }
      W.box(0.06, 0.06, 0.06, M.cyan, rx, 1.3, 49.6, ped, false, false);
    });
    (function readerCables() {
      var paths = [];
      [66.0, 69.2].forEach(function (rx) {
        paths.push({ color: 0x8d3228, r: 0.012, pts: [
          [rx - 0.20, 0.94, 49.68], [rx - 0.22, 0.82, 49.64],
          [rx - 0.05, 0.66, 49.60], [rx - 0.05, 0.16, 49.60]] });
        paths.push({ color: 0x2c789a, r: 0.010, pts: [
          [rx - 0.13, 0.94, 49.66], [rx - 0.10, 0.80, 49.62],
          [rx + 0.05, 0.62, 49.58], [rx + 0.05, 0.16, 49.58]] });
      });
      W.tubeMesh(paths, { parent: ped, name: '读卡器线缆', step: 0.14, maxSeg: 12 });
    })();
    W.box(1.6, 0.02, 1.4, M.yellow, 67.6, 0.17, 49.9, ped, false, false);
    var groundSign = W.sign('RFID 刷卡区', 'TAP CARD  ·  AUTO DOOR', 1.9, 0.6,
      67.6, 0.19, 49.9, ped, 0, { bg: '#0c2b21', bar: '#39d98a' });
    groundSign.rotation.x = -Math.PI / 2;
    W.sign('RFID 125K 门禁通道', '刷卡 → 鉴权 → 自动开门 → 闸机放行 → 考勤登记',
      5.4, 1.0, 67.6, 5.0, 48.3, ped, 0, { bg: '#0d2a44', bar: '#39d98a' });
    W.anim(function (t) {
      (S.rfidRings || []).forEach(function (r) {
        var u = (t * 0.55 + r.userData.phase) % 1;
        var boost = S.rfidActive ? 1.55 : 1.0;
        r.scale.setScalar(0.55 + u * 2.3 * boost);
        r.material.opacity = (1 - u) * (S.rfidActive ? 0.72 : 0.24);
      });
    });

    /* ----- 钢结构：H 柱、桁架、檩条 ----- */
    var frame = W.group('钢结构', b);
    var truss = W.group('屋架', b);
    for (var x = -C.HW; x <= C.HW; x += 10) {
      [-C.HD, C.HD].forEach(function (z) {
        W.box(0.5, C.EAVE, 0.22, M.column, x, C.EAVE / 2, z, frame);
        W.box(0.22, C.EAVE, 0.62, M.column, x - 0.2, C.EAVE / 2, z, frame);
        W.box(0.22, C.EAVE, 0.62, M.column, x + 0.2, C.EAVE / 2, z, frame);
        W.box(1.2, 0.3, 1.0, M.steelDark, x, 0.15, z, frame, false, true);
      });
    }
    var rise = C.RIDGE - C.EAVE, slope = Math.atan(rise / C.HD), span = Math.sqrt(C.HD * C.HD + rise * rise);
    for (var tx = -75; tx <= 75; tx += 12.5) {
      [-1, 1].forEach(function (s) {
        var chord = W.box(0.24, 0.36, span, M.beam, tx, (C.EAVE + C.RIDGE) / 2, s * C.HD / 2, truss);
        chord.rotation.x = -s * slope;
        W.box(0.2, 0.2, C.HD - 0.5, M.beam, tx, C.EAVE - 0.2, s * C.HD / 2, truss, false, false);
        for (var k = 0; k < 11; k++) {
          var zz = s * (2 + k * 4.4);
          var hh = C.EAVE + rise * (1 - Math.abs(zz) / C.HD);
          W.box(0.13, hh - C.EAVE + 0.3, 0.13, M.beam, tx, (C.EAVE - 0.2 + hh) / 2, zz, truss, false, false);
        }
      });
      W.box(0.24, 0.3, 96, M.beam, tx, C.EAVE - 0.2, 0, truss, false, false);
    }
    for (var p = -44; p <= 44; p += 4) {
      var yy = C.EAVE + rise * (1 - Math.abs(p) / C.HD);
      W.box(160, 0.16, 0.16, M.steel, 0, yy - 0.25, p, truss, false, false);
    }

    /* ----- 屋顶（可隐藏） ----- */
    var roof = W.group('屋顶'); S.roofGroup = roof; b.add(roof);
    roof.add(truss);
    [-1, 1].forEach(function (s) {
      var panel = W.box(161, 0.22, span + 0.4, M.roof, 0, (C.EAVE + C.RIDGE) / 2, s * C.HD / 2, roof);
      panel.rotation.x = -s * slope;
      [-28, -14].forEach(function (zz) {
        var yy = C.EAVE + rise * (1 - Math.abs(zz) / C.HD);
        var sky = W.box(150, 0.06, 2.2, M.skylight, 0, yy + 0.16, s * zz, roof, false, false);
        sky.rotation.x = -s * slope;
      });
    });
    W.box(161, 0.3, 1.1, M.steelDark, 0, C.RIDGE + 0.1, 0, roof);
    for (var vx = -63; vx <= 63; vx += 18) {
      [-20, 20].forEach(function (vz) {
        var yy = C.EAVE + rise * (1 - Math.abs(vz) / C.HD) + 0.2;
        W.cyl(0.9, 0.9, 0.35, M.steel, vx, yy + 0.3, vz, roof, 16);
        W.cyl(1.05, 0.95, 0.42, M.steelDark, vx, yy + 0.6, vz, roof, 16);
        W.cyl(0.1, 0.1, 0.3, M.steel, vx, yy + 0.9, vz, roof, 8);
      });
    }
    [-13, -29].forEach(function (rz) {
      var ry = C.EAVE + rise * (1 - Math.abs(rz) / C.HD) + 1.0;
      for (var sx = -64; sx <= 64; sx += 8) {
        var sp = W.box(5.2, 0.08, 2.6, M.glassDark, sx, ry, rz, roof, false, false);
        sp.rotation.x = -slope;
        W.box(5.4, 0.06, 0.08, M.steel, sx, ry + 0.04, rz - 1.3, roof, false, false);
      }
    });

    /* ----- 南立面雨棚 ----- */
    var canopy = W.group('装卸雨棚', b);
    var cp = W.box(162, 0.22, 7.2, M.steelDark, 0, 7.0, 51.6, canopy, true, true);
    cp.rotation.x = -0.06;
    for (var cx2 = -78; cx2 <= 78; cx2 += 12) {
      W.box(0.22, 6.8, 0.22, M.column, cx2, 3.4, 54.4, canopy);
      W.box(0.22, 0.22, 7, M.beam, cx2, 6.9, 51.4, canopy);
    }
    for (var lx = -72; lx <= 72; lx += 8) {
      W.box(1.4, 0.12, 0.4, M.lamp, lx, 6.82, 51.2, canopy, false, false);
    }
    W.sign('智慧数字工厂', 'SMART FACTORY  ·  IoT DIGITAL TWIN  ·  V6.0', 26, 3.2,
      0, C.EAVE * 0.82, 48.3, b, 0, { bg: '#0c2336', bar: '#e08935' });

    scene.add(b);
  }

  /* ---------------- 东侧扩建：机房（DATA CENTER） ---------------- */
  function buildAnnex(scene) {
    var g = W.group('机房扩建');
    var A = W.ANNEX;
    var X0 = A.x0, X1 = A.x1, Z0 = A.z0, Z1 = A.z1, H = A.h;
    var cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2;
    var WX = X1 - X0, WZ = Z1 - Z0;

    W.box(WX + 0.8, 0.32, WZ + 0.8, M.concrete, cx, 0.16, cz, g, false, true);
    W.box(WX - 0.5, 0.34, WZ - 0.5, M.raisedFloor, cx, 0.2, cz, g, false, true);

    W.box(WX + 0.5, H, 0.26, M.wallInner, cx, H / 2, Z0, g, true, true);
    W.box(WX + 0.5, H, 0.26, M.wallInner, cx, H / 2, Z1, g, true, true);
    W.box(0.26, 2.2, WZ, M.wallInner, X1, 1.1, cz, g, true, true);
    W.box(0.26, H - 6.6, WZ, M.wallInner, X1, 6.6 + (H - 6.6) / 2, cz, g, true, true);
    W.box(0.26, 4.4, WZ, M.glassDark, X1, 4.4, cz, g, false, true);
    for (var wz = Z0 + 2.4; wz < Z1; wz += 3.2) {
      W.box(0.36, 4.4, 0.16, M.steel, X1, 4.4, wz, g, false, false);
    }
    W.box(WX + 0.7, 0.3, WZ + 0.7, M.roof, cx, H + 0.15, cz, g, true, true);
    [[cx, Z0 - 0.2, WX + 0.8, 0.28], [cx, Z1 + 0.2, WX + 0.8, 0.28]].forEach(function (p) {
      W.box(p[2], 0.9, p[3], M.steelDark, p[0], H + 0.45, p[1], g, false, false);
    });
    [X0 - 0.2, X1 + 0.2].forEach(function (px) {
      W.box(0.28, 0.9, WZ + 0.8, M.steelDark, px, H + 0.45, cz, g, false, false);
    });
    W.box(0.4, 0.5, 5.6, M.steelDark, X0, 4.95, 6.5, g, false, false);
    W.sign('机房  DATA CENTER', 'M-01  ·  EDGE / CORE / UPS  ·  AUTHORIZED ONLY', 6.2, 0.9,
      X0 + 0.2, 5.7, 6.5, g, -Math.PI / 2, { bg: '#0d2237', bar: '#35c5f1' });
    W.box(0.16, H, WZ, M.wallOuter, X1 + 0.22, H / 2, cz, g, false, true);
    W.box(WX, H, 0.16, M.wallOuter, cx, H / 2, Z1 + 0.22, g, false, true);
    [[X0 + 6, 1.5], [X0 + 10, 1.5], [X0 + 14, 1.5]].forEach(function (p) {
      W.box(2.2, 1.2, 1.8, M.offWhite, p[0], H + 0.9, p[1], g, false, false);
      W.cyl(1.2, 1.2, 0.1, M.steelDark, p[0], H + 1.55, p[1], g, 16, false);
    });
    scene.add(g);
  }

  /* ---------------- 园区附属设施 ---------------- */
  function buildCampus(scene) {
    var g = W.group('园区');

    // 围栏
    var posts = [], rails = [];
    function fence(x0, z0, x1, z1) {
      var len = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(len / 3);
      var ang = Math.atan2(x1 - x0, z1 - z0);
      for (var i = 0; i <= n; i++) {
        var px = x0 + (x1 - x0) * i / n, pz = z0 + (z1 - z0) * i / n;
        posts.push([px, pz]);
        if (i < n) rails.push([x0 + (x1 - x0) * (i + 0.5) / n, z0 + (z1 - z0) * (i + 0.5) / n, ang]);
      }
    }
    fence(-159, -109, -24, -109); fence(24, -109, 159, -109);
    fence(-159, -109, -159, 109); fence(159, -109, 159, 109);
    fence(-159, 109, -24, 109); fence(24, 109, 159, 109);
    var pm = new T.InstancedMesh(W.geo.box(0.16, 2.5, 0.16), M.steelDark, posts.length);
    var mtx = new T.Matrix4();
    posts.forEach(function (p, i) { mtx.makeTranslation(p[0], 1.25, p[1]); pm.setMatrixAt(i, mtx); });
    pm.castShadow = true; pm.frustumCulled = false; g.add(pm);
    var rm = new T.InstancedMesh(W.geo.box(0.08, 0.09, 3.05), M.steel, rails.length * 2);
    rails.forEach(function (r, i) {
      [-0.5, -1.9].forEach(function (yy, k) {
        mtx.compose(new T.Vector3(r[0], 1.25 + yy, r[1]),
          new T.Quaternion().setFromEuler(new T.Euler(0, r[2], 0)), new T.Vector3(1, 1, 1));
        rm.setMatrixAt(i * 2 + k, mtx);
      });
    });
    rm.frustumCulled = false; g.add(rm);

    // 门卫室 + 园区道闸
    var guard = W.group('门卫室', g);
    guard.position.set(20, 0, 100);
    W.box(9, 3.4, 6, M.offWhite, 0, 1.7, 0, guard);
    W.box(9.4, 0.35, 6.4, M.steelDark, 0, 3.5, 0, guard);
    W.box(5.6, 1.8, 0.1, M.glassDark, 0, 1.9, 3.02, guard, false, false);
    W.box(1.2, 2.1, 0.12, M.dark, -3.2, 1.05, 3.06, guard, false, false);
    W.sign('门卫 / SECURITY', '24H  ·  ANPR  ·  ACCESS', 4.4, 1.0, 0, 3.0, 3.1, guard, 0, { bg: '#0b2a45' });
    W.box(0.8, 1.2, 0.8, M.offWhite, -12, 0.6, 101, g);
    W.cyl(0.16, 0.16, 1.3, M.steel, -12, 0.65, 101, g, 10);
    var arm = W.box(11, 0.16, 0.16, M.white, -6.7, 1.35, 101, g, false, false);
    arm.material = new T.MeshStandardMaterial({ color: 0xe6e8e4, roughness: 0.55 });
    W.box(0.16, 0.16, 0.16, M.red, -12.2, 1.35, 101, g, false, false);
    W.box(0.16, 0.16, 0.16, M.red, -1.2, 1.35, 101, g, false, false);
    W.anim(function (t) {
      var phase = (t * 0.11) % 1;
      var up = (phase > 0.30 && phase < 0.68) ? 1 : 0;
      arm.rotation.z = THREE.MathUtils.lerp(arm.rotation.z, up ? -1.15 : 0, 0.06);
    });

    // 路灯 & 高杆灯（接入 S.nightLights 实现夜间照明）
    function addNightGlow(x, y, z, scale, color, baseInt, range) {
      var spr = new T.Sprite(new T.SpriteMaterial({
        map: W.glowTexture, color: color || 0xffe4b8, transparent: true, opacity: 0.0,
        blending: T.AdditiveBlending, depthWrite: false
      }));
      spr.position.set(x, y, z);
      spr.scale.set(scale, scale, 1);
      spr.visible = false;
      g.add(spr);
      var pt = null;
      if (baseInt > 0) {
        pt = new T.PointLight(color || 0xffe4b8, 0.0, range || 160, 1.4);
        pt.position.set(x, y - 0.5, z);
        pt.visible = true;
        g.add(pt);
      }
      S.nightLights.push({ sprite: spr, light: pt, base: baseInt });
    }

    function streetLight(x, z, h, rotate, withPoint) {
      var L = W.group('路灯', g);
      L.position.set(x, 0, z);
      L.rotation.y = rotate || 0;
      W.cyl(0.13, 0.19, h, M.steelDark, 0, h / 2, 0, L, 10);
      W.box(2.2, 0.14, 0.18, M.steelDark, 1.05, h, 0, L, false, false);
      W.box(1.5, 0.16, 0.42, M.lamp, 1.9, h - 0.16, 0, L, false, false);
      W.box(1.7, 0.1, 0.55, M.steelDark, 1.9, h + 0.04, 0, L, false, false);
      var wx = x + Math.cos(rotate || 0) * 1.9;
      var wz = z - Math.sin(rotate || 0) * 1.9;
      addNightGlow(wx, h - 0.4, wz, 5.5, 0xffe6bd, withPoint ? 0.85 : 0, 38);
    }
    for (var slx = -128; slx <= 128; slx += 32) { streetLight(slx, 96, 9, 0, false); }
    [-154, 154].forEach(function (x) {
      [-80, -45, -10, 25, 60].forEach(function (z) {
        streetLight(x, z, 9, x > 0 ? Math.PI / 2 : -Math.PI / 2, false);
      });
    });
    [[-140, 30], [140, 30], [-140, -60], [140, -60]].forEach(function (p, idx) {
      var P = W.group('高杆灯', g); P.position.set(p[0], 0, p[1]);
      W.cyl(0.32, 0.5, 18, M.steel, 0, 9, 0, P, 12);
      W.box(4.2, 0.3, 1.2, M.steelDark, 0, 18.1, 0, P);
      [-1.5, 0, 1.5].forEach(function (dx) { W.box(1.1, 0.2, 0.8, M.lamp, dx, 17.9, 0, P, false, false); });
      addNightGlow(p[0], 17.4, p[1], 11, 0xfff0d6, (idx === 0 || idx === 3) ? 1.4 : 0, 160);
    });

    // 自然多层次乔木冠层 + 混凝土树池（取代 4 球糖葫芦）
    var treeData = [];
    function tree(x, z, s) { treeData.push([x, z, s]); }
    function buildTrees() {
      var trunkMat = new T.MeshStandardMaterial({ color: 0x2c2015, roughness: 0.94 });
      var crownMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.0 });
      var curbMat = M.curb;
      var tm = new T.InstancedMesh(new T.CylinderGeometry(0.18, 0.30, 3.6, 8), trunkMat, treeData.length);
      var bm = new T.InstancedMesh(new T.CylinderGeometry(1.1, 1.2, 0.24, 10), curbMat, treeData.length);
      var cm = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), crownMat, treeData.length * 6);
      var mtx2 = new T.Matrix4(), q2 = new T.Quaternion(), e2 = new T.Euler(), v2 = new T.Vector3(), sv2 = new T.Vector3();
      var greens = [0x364f2c, 0x445e36, 0x2c4224, 0x536b42, 0x3b5430, 0x48623a];
      var blobs = [
        [0.0, 4.4, 0.0, 2.1, 1.55, 2.0],
        [-1.1, 3.8, 0.7, 1.55, 1.2, 1.5],
        [1.15, 3.9, -0.65, 1.5, 1.25, 1.45],
        [-0.5, 4.9, -0.9, 1.35, 1.1, 1.4],
        [0.7, 5.1, 0.8, 1.3, 1.05, 1.3],
        [0.0, 5.7, 0.0, 1.25, 0.95, 1.2]
      ];
      treeData.forEach(function (d, i) {
        var s = d[2];
        var rotY = (i * 1.37) % 6.28;
        e2.set(0, rotY, 0);
        q2.setFromEuler(e2);
        v2.set(d[0], 1.8 * s, d[1]); sv2.set(s, s, s);
        mtx2.compose(v2, q2, sv2); tm.setMatrixAt(i, mtx2);
        v2.set(d[0], 0.12, d[1]); sv2.set(Math.min(1.3, s), 1, Math.min(1.3, s));
        mtx2.compose(v2, q2, sv2); bm.setMatrixAt(i, mtx2);

        blobs.forEach(function (b, k) {
          var ox = b[0] * Math.cos(rotY) - b[2] * Math.sin(rotY);
          var oz = b[0] * Math.sin(rotY) + b[2] * Math.cos(rotY);
          v2.set(d[0] + ox * s, b[1] * s, d[1] + oz * s);
          sv2.set(b[3] * s, b[4] * s, b[5] * s);
          e2.set(k * 0.4, rotY + k, k * 0.25);
          q2.setFromEuler(e2);
          mtx2.compose(v2, q2, sv2);
          cm.setMatrixAt(i * 6 + k, mtx2);
          cm.setColorAt(i * 6 + k, new T.Color(greens[(i + k) % greens.length]).convertSRGBToLinear().multiplyScalar(0.8));
        });
      });
      tm.instanceMatrix.needsUpdate = true;
      bm.instanceMatrix.needsUpdate = true;
      cm.instanceMatrix.needsUpdate = true;
      if (cm.instanceColor) cm.instanceColor.needsUpdate = true;
      tm.castShadow = true; cm.castShadow = true;
      tm.frustumCulled = false; bm.frustumCulled = false; cm.frustumCulled = false;
      g.add(bm); g.add(tm); g.add(cm);
    }

    var ti2;
    for (ti2 = 0; ti2 < 18; ti2++) tree(W.rr(-130, 130), W.rr(-104, -64), W.rr(0.9, 1.45));
    for (ti2 = 0; ti2 < 14; ti2++) {
      var tx2 = W.rr(-150, 150);
      if (Math.abs(tx2) < 30) { ti2--; continue; }
      tree(tx2, W.rr(64, 92), W.rr(0.85, 1.4));
    }
    for (ti2 = 0; ti2 < 8; ti2++) tree(W.rr(-152, -146), W.rr(-100, 100), W.rr(0.85, 1.4));
    for (ti2 = 0; ti2 < 8; ti2++) tree(W.rr(146, 152), (ti2 % 2 === 0) ? W.rr(-100, -46) : W.rr(16, 100), W.rr(0.85, 1.4));

    var bushMat = new T.MeshStandardMaterial({ color: 0x203a1c, roughness: 0.94 });
    var bushes = new T.InstancedMesh(new T.IcosahedronGeometry(0.95, 1), bushMat, 120);
    for (var bi = 0; bi < 120; bi++) {
      var bx, bz, zone = bi % 3;
      if (zone === 0) {
        bx = (bi % 6 < 3 ? -1 : 1) * W.rr(27, 31); bz = W.rr(58, 98);
      } else if (zone === 1) {
        bx = (bi % 2 ? 1 : -1) * W.rr(30, 150); bz = W.rr(104.5, 107);
      } else {
        bx = (bi % 2 ? 1 : -1) * W.rr(154, 156.5); bz = W.rr(-100, 100);
      }
      mtx.compose(new T.Vector3(bx, 0.5, bz), new T.Quaternion().setFromEuler(new T.Euler(0, bi * 0.7, 0)), new T.Vector3(1.1, W.rr(0.55, 0.85), 0.95));
      bushes.setMatrixAt(bi, mtx);
    }
    bushes.castShadow = true; bushes.frustumCulled = false; g.add(bushes);

    // 集装箱堆场
    var cy = W.group('集装箱堆场', g);
    var layouts = [
      [116, -34, 0, 0], [130, -34, 0, 1], [144, -34, 0, 2],
      [116, -20, 0, 1], [130, -20, 0, 2],
      [116, -34, 2.6, 1], [130, -34, 2.6, 0],
      [116, 4, 0, 2], [130, 4, 0, 0], [144, 4, 0, 1]
    ];
    layouts.forEach(function (L) {
      W.box(11.6, 2.6, 2.45, [M.container, M.container2, M.container3][L[3]], L[0], 1.3 + L[2], L[1], cy);
      W.box(11.6, 0.05, 2.45, M.steelDark, L[0], 2.62 + L[2], L[1], cy, false, false);
    });
    W.sign('集装箱堆场 / CONTAINER YARD', 'OUTBOUND BUFFER  ·  40HC', 8, 1.3, 130, 3.6, -38, cy, 0, { bg: '#10283d' });

    // 员工停车场比例化汽车
    function car(x, z, color, rot) {
      var C = W.group('小汽车', g);
      C.position.set(x, 0, z);
      C.rotation.y = rot || 0;
      var body = new T.MeshStandardMaterial({ color: color, roughness: 0.28, metalness: 0.55, envMapIntensity: 1.25 });
      // 下车身 + 前引擎盖 + 后备箱
      W.box(4.35, 0.62, 1.84, body, 0, 0.62, 0, C);
      W.box(1.35, 0.16, 1.78, body, 1.4, 0.96, 0, C);
      // 倾斜座舱玻璃罩
      W.box(2.15, 0.58, 1.58, M.glassDark, -0.25, 1.2, 0, C);
      W.box(1.75, 0.06, 1.56, body, -0.28, 1.5, 0, C, false, false);
      // 保险杠 & 进气格栅
      W.box(0.14, 0.26, 1.82, M.dark, 2.18, 0.45, 0, C, false, false);
      W.box(0.14, 0.24, 1.82, M.dark, -2.18, 0.45, 0, C, false, false);
      W.box(0.06, 0.24, 0.92, M.steelDark, 2.2, 0.66, 0, C, false, false);
      // 四轮 + 合金轮毂
      [[-1.35, -0.92], [1.35, -0.92], [-1.35, 0.92], [1.35, 0.92]].forEach(function (w) {
        var wheel = W.cyl(0.36, 0.36, 0.22, M.rubber, w[0], 0.36, w[1], C, 14);
        wheel.rotation.x = Math.PI / 2;
        var hub = W.cyl(0.20, 0.20, 0.24, M.steel, w[0], 0.36, w[1], C, 10, false);
        hub.rotation.x = Math.PI / 2;
      });
      [-0.65, 0.65].forEach(function (lz) {
        W.box(0.08, 0.14, 0.34, M.taillight, -2.19, 0.72, lz, C, false, false);
        W.box(0.08, 0.14, 0.34, M.headlight, 2.19, 0.72, lz, C, false, false);
      });
      W.contactShadow(4.8, 2.3, 0, 0, C);
    }
    [[-136, -30], [-129, -30], [-122, -30], [-136, -42], [-129, -42]].forEach(function (p, i) {
      car(p[0], p[1], [0x26445f, 0xcfd6db, 0x798288, 0x2d4436, 0x913b32][i], Math.PI / 2);
    });

    /* ----- 五网融合天线塔 ----- */
    var tower = W.group('通信塔', g);
    tower.position.set(-95, 0, -56);
    for (var ty = 1; ty < 22; ty += 4) {
      W.box(0.16, 4, 0.16, M.steel, 0, ty + 2, 0, tower, false, false);
      W.box(2.2, 0.1, 0.1, M.steel, 0, ty + 2, 0, tower, false, false);
      W.box(0.1, 0.1, 2.2, M.steel, 0, ty + 2, 0, tower, false, false);
    }
    W.box(0.6, 1.2, 0.6, M.offWhite, 0, 25.0, 0, tower);
    W.cyl(0.05, 0.05, 4, M.steel, 0, 28, 0, tower, 8, false);
    W.sphere(0.22, M.redLed, 0, 30.1, 0, tower, 8);
    W.box(3.2, 1.6, 3.2, M.concrete, 0, 0.8, 0, tower, false, true);

    // 远景外围林带
    for (var ti = 0; ti < 34; ti++) {
      tree(-270 + ti * 16 + W.rr(-3, 3), -145 + W.rr(-8, 8), W.rr(1.1, 1.65));
    }
    buildTrees();

    // 旗杆
    [[-16, 102], [-11, 102], [-6, 102]].forEach(function (p, i) {
      W.cyl(0.07, 0.09, 12, M.steel, p[0], 6, p[1], g, 8);
      var fm = new T.MeshStandardMaterial({ color: [0xb84632, 0x265e94, 0x2c98be][i], side: T.DoubleSide, roughness: 0.8 });
      var flag = W.box(2.2, 1.3, 0.03, fm, p[0] + 1.15, 10.9, p[1], g, false, false);
      W.anim(function (t) { flag.rotation.y = Math.sin(t * 1.6 + i) * 0.22; });
    });

    // 主入口大型标识牌
    W.box(14, 5.4, 0.6, M.steelDark, 0, 2.7, 104, g, false, true);
    W.sign('智慧数字工厂  ·  IoT HUB', '111 TYPES / 304 DEVICES  ·  FIVE-NET FUSION  ·  V6.0',
      13.6, 3.4, 0, 4.2, 104.4, g, 0, { bg: '#0c2336', bar: '#e08935' });
    W.sign('FACTORY DIGITAL TWIN', 'REAL-TIME MONITORING  /  EDGE AUTONOMY',
      13.6, 1.4, 0, 1.6, 104.4, g, 0, { bg: '#0d2237' });

    scene.add(g);
  }

  W.buildEnvironment = function (scene) {
    buildHorizon(scene);
    buildGround(scene);
    buildShell(scene);
    buildAnnex(scene);
    buildCampus(scene);
  };
})(WH);
