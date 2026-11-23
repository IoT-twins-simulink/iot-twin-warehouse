/* ============================================================
 * ES Module 化改造：保留原 IIFE 结构，THREE / WH 命名空间改为显式 import。
 * 依赖顺序由 src/engine/start.js 统一保证。
 * ============================================================ */
import * as THREE from 'three';
import { WH } from './namespace.js';
/* ============================================================
 * interior.js — 160×96m 数字工厂 · 完整生产布局（八大功能区）
 *
 *   P 生产区      x -76..-18, z -44..-10  两条自动化产线 + 机械臂 + 安全围栏
 *   Q 质检包装区  x -76..-18, z  -4..28   质检台 + 视觉检测 + 包装台
 *   A 立体仓储区  x -12..30,  z -44..-2   7 排 4 层货架 + 环境感知
 *   B 冷链区      x  36..72,  z -44..-16  封闭冷库（平移门联动）
 *   F 安防消防区  x  36..72,  z -10..6    烟感/火焰/声光联动
 *   E 办公区      x  36..72,  z  10..38   玻璃隔断办公室 + 工位
 *   C 分拣物流区  x -76..28,  z  32..44   输送线 + RFID 龙门 + 暂存
 *   D 门禁人员区  x  34..72,  z  38..47.5 闸机 / 考勤屏 / 红外对射
 *
 * 物流通道：东西主通道 z∈[29,32]；南北通道 x∈[-16,-12] 与 x∈[31,36]。
 * 设备一律用 W.DEV.create：深色机壳 + 实景图标卡片（贴图来自 src/sprites.js）。
 * 独立安装的设备（立杆 / 顶棚 / 台面）也在本文件补上电源线与信号线。
 * ============================================================ */
(function (W) {
  'use strict';
  var T = THREE, M = W.mat, S = W.state, D = W.DEV;
  var EAVE = (W.CFG && W.CFG.EAVE) || 16;
  var LIGHT_Y = EAVE - 1.9, PIPE_Y = EAVE - 2.7;

  var C_PWR = 0xa03b2c, C_SIG = 0x2f86ad;

  /* 单台独立设备的走线：从设备底部沿 c 点（立柱 / 台背）落到地面
   * p = [x,y,z] 设备底部中心；c = [cx,cz] 落线基准；floorY 落地高度 */
  function wireDown(p, c, floorY) {
    var f = floorY === undefined ? 0.05 : floorY;
    return [
      { color: C_PWR, r: 0.012, pts: [
        [p[0] - 0.055, p[1] + 0.02, p[2] + 0.04],
        [p[0] - 0.075, p[1] - 0.16, p[2] + 0.02],
        [c[0] - 0.045, p[1] - 0.42, c[1] + 0.03],
        [c[0] - 0.045, f + 0.35, c[1] + 0.03],
        [c[0] - 0.045, f, c[1] + 0.03]] },
      { color: C_SIG, r: 0.010, pts: [
        [p[0] + 0.055, p[1] + 0.02, p[2] + 0.04],
        [p[0] + 0.075, p[1] - 0.13, p[2] + 0.01],
        [c[0] + 0.045, p[1] - 0.46, c[1] + 0.02],
        [c[0] + 0.045, f + 0.3, c[1] + 0.02],
        [c[0] + 0.045, f, c[1] + 0.02]] }
    ];
  }

  /* 顶棚/台面设备的短接线：设备顶部上行到吊点 */
  function wireUp(p, len) {
    var L = len === undefined ? 0.9 : len;
    return [
      { color: C_PWR, r: 0.011, pts: [
        [p[0] - 0.05, p[1], p[2]], [p[0] - 0.07, p[1] + L * 0.45, p[2] - 0.04],
        [p[0] - 0.07, p[1] + L, p[2] - 0.06]] },
      { color: C_SIG, r: 0.009, pts: [
        [p[0] + 0.05, p[1], p[2]], [p[0] + 0.07, p[1] + L * 0.5, p[2] - 0.03],
        [p[0] + 0.07, p[1] + L, p[2] - 0.05]] }
    ];
  }

  /* 墙装设备：cx/cy/cz = 设备中心，ry = 朝向（0 朝 +Z，PI 朝 -Z，±PI/2 朝 ±X）
   * 尺寸按安装件走（0.26×0.32×0.10），不再是展柜陈列的大面板。 */
  function mount(parent, name, cx, cy, cz, opt) {
    opt = opt || {};
    var s = opt.s || 1;
    var w = 0.26 * s, h = 0.32 * s, d = 0.10 * s;
    var dev = D.create(name, { w: w, h: h, d: d, noHalo: !!opt.noHalo });
    dev.position.set(cx, cy - h / 2, cz);
    dev.rotation.y = opt.ry || 0;
    if (opt.rx) dev.rotation.x = opt.rx;
    parent.add(dev);
    return dev;
  }

  /* 设备底部两根线（电源 / 信号）沿线槽方向垂落到 trayY */
  function dropTo(list, cx, cy, cz, ry, trayY) {
    var nx = Math.sin(ry || 0), nz = Math.cos(ry || 0);
    var px = cx + nx * 0.06, pz = cz + nz * 0.06;
    var tx = Math.cos(ry || 0) * 0.032, tz = -Math.sin(ry || 0) * 0.032;
    var top = cy - 0.17;
    list.push({ color: C_PWR, r: 0.008, pts: [
      [px - tx, top, pz - tz], [px - tx * 1.4, (top + trayY) / 2, pz - tz * 1.4], [px - tx * 1.2, trayY, pz - tz * 1.2]] });
    list.push({ color: C_SIG, r: 0.007, pts: [
      [px + tx, top, pz + tz], [px + tx * 1.4, (top + trayY) / 2, pz + tz * 1.4], [px + tx * 1.2, trayY, pz + tz * 1.2]] });
  }

  function inst(geo, mat, list, parent, shadow) {
    if (!list.length) return null;
    var im = new T.InstancedMesh(geo, mat, list.length);
    var m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), sv = new T.Vector3();
    list.forEach(function (it, i) {
      var r = it.r || [0, 0, 0], s = it.s || [1, 1, 1];
      e.set(r[0], r[1], r[2]); q.setFromEuler(e);
      v.set(it.p[0], it.p[1], it.p[2]); sv.set(s[0], s[1], s[2]);
      m.compose(v, q, sv); im.setMatrixAt(i, m);
      if (it.c !== undefined) im.setColorAt(i, new T.Color(it.c));
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.frustumCulled = false;
    im.castShadow = shadow !== false; im.receiveShadow = true;
    if (parent) parent.add(im);
    return im;
  }

  /* ---------------- 地坪与分区标线 ---------------- */
  function buildFloor(scene) {
    var g = W.group('库内地坪');
    var f = W.plane(160, 96, M.floor, 0, 0.02, 0, g);
    f.castShadow = false; f.receiveShadow = true;
    var mk = W.plane(160, 96, M.floorMark, 0, 0.05, 0, g);
    mk.castShadow = false; mk.receiveShadow = false;
    // 四周踢脚
    W.box(160, 0.3, 0.2, M.concrete, 0, 0.15, -47.8, g, false, false);
    W.box(160, 0.3, 0.2, M.concrete, 0, 0.15, 47.8, g, false, false);
    W.box(0.2, 0.3, 96, M.concrete, -79.8, 0.15, 0, g, false, false);
    W.box(0.2, 0.3, 96, M.concrete, 79.8, 0.15, 0, g, false, false);
    // 通道边缘黄色标线：东西主通道 z∈[29,32]；南北通道 x∈[-16,-12] 与 x∈[31,36]
    var marks = [];
    [29, 32].forEach(function (z) {
      marks.push({ p: [-24, 0.045, z], s: [104, 1, 1] });   // 东西主通道（C 区北缘）
      marks.push({ p: [53, 0.045, z], s: [39, 1, 1] });     // 东段延续
    });
    [-16, -12, 31, 36].forEach(function (x) {
      marks.push({ p: [x, 0.045, -7.5], s: [1, 1, 73] });
    });
    inst(W.geo.box(0.16, 0.01, 0.16), M.yellow, marks, g, false);
    // 人行斑马线（跨越东西主通道 / 连向 D 区门禁）
    var zebra = [];
    [-14, 33.5].forEach(function (cx) {
      for (var z = 29.4; z <= 31.8; z += 0.6) zebra.push({ p: [cx, 0.05, z] });
    });
    for (var z2 = 33; z2 <= 37.2; z2 += 0.6) zebra.push({ p: [67.5, 0.05, z2] });
    inst(W.geo.box(2.4, 0.008, 0.32), M.offWhite, zebra, g, false);
    // A 区西边界 x=-12 矮护栏（不遮挡俯视，又划清边界）
    var rail = [];
    for (var z3 = -44; z3 <= -2; z3 += 2) rail.push({ p: [-12, 0.55, z3] });
    inst(W.geo.box(0.1, 1.1, 0.1), M.steel, rail, g, false);
    W.box(0.08, 0.08, 43, M.yellow, -12, 1.1, -23, g, false, false);
    scene.add(g);
  }

  /* ---------------- P 智能制造区：两条自动化产线 ---------------- */
  function buildZoneP(scene) {
    var g = W.group('P·智能制造区');
    var rollers = [], legs = [];
    var pCables = [];
    var machineSensors = ['光电旋转编码器', '转速传感器', '扭矩传感器', '位移传感器', '震动传感器'];
    [{ z: -34, dir: 1 }, { z: -20, dir: -1 }].forEach(function (L, li) {
      var zc = L.z;
      /* 输送带：钢架 + 滚筒 + 深色带面（x -70..-24，长 46m、宽 1.6） */
      W.box(46, 0.14, 1.7, M.steelDark, -47, 0.86, zc, g);
      W.box(46, 0.07, 1.45, M.rubber, -47, 0.98, zc, g, false);
      W.box(46, 0.08, 0.08, M.steel, -47, 1.05, zc - 0.82, g, false, false);
      W.box(46, 0.08, 0.08, M.steel, -47, 1.05, zc + 0.82, g, false, false);
      for (var rx = -69.2; rx <= -24.5; rx += 1.6) rollers.push({ p: [rx, 0.99, zc], r: [Math.PI / 2, 0, 0] });
      for (var lx = -70; lx <= -24; lx += 4) {
        legs.push({ p: [lx, 0.43, zc - 0.7] });
        legs.push({ p: [lx, 0.43, zc + 0.7] });
      }
      /* 带上 8 个纸箱循环移动：到端头回起点，两线反向 */
      var boxes = [];
      for (var p = 0; p < 8; p++) {
        var pm = new T.Mesh(W.geo.box(0.8, 0.6, 0.7), W.rnd() > 0.5 ? M.carton : M.cartonAlt);
        pm.position.set(-70 + p * 5.75, 1.32, zc); pm.castShadow = false;
        g.add(pm); boxes.push(pm);
      }
      W.anim(function (t) {
        boxes.forEach(function (bm, i) {
          var u = (t * 2.2 + i * 5.75) % 46;
          bm.position.x = L.dir > 0 ? -70 + u : -24 - u;
        });
      });
      /* 4 个工位机台（输送带北侧，间隔 10m） */
      for (var mi = 0; mi < 4; mi++) {
        var mx = -66 + mi * 10, mz = zc - 2.6;
        var mc = W.group('工位机台', g); mc.position.set(mx, 0, mz);
        W.box(3, 2.6, 2.2, M.blue, 0, 1.3, 0, mc);
        W.box(2.2, 1.0, 0.06, M.glassDark, 0, 1.5, 1.12, mc, false, false);   // 观察窗
        W.box(3.06, 0.28, 2.26, M.steelDark, 0, 2.5, 0, mc, false, false);    // 顶盖
        W.box(0.9, 0.5, 0.8, M.steelDark, 0, 0.42, 1.45, mc, false, false);   // 出料口
        W.cyl(0.03, 0.03, 0.7, M.steelDark, 1.2, 2.95, -0.8, mc, 6, false);   // 灯柱
        W.cyl(0.09, 0.09, 0.16, M.redLed, 1.2, 3.36, -0.8, mc, 8, false);
        W.cyl(0.09, 0.09, 0.16, M.amber, 1.2, 3.18, -0.8, mc, 8, false);
        W.cyl(0.09, 0.09, 0.16, M.greenLed, 1.2, 3.0, -0.8, mc, 8, false);
        // 状态监测传感器 mount 在机台侧面（s=0.9），dropTo 走线
        mount(g, machineSensors[(li * 4 + mi) % machineSensors.length], mx + 1.58, 1.5, mz, { ry: Math.PI / 2, s: 0.9 });
        dropTo(pCables, mx + 1.58, 1.5, mz, Math.PI / 2, 0.08);
      }
      /* 线中段机械臂：圆柱底座 + 大臂 + 小臂，缓慢摆动 ±0.4rad */
      var robot = W.group('机械臂', g); robot.position.set(-47, 0, zc + 2.4); robot.rotation.y = Math.PI;
      W.cyl(0.5, 0.62, 0.4, M.steelDark, 0, 0.2, 0, robot, 14);
      W.cyl(0.3, 0.36, 0.6, M.orange, 0, 0.7, 0, robot, 12);
      var shoulder = W.group('肩关节', robot); shoulder.position.set(0, 1.0, 0);
      W.box(0.4, 0.5, 0.4, M.orange, 0, 0, 0, shoulder);
      W.box(0.22, 1.6, 0.22, M.orange, 0, 0.85, 0, shoulder);
      var elbow = W.group('肘关节', shoulder); elbow.position.set(0, 1.65, 0);
      W.box(0.18, 1.2, 0.18, M.orange, 0, 0.5, 0, elbow);
      W.box(0.3, 0.24, 0.3, M.steelDark, 0, 1.14, 0, elbow, false, false);
      W.anim(function (t) {
        shoulder.rotation.y = Math.sin(t * 0.6 + li * 2) * 0.4;
        elbow.rotation.z = Math.sin(t * 0.45 + li) * 0.25;
      });
      /* 线边料架 2 组 */
      [-62, -30].forEach(function (kx) {
        var rack = W.group('线边料架', g); rack.position.set(kx, 0, zc + 2.7);
        [[-0.9, -0.5], [0.9, -0.5], [-0.9, 0.5], [0.9, 0.5]].forEach(function (pp) {
          W.box(0.08, 1.8, 0.08, M.steelDark, pp[0], 0.9, pp[1], rack, false, false);
        });
        W.box(2.0, 0.06, 1.1, M.steel, 0, 0.6, 0, rack, false, false);
        W.box(2.0, 0.06, 1.1, M.steel, 0, 1.4, 0, rack, false, false);
        W.box(0.8, 0.5, 0.7, M.carton, -0.4, 0.88, 0, rack, false, false);
        W.box(0.7, 0.4, 0.6, M.cartonAlt, 0.5, 1.64, 0, rack, false, false);
      });
    });
    inst(W.geo.cyl(0.08, 0.08, 1.5, 8), M.steel, rollers, g, false);
    inst(W.geo.box(0.12, 0.86, 0.12), M.steelDark, legs, g, false);
    /* 黄色安全围栏围绕两线（西侧 / 东侧各留 1 个出入口） */
    var fence = [];
    for (var fx = -72; fx <= -22; fx += 2) {
      fence.push({ p: [fx, 0.55, -36.5] });
      fence.push({ p: [fx, 0.55, -17.5] });
    }
    for (var fz = -36.5; fz <= -17.5; fz += 2) {
      if (fz < -28.6 || fz > -23.4) {
        fence.push({ p: [-72, 0.55, fz] });
        fence.push({ p: [-22, 0.55, fz] });
      }
    }
    inst(W.geo.box(0.08, 1.1, 0.08), M.yellow, fence, g, false);
    W.box(50, 0.07, 0.07, M.yellow, -47, 1.08, -36.5, g, false, false);
    W.box(50, 0.07, 0.07, M.yellow, -47, 1.08, -17.5, g, false, false);
    [-72, -22].forEach(function (fx2) {
      W.box(0.07, 0.07, 8, M.yellow, fx2, 1.08, -32.5, g, false, false);
      W.box(0.07, 0.07, 6, M.yellow, fx2, 1.08, -20.5, g, false, false);
    });
    W.sign('P 智能制造区  PRODUCTION', 'AUTOMATED LINE ×2  ·  ROBOT  ·  CONDITION MONITORING', 10, 1.3,
      -47, 5.0, -11, g, 0, { bg: '#2a1d08', bar: '#f0bb27' });
    W.tubeMesh(pCables, { parent: g, name: 'P区机台线缆', step: 0.12, maxSeg: 14 });
    scene.add(g);
  }

  /* ---------------- Q 质检包装区 ---------------- */
  function buildZoneQ(scene) {
    var g = W.group('Q·质检包装区');
    var qCables = [];
    /* 4 个质检台：白台面 + 视觉检测龙门小拱 + 发光小屏 */
    [-70, -58, -46, -34].forEach(function (tx) {
      var tb = W.group('质检台', g); tb.position.set(tx, 0, 8);
      W.box(2.4, 0.08, 1.1, M.white, 0, 0.9, 0, tb, false, true);
      [[-1.1, -0.45], [1.1, -0.45], [-1.1, 0.45], [1.1, 0.45]].forEach(function (pp) {
        W.box(0.08, 0.86, 0.08, M.steelDark, pp[0], 0.43, pp[1], tb, false, false);
      });
      // 视觉检测龙门小拱
      W.box(0.08, 0.9, 0.08, M.steelDark, -0.6, 1.39, -0.35, tb, false, false);
      W.box(0.08, 0.9, 0.08, M.steelDark, 0.6, 1.39, -0.35, tb, false, false);
      W.box(1.32, 0.1, 0.14, M.steelDark, 0, 1.88, -0.35, tb, false, false);
      W.box(0.5, 0.3, 0.04, M.cyan, 0, 1.68, -0.35, tb, false, false);   // 发光小屏
      // 台面设备：扫码枪 / 二维码 / 串口数码屏（wireDown 走线到地面）
      var d1 = D.create('扫码枪'); d1.position.set(-0.7, 0.95, 0.25); tb.add(d1);
      var d2 = D.create('二维码'); d2.position.set(0.1, 0.95, 0.3); tb.add(d2);
      var d3 = D.create('串口数码屏'); d3.position.set(0.75, 0.95, 0.25); tb.add(d3);
      qCables = qCables.concat(wireDown([tx - 0.7, 0.95, 8.25], [tx - 0.7, 7.42], 0.06));
      qCables = qCables.concat(wireDown([tx + 0.75, 0.95, 8.25], [tx + 0.75, 7.42], 0.06));
    });
    /* 2 个包装台 + 缠绕膜托盘堆 */
    [-66, -52].forEach(function (tx) {
      W.box(2.6, 0.1, 1.2, M.offWhite, tx, 0.88, 20, g);
      W.box(0.1, 0.86, 0.1, M.steelDark, tx - 1.15, 0.43, 19.5, g, false, false);
      W.box(0.1, 0.86, 0.1, M.steelDark, tx + 1.15, 0.43, 19.5, g, false, false);
      W.box(0.9, 0.35, 0.6, M.carton, tx - 0.5, 1.1, 20, g, false, false);
      [[2.6, 0], [2.6, 1.4], [4.4, 0.5]].forEach(function (pp, pi) {
        W.box(1.25, 0.14, 1.05, M.wood, tx + pp[0], 0.09, 20.4 + pp[1], g, false, false);
        W.box(1.15, 1.0 + pi * 0.12, 0.95, M.wrap, tx + pp[0], 0.66 + pi * 0.06, 20.4 + pp[1], g, false, false);
      });
    });
    W.sign('Q 质检包装区  QC & PACKING', 'VISION INSPECTION  ·  SEALING  ·  SCAN VERIFY', 9, 1.2,
      -47, 4.6, 26.5, g, 0, { bg: '#0c2b21', bar: '#39d98a' });
    W.tubeMesh(qCables, { parent: g, name: 'Q区台面线缆', step: 0.12, maxSeg: 14 });
    scene.add(g);
  }

  /* ---------------- A 立体仓储区：货架 + 储存环境感知 ---------------- */
  function buildZoneA(scene) {
    var g = W.group('A·立体仓储区');
    var posts = [], beams = [], pallets = [], feet = [], cartons = [], wraps = [];
    var cartonColors = [0xffffff, 0xe8d9c0, 0xc9d8df, 0xd9cfa8, 0xdfe6e9, 0xe5cdb0];
    var levels = [1.25, 3.15, 5.05, 6.95];
    var bayLen = 4.75, bayCount = 8, z0 = -42;

    for (var r = 0; r < 7; r++) {
      var cx = -9 + r * 6;
      for (var b = 0; b < bayCount; b++) {
        var zA = z0 + b * bayLen, zB = zA + bayLen, zc = zA + bayLen / 2;
        [zA, zB].forEach(function (zz) {
          [-0.62, 0.62].forEach(function (dx) { posts.push({ p: [cx + dx, 4.0, zz] }); });
        });
        levels.forEach(function (ly) {
          [-0.62, 0.62].forEach(function (dx) { beams.push({ p: [cx + dx, ly, zc] }); });
          [-1.15, 1.15].forEach(function (dz) {
            var pz = zc + dz;
            pallets.push({ p: [cx, ly + 0.16, pz] });
            for (var k = -1; k <= 1; k++) feet.push({ p: [cx + k * 0.45, ly + 0.045, pz] });
            if (W.rnd() <= 0.16) return;                 // 少量空库位，体现作业节奏
            if (W.rnd() > 0.78) {
              wraps.push({ p: [cx, ly + 0.95, pz], s: [1, W.rr(0.9, 1.25), 1] });
            } else {
              var n = W.rnd() > 0.55 ? 2 : 1;
              for (var c = 0; c < n; c++) {
                var sy = W.rr(0.62, 0.9), sx = W.rr(0.82, 1.02);
                cartons.push({
                  p: [cx + W.rr(-0.06, 0.06), ly + 0.23 + sy / 2 + c * (n === 2 ? 0.78 : 0), pz + W.rr(-0.05, 0.05)],
                  s: [sx, sy, W.rr(0.82, 0.98)], r: [0, W.rr(-0.06, 0.06), 0], c: W.pick(cartonColors)
                });
              }
            }
          });
        });
      }
    }
    inst(W.geo.box(0.14, 8, 0.14), M.orange, posts, g);
    inst(W.geo.box(0.1, 0.14, 4.65), M.rackBlue, beams, g);
    inst(W.geo.box(1.2, 0.14, 1.0), M.wood, pallets, g, false);
    inst(W.geo.box(0.16, 0.1, 1.0), M.wood, feet, g, false);
    inst(W.geo.box(1.0, 0.8, 1.0), M.carton, cartons, g, false);
    inst(W.geo.box(1.14, 1.45, 0.96), M.wrap, wraps, g, false);

    /* 每排端头传感立杆（z=-3.4）：2 台设备 + 库位牌 + wireDown */
    var envSensors = ['温湿度传感器', 'CO2浓度传感器(433MHz)', 'PM2.5传感器', '光照传感器(WiFi)',
      '震动传感器', '位移传感器', '气压传感器', '声音传感器', '激光测距传感器', '红外热感传感器',
      '角度传感器', '超声波液位传感器', 'PM10传感器', '光敏电阻传感器'];
    var aCables = [];
    for (var rr = 0; rr < 7; rr++) {
      var rx = -9 + rr * 6;
      var pole = W.group('货架端头传感', g); pole.position.set(rx, 0, -3.4);
      W.box(0.1, 2.1, 0.1, M.steelDark, 0, 1.05, 0, pole, false, false);
      var a = D.create(envSensors[rr * 2 % envSensors.length]); a.position.set(-0.28, 1.45, 0.12); pole.add(a);
      var b2 = D.create(envSensors[(rr * 2 + 1) % envSensors.length]); b2.position.set(0.28, 1.05, 0.12); pole.add(b2);
      aCables = aCables.concat(
        wireDown([rx - 0.28, 1.45, -3.28], [rx, -3.43]),
        wireDown([rx + 0.28, 1.05, -3.28], [rx, -3.43])
      );
      W.sign('A-' + String(rr + 1).padStart(2, '0') + ' 库位', 'AMBIENT / SENSOR NODE', 1.9, 0.6,
        0, 2.35, 0.1, pole, 0, { bg: '#0c2b21', bar: '#39d98a' });
    }
    /* 北墙 z=-47.5 高位环境传感器 5 台 + 线槽 + 落线 */
    var aCables2 = [];
    W.box(38, 0.10, 0.12, M.steelDark, 10, 2.72, -47.42, g, false, false);
    ['温湿度传感器(433MHz)', 'CO2浓度传感器(433MHz)', '温湿度传感器(WiFi)', 'PM2.5传感器', '光照传感器(NB-IoT)']
      .forEach(function (name, i) {
        var x = -6 + i * 8;
        mount(g, name, x, 3.3, -47.5, { ry: 0 });
        dropTo(aCables2, x, 3.3, -47.5, 0, 2.72);
      });
    aCables2.push({ color: C_PWR, r: 0.012, pts: [[10, 2.7, -47.4], [10, 1.5, -47.4], [10, 0.16, -47.4]] });
    aCables2.push({ color: C_SIG, r: 0.010, pts: [[10.08, 2.7, -47.4], [10.08, 1.4, -47.4], [10.08, 0.16, -47.4]] });
    /* x=-14 南北通道传感柱 4 根 */
    var aisleSensors = ['温湿度传感器', 'CO2浓度传感器(433MHz)', 'PM2.5传感器', '光照传感器(WiFi)',
      '震动传感器', '超声波液位传感器', '热偶传感器', '气压传感器'];
    [-36, -24, -12, 0].forEach(function (pz, i) {
      var pole2 = W.group('通道传感柱', g); pole2.position.set(-14, 0, pz);
      W.box(0.1, 2.2, 0.1, M.steelDark, 0, 1.1, 0, pole2, false, false);
      var a2 = D.create(aisleSensors[i * 2 % aisleSensors.length]); a2.position.set(0, 1.6, 0.12); pole2.add(a2);
      var b3 = D.create(aisleSensors[(i * 2 + 1) % aisleSensors.length]); b3.position.set(0, 1.05, 0.12); pole2.add(b3);
      aCables2 = aCables2.concat(
        wireDown([-14, 1.6, pz + 0.12], [-14, pz + 0.02]),
        wireDown([-14, 1.05, pz + 0.12], [-14, pz + 0.02])
      );
    });
    /* 货架端头火焰传感器（对着货架通道） */
    [-9, 27].forEach(function (fx) {
      mount(g, '火焰传感器', fx, 2.72, -2.1, { ry: Math.PI, s: 1.0 });
      aCables2 = aCables2.concat(wireDown([fx, 2.56, -2.2], [fx, -2.9], 0.06));
    });
    /* 环境状态看板：正对南向主通道 */
    W.sign('A 区 · 储存环境监测', 'TEMP 22.4℃   HUM 54%   CO2 420ppm   PM2.5 28μg/m³',
      6.4, 1.2, 9, 5.2, -0.8, g, 0, { bg: '#0c2b21', bar: '#39d98a' });
    /* 二维码 + 扫码枪复核点（ONE ITEM ONE CODE） */
    mount(g, '二维码', 8.55, 1.5, -2.2, { ry: Math.PI, s: 0.62 });
    mount(g, '扫码枪', 9.55, 1.42, -2.2, { ry: Math.PI, s: 0.9 });
    aCables2 = aCables2.concat(wireDown([9.6, 1.42, -2.28], [9.6, -3.0], 0.06));
    W.sign('扫码复核  SCAN & VERIFY', 'ONE ITEM ONE CODE · WMS 同步', 2.4, 0.62,
      12.2, 1.62, -1.6, g, 0, { bg: '#0c2b21', bar: '#39d98a' });
    W.tubeMesh(aCables.concat(aCables2), { parent: g, name: 'A区设备线缆', step: 0.12, maxSeg: 14 });
    scene.add(g);
  }

  /* ---------------- B 冷链区 ---------------- */
  function buildZoneB(scene) {
    var g = W.group('B·冷链区');
    var wall = M.wallCold;
    // 夹芯板封闭冷库 x 36..72 / z -44..-16（高 7.4）
    W.box(36, 7.4, 0.22, wall, 54, 3.7, -44, g);
    W.box(36, 7.4, 0.22, wall, 54, 3.7, -16, g);
    W.box(0.22, 7.4, 28, wall, 72, 3.7, -30, g);
    // 西墙 x=36：z=-30 开 3.6m 平移门洞
    W.box(0.22, 7.4, 12.2, wall, 36, 3.7, -37.9, g);
    W.box(0.22, 7.4, 12.2, wall, 36, 3.7, -22.1, g);
    W.box(0.22, 2.9, 3.6, wall, 36, 5.95, -30, g);
    for (var px = 37.5; px < 72; px += 2.5) {
      W.box(0.05, 7.3, 0.02, M.offWhite, px, 3.7, -15.87, g, false, false);
      W.box(0.05, 7.3, 0.02, M.offWhite, px, 3.7, -43.87, g, false, false);
    }
    // 冷库平移门（可开合，由状态机联动）
    var door = W.box(0.24, 4.4, 3.6, M.white, 36, 2.2, -30, g);
    S.coldDoor = door;
    W.box(0.34, 0.3, 5.2, M.steel, 36, 4.6, -30, g, false, false);
    W.box(0.34, 4.4, 0.14, M.steel, 36, 2.2, -32.1, g, false, false);
    W.box(0.34, 4.4, 0.14, M.steel, 36, 2.2, -27.9, g, false, false);
    W.box(0.2, 0.16, 0.9, M.steelDark, 35.85, 2.1, -27.2, g, false, false);
    W.sign('冷库门  COLD ROOM  2~8℃', 'R02 / R11  ·  TEMP CLOSED LOOP', 3.8, 0.82,
      35.84, 5.05, -30, g, -Math.PI / 2, { bg: '#123653', bar: '#7ee6ff' });
    W.screen('cold', 3.2, 1.8, 46, 3.4, -15.85, g, 0);
    W.sign('B 冷链仓储区  2~8℃', 'COLD CHAIN  ·  R02 / R11  ·  TEMP & HUMIDITY', 9.4, 1.25,
      58, 5.6, -15.85, g, 0, { bg: '#123653', bar: '#7ee6ff' });
    // 库内 2 排不锈钢货架 + 货物
    var posts = [], beams = [], goods = [];
    [44, 64].forEach(function (cx) {
      for (var b = 0; b < 4; b++) {
        var zz = -41 + b * 5;
        [-0.65, 0.65].forEach(function (dx) { posts.push({ p: [cx + dx, 2.8, zz] }); });
        for (var l = 0; l < 3; l++) {
          var ly = 1.2 + l * 1.9;
          [-0.65, 0.65].forEach(function (dx) { beams.push({ p: [cx + dx, ly, zz + 2.4] }); });
          goods.push({ p: [cx, ly + 0.55, zz + 2.4], s: [1, W.rr(0.8, 1.2), 1] });
        }
      }
    });
    inst(W.geo.box(0.12, 5.6, 0.12), M.steel, posts, g, false);
    inst(W.geo.box(0.1, 0.12, 4.8), M.rackBlue, beams, g, false);
    inst(W.geo.box(1.15, 1.0, 1.0), M.wrap, goods, g, false);
    // 冷库地坪：浅蓝灰耐磨地面 + 冷通道标线
    var coldFloorMat = new T.MeshStandardMaterial({ color: 0x8fa9b8, roughness: 0.82, metalness: 0.06 });
    W.plane(35.6, 27.6, coldFloorMat, 54, 0.036, -30, g).receiveShadow = true;
    [40.5, 67.5].forEach(function (lx) {
      W.box(1.9, 0.008, 26, M.yellow, lx, 0.045, -30, g, false, false);
    });
    // 通道中部货垛（整托暂存）
    [[54, -25], [54, -31], [54, -37]].forEach(function (p) {
      W.box(1.3, 0.14, 1.05, M.wood, p[0], 0.09, p[1], g, false, false);
      W.box(1.2, 1.1, 0.95, M.wrap, p[0], 0.72, p[1], g, false, false);
      W.box(0.95, 0.5, 0.8, M.carton, p[0], 1.55, p[1], g, false, false);
    });
    // 库内周转车
    [[50, -20, 0], [60, -40, 0.5]].forEach(function (p) {
      var cart = W.group('冷库周转车', g); cart.position.set(p[0], 0, p[1]); cart.rotation.y = p[2];
      W.box(1.1, 0.10, 0.7, M.steel, 0, 0.55, 0, cart);
      W.box(1.05, 0.5, 0.65, M.wrap, 0, 0.85, 0, cart);
      [[-0.45, -0.28], [0.45, -0.28], [-0.45, 0.28], [0.45, 0.28]].forEach(function (w2) {
        W.cyl(0.08, 0.08, 0.06, M.dark, w2[0], 0.08, w2[1], cart, 8, false).rotation.z = Math.PI / 2;
      });
    });
    // 冷风机 2 台（北墙）
    [46, 62].forEach(function (fx) {
      W.box(2.4, 1.3, 1.0, M.white, fx, 5.4, -43.3, g);
      for (var i = 0; i < 3; i++) {
        W.cyl(0.36, 0.36, 0.08, M.steelDark, fx - 0.32 + i * 0.32, 5.4, -42.75, g, 12, false).rotation.x = Math.PI / 2;
      }
    });
    /* 内墙传感器 5 台（北墙）+ 执行器 5 台（南墙内侧） */
    var bCables = [];
    W.box(32, 0.09, 0.10, M.steelDark, 54, 3.3, -43.75, g, false, false);
    [['温湿度传感器', 40], ['热偶传感器', 47], ['LoRa温湿度传感器', 54],
      ['CO2浓度传感器(433MHz)', 61], ['LoRa烟雾传感器', 68]].forEach(function (it) {
      mount(g, it[0], it[1], 3.6, -43.8, { ry: 0 });
      dropTo(bCables, it[1], 3.6, -43.8, 0, 3.3);
    });
    W.box(32, 0.09, 0.10, M.steelDark, 54, 3.1, -16.25, g, false, false);
    [['空调', 40], ['加热', 47], ['加湿器', 54], ['排风扇', 61], ['水帘', 68]].forEach(function (it) {
      mount(g, it[0], it[1], 4.2, -16.2, { ry: Math.PI, s: 1.15 });
      dropTo(bCables, it[1], 4.2, -16.2, Math.PI, 3.1);
    });
    // 库内温控屏
    W.screen('cold', 2.6, 1.5, 54, 2.65, -43.7, g, 0);
    // 门口：电磁锁 / 门磁 / 数码屏（贴门框外侧面）
    [['电磁锁', 2.2, -28.3], ['门磁报警器', 2.1, -31.7], ['串口数码屏', 1.55, -27.3]].forEach(function (it) {
      mount(g, it[0], 35.88, it[1], it[2], { ry: -Math.PI / 2, s: 0.85 });
      dropTo(bCables, 35.88, it[1], it[2], -Math.PI / 2, 0.9);
      bCables.push({ color: C_PWR, r: 0.009, pts: [[35.82, 0.9, it[2] + 0.05], [35.82, 0.5, it[2] + 0.05], [35.82, 0.12, it[2] + 0.05]] });
    });
    W.tubeMesh(bCables, { parent: g, name: 'B区冷库线缆', step: 0.1, maxSeg: 14 });
    scene.add(g);
  }

  /* ---------------- F 安防与消防联动区 ---------------- */
  function buildZoneF(scene) {
    var g = W.group('F·安防消防区');
    // 半高隔断：z=-10 一线 x 36..72、x=36 一线 z -10..6
    W.box(36, 2.2, 0.16, M.steelDark, 54, 1.1, -10, g, false, true);
    W.box(0.16, 2.2, 16, M.steelDark, 36, 1.1, -2, g, false, true);
    W.sign('F 安防与消防联动区', 'SECURITY  ·  R04 / R05 / R06  ·  SMOKE / FLAME / IR',
      9, 1.3, 54, 3.0, -9.9, g, 0, { bg: '#3a1414', bar: '#ff6257' });
    /* 烟雾 / 火焰传感器 6 台：厂房东墙 x=79.6 内侧高位（ry=-PI/2，dropTo 到线槽） */
    var fCables = [];
    var smokeNames = ['烟雾传感器', '烟雾传感器(433MHz)', '烟雾传感器(WiFi)', '烟雾传感器(NB-IoT)',
      '烟雾传感器(蓝牙)', 'LoRa烟雾传感器', '火焰传感器', '液化石油气传感器'];
    W.box(0.09, 0.09, 16, M.steelDark, 79.52, 3.9, -2, g, false, false);
    for (var si = 0; si < 6; si++) {
      var sz = -9 + si * 2.8;
      mount(g, smokeNames[si % smokeNames.length], 79.6, 4.42, sz, { ry: -Math.PI / 2 });
      dropTo(fCables, 79.6, 4.42, sz, -Math.PI / 2, 3.9);
    }
    // 隔断上的接近开关（低位安装）
    mount(g, '红外反射开关', 36.12, 1.35, -6, { ry: Math.PI / 2 });
    mount(g, '电容接近开关', 36.12, 1.35, -2, { ry: Math.PI / 2 });
    mount(g, '电感式接近开关', 36.12, 1.35, 2, { ry: Math.PI / 2 });
    W.tubeMesh(fCables, { parent: g, name: 'F区墙装线缆', step: 0.1, maxSeg: 14 });
    // 声光告警灯（周期性演示告警联动）
    var beacon = W.group('声光告警灯', g); beacon.position.set(54, 0, 7.5);
    [[0, M.redLed], [0.34, M.amber], [0.68, M.greenLed]].forEach(function (a) {
      W.cyl(0.24, 0.24, 0.32, a[1], 0, 2.4 + a[0], 0, beacon, 12, false);
    });
    W.cyl(0.06, 0.06, 2.2, M.steelDark, 0, 1.1, 0, beacon, 8, false);
    S.securityBeacon = beacon;
    W.anim(function (t) {
      var on = (t % 12) < 1.2;                 // 周期性演示告警联动
      beacon.children[0].visible = on;
      (S.securityBeams || []).forEach(function (b) { b.material.opacity = on ? 0.95 : 0.45; });
    });
    scene.add(g);
  }

  /* ---------------- E 综合办公区 ---------------- */
  function seatedWorker(x, z, rotY, shirtHex) {
    var g = W.group('坐姿员工');
    var shirt = new T.MeshStandardMaterial({ color: shirtHex, roughness: 0.9 });
    var trouser = new T.MeshStandardMaterial({ color: 0x2d3b48, roughness: 0.95 });
    var skin = M.skin, hair = new T.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.95 });
    // 椅子
    W.box(0.52, 0.09, 0.5, M.dark, 0, 0.46, 0, g, false, false);
    W.box(0.52, 0.62, 0.08, M.dark, 0, 0.78, 0.24, g, false, false);
    W.box(0.07, 0.42, 0.07, M.steelDark, 0, 0.23, 0, g, false, false);
    W.box(0.42, 0.05, 0.42, M.steelDark, 0, 0.05, 0, g, false, false);
    // 坐姿：大腿水平、小腿垂直
    W.box(0.46, 0.16, 0.46, trouser, 0, 0.55, -0.18, g, false, false);
    W.box(0.17, 0.4, 0.17, trouser, -0.14, 0.3, -0.36, g, false, false);
    W.box(0.17, 0.4, 0.17, trouser, 0.14, 0.3, -0.36, g, false, false);
    // 躯干 + 头 + 手臂伸向桌面
    W.box(0.44, 0.6, 0.28, shirt, 0, 1.02, 0.02, g, false, false);
    W.sphere(0.19, skin, 0, 1.47, -0.02, g, 10);
    W.sphere(0.2, hair, 0, 1.54, 0.01, g, 10).scale.set(1, 0.62, 1);
    W.box(0.12, 0.12, 0.46, skin, -0.23, 1.04, -0.24, g, false, false);
    W.box(0.12, 0.12, 0.46, skin, 0.23, 1.04, -0.24, g, false, false);
    g.position.set(x, 0, z); g.rotation.y = rotY || 0;
    return g;
  }

  function workstation(x, z, rotY, shirtHex) {
    var g = W.group('办公工位'); g.position.set(x, 0, z); g.rotation.y = rotY || 0;
    // 办公桌
    W.box(1.9, 0.09, 0.95, M.white, 0, 0.76, 0, g, false, true);
    [[-0.82, -0.38], [0.82, -0.38], [-0.82, 0.38], [0.82, 0.38]].forEach(function (p) {
      W.box(0.08, 0.72, 0.08, M.steelDark, p[0], 0.38, p[1], g, false, false);
    });
    W.box(1.8, 0.5, 0.06, M.offWhite, 0, 0.5, 0.42, g, false, false);  // 挡板
    // 显示器 + 屏幕（发光）
    W.box(0.72, 0.46, 0.05, M.dark, 0, 1.12, -0.18, g, false, false);
    W.box(0.66, 0.4, 0.01, new T.MeshStandardMaterial({
      color: 0x1a4f70, emissive: 0x1c6d96, emissiveIntensity: 0.85, roughness: 0.3
    }), 0, 1.12, -0.15, g, false, false);
    W.box(0.08, 0.24, 0.08, M.steelDark, 0, 0.88, -0.18, g, false, false);
    W.box(0.5, 0.02, 0.18, M.dark, 0, 0.82, 0.12, g, false, false);      // 键盘
    W.box(0.09, 0.04, 0.13, M.dark, 0.36, 0.83, 0.14, g, false, false);  // 鼠标
    W.box(0.28, 0.05, 0.2, M.carton, -0.62, 0.83, 0.1, g, false, false); // 文件
    W.cyl(0.045, 0.045, 0.12, M.white, 0.66, 0.86, -0.2, g, 10, false);  // 水杯
    g.add(seatedWorker(0, 0.72, 0, shirtHex));
    return g;
  }

  function buildZoneE(scene) {
    var g = W.group('E·综合办公区');
    /* 玻璃隔断围合 x 36..72 / z 10..38（高 3.1，留 2 个 2m 门洞） */
    W.box(0.1, 3.1, 12, M.glass, 36, 1.55, 16, g, false, false);    // 西墙北段（z 10..22）
    W.box(0.1, 3.1, 14, M.glass, 36, 1.55, 31, g, false, false);    // 西墙南段（z 24..38，留 z 22..24 门洞）
    W.box(10, 3.1, 0.1, M.glass, 41, 1.55, 10, g, false, false);    // 北墙西段（x 36..46）
    W.box(24, 3.1, 0.1, M.glass, 60, 1.55, 10, g, false, false);    // 北墙东段（x 48..72，留 x 46..48 门洞）
    W.box(36, 3.1, 0.1, M.glass, 54, 1.55, 38, g, false, false);    // 南墙
    // 顶部压条
    W.box(0.14, 0.1, 28, M.dark, 36, 3.14, 24, g, false, false);
    W.box(36, 0.1, 0.14, M.dark, 54, 3.14, 10, g, false, false);
    W.box(36, 0.1, 0.14, M.dark, 54, 3.14, 38, g, false, false);
    W.sign('E 综合办公区  OFFICE', 'MANAGEMENT  ·  SCHEDULING  ·  MES TERMINAL', 8.4, 1.2,
      54, 3.9, 10.16, g, 0, { bg: '#0d2237', bar: '#35c5f1' });
    /* 8 个工位：2 排 × 4 面对面 */
    var shirts = [0x2f6b9e, 0x8c4f9e, 0x3a8a5a, 0xb06a2c, 0x9e3a4a, 0x4a6ab0, 0x6a8a3a, 0x7a5a9e];
    [43, 51, 59, 67].forEach(function (wx, i) {
      g.add(workstation(wx, 16, 0, shirts[i]));
      g.add(workstation(wx, 19.2, Math.PI, shirts[i + 4]));
    });
    /* 会议桌 + 6 椅 */
    var mt = W.group('会议桌', g); mt.position.set(54, 0, 30);
    W.box(3.4, 0.08, 1.5, M.white, 0, 0.74, 0, mt, false, true);
    [[-1.5, -0.6], [1.5, -0.6], [-1.5, 0.6], [1.5, 0.6]].forEach(function (pp) {
      W.box(0.1, 0.72, 0.1, M.steelDark, pp[0], 0.37, pp[1], mt, false, false);
    });
    [-1.2, 0, 1.2].forEach(function (cx) {
      [-1.15, 1.15].forEach(function (cz) {
        var ch = W.group('会议椅', mt); ch.position.set(cx, 0, cz);
        if (cz > 0) ch.rotation.y = Math.PI;
        W.box(0.48, 0.08, 0.46, M.dark, 0, 0.46, 0, ch, false, false);
        W.box(0.48, 0.55, 0.07, M.dark, 0, 0.76, -0.22, ch, false, false);
        W.box(0.07, 0.44, 0.07, M.steelDark, 0, 0.22, 0, ch, false, false);
      });
    });
    /* 4 盆绿植 */
    [[38.6, 12], [70, 12], [38.6, 36], [70, 36]].forEach(function (p) {
      W.cyl(0.26, 0.2, 0.5, M.concrete, p[0], 0.25, p[1], g, 10, false);
      W.sphere(0.45, M.green, p[0], 0.95, p[1], g, 8).castShadow = false;
      W.sphere(0.3, M.green, p[0], 1.35, p[1], g, 8).castShadow = false;
    });
    scene.add(g);
  }

  /* ---------------- C 出入库与分拣区 ---------------- */
  function buildZoneC(scene) {
    var g = W.group('C·出入库与分拣');
    /* 输送线 x -70..22 / z=38（滚筒 + 立柱） */
    var conv = W.group('输送线', g);
    W.box(92, 0.16, 1.5, M.steelDark, -24, 0.9, 38, conv);
    W.box(92, 0.1, 0.1, M.steel, -24, 1.0, 37.3, conv, false, false);
    W.box(92, 0.1, 0.1, M.steel, -24, 1.0, 38.7, conv, false, false);
    var rollers = [], legs = [];
    for (var cx = -69; cx <= 21; cx += 2) rollers.push({ p: [cx, 1.0, 38], r: [Math.PI / 2, 0, 0] });
    for (var lx = -70; lx <= 22; lx += 4) {
      legs.push({ p: [lx, 0.45, 37.4] });
      legs.push({ p: [lx, 0.45, 38.6] });
    }
    inst(W.geo.cyl(0.09, 0.09, 1.4, 8), M.steel, rollers, conv, false);
    inst(W.geo.box(0.12, 0.85, 0.12), M.steelDark, legs, conv, false);
    /* 9 个包裹流动 */
    var parcels = [];
    for (var p = 0; p < 9; p++) {
      var pm = new T.Mesh(W.geo.box(1.0, 0.65, 0.9), W.rnd() > 0.5 ? M.carton : M.cartonAlt);
      pm.position.set(-70 + p * 10.2, 1.35, 38); pm.castShadow = false;
      conv.add(pm); parcels.push(pm);
    }
    W.anim(function (t) {
      parcels.forEach(function (pm2, i) { pm2.position.x = -70 + ((t * 2.6 + i * 10.2) % 92); });
    });
    // RFID 超高频龙门 x=-8（整托批量盘点）
    var gate = W.group('RFID龙门', g);
    [-1, 1].forEach(function (s) {
      W.box(0.3, 3.2, 0.3, M.steelDark, -8 + s * 1.4, 1.6, 38, gate);
      W.box(0.12, 2.2, 0.9, M.white, -8 + s * 1.25, 1.8, 38, gate, false, false);
    });
    W.box(3.2, 0.32, 0.32, M.steelDark, -8, 3.3, 38, gate);
    W.box(1.2, 0.16, 0.16, M.cyan, -8, 3.1, 38.2, gate, false, false);
    W.sign('RFID 18000 批量盘点', 'UHF GATE  /  PALLET LEVEL', 3.6, 0.8, -8, 3.9, 38.2, gate, 0, { bg: '#123653' });
    // 分拣工位 3 个（台面 + 屏 + 设备 wireDown）
    var cCables = [];
    [-60, -36, -12].forEach(function (wx) {
      W.box(2.6, 0.12, 1.3, M.offWhite, wx, 0.9, 42, g);
      W.box(0.12, 0.9, 0.12, M.steelDark, wx - 1.1, 0.45, 41.5, g, false, false);
      W.box(0.12, 0.9, 0.12, M.steelDark, wx + 1.1, 0.45, 41.5, g, false, false);
      W.box(0.7, 0.5, 0.08, M.glassDark, wx + 0.8, 1.25, 42, g, false, false);
      var d = D.create(W.pick(['RFID14443读写器', '扫码枪', '串口数码屏', 'RFID18000读写器']));
      d.position.set(wx - 0.7, 0.96, 42); g.add(d);
      cCables = cCables.concat(wireDown([wx - 0.7, 0.96, 42], [wx - 0.7, 41.4], 0.06));
    });
    W.tubeMesh(cCables, { parent: g, name: 'C区分拣线缆', step: 0.12, maxSeg: 14 });
    // 托盘暂存垛 7 处（偶数垛贴二维码）
    [[-70, 43.6], [-65, 43.6], [-52, 43.6], [-2, 43.6], [4, 43.6], [14, 43.6], [21, 43.6]].forEach(function (pp, pi) {
      var q = W.group('暂存托盘', g); q.position.set(pp[0], 0, pp[1]);
      W.box(1.3, 0.15, 1.1, M.wood, 0, 0.1, 0, q);
      W.box(1.2, 1.2, 1.0, W.rnd() > 0.5 ? M.wrap : M.carton, 0, 0.78, 0, q);
      if (pi % 2 === 0) mount(g, '二维码', pp[0] + 0.38, 1.42, pp[1] - 0.52, { ry: Math.PI, s: 0.6 });
    });
    // 大屏 + 区牌（挂南墙 z=46.6，朝北展示）
    W.screen('ops', 8, 2.7, -24, 7.2, 46.6, g, Math.PI);
    W.sign('C 出入库与分拣区', 'INBOUND · SORTING · OUTBOUND  /  ONE ITEM ONE CODE', 10, 1.4,
      2, 8.6, 46.6, g, Math.PI, { bg: '#0d2a44', bar: '#f0bb27' });
    scene.add(g);
  }

  /* ---------------- D 人员管理 / 门禁区 ---------------- */
  function buildZoneD(scene) {
    var g = W.group('D·人员管理与门禁');
    S.securityBeams = [];
    W.sign('D 人员管理系统', 'ATTENDANCE  ·  ACCESS CONTROL  ·  FACE ID', 8.4, 1.2,
      67, 3.9, 47.6, g, Math.PI, { bg: '#0d2a44', bar: '#35c5f1' });
    // 登记台 + 管理员（坐着）+ 台上 4 台 RFID 设备 + wireDown
    var reg = W.group('登记台', g); reg.position.set(70, 0, 42);
    W.box(2.2, 0.1, 1.0, M.white, 0, 0.78, 0, reg);
    W.box(0.7, 0.46, 0.05, M.dark, -0.4, 1.1, -0.2, reg, false, false);
    W.box(0.62, 0.38, 0.01, M.cyanDim, -0.4, 1.1, -0.17, reg, false, false);
    ['RFID 125K读写器', 'RFID125K卡片', 'RFID125K控制器', '串口数码屏'].forEach(function (name, i) {
      var d = D.create(name); d.position.set(-0.9 + i * 0.45, 0.84, 0.24); d.scale.setScalar(0.8); reg.add(d);
    });
    reg.add(seatedWorker(0, 0.75, Math.PI, 0x2f6b9e));
    var dCables = [];
    for (var di = 0; di < 4; di++) {
      dCables = dCables.concat(wireDown([70 - 0.9 + di * 0.45, 0.84, 42.24], [70 - 0.9 + di * 0.45, 41.55], 0.06));
    }
    W.tubeMesh(dCables, { parent: g, name: 'D区登记台线缆', step: 0.12, maxSeg: 14 });
    /* 三通道摆臂闸机 z=41.5（摆臂与指示灯交给状态机联动） */
    var tg = W.group('闸机组', g);
    S.gateArms = []; S.gateLeds = [];
    [62, 65.4, 68.8, 72.2].forEach(function (gx, i) {
      var cab = W.group('闸机', tg); cab.position.set(gx, 0, 41.5);
      W.box(0.34, 1.02, 1.5, M.steel, 0, 0.51, 0, cab);
      W.box(0.36, 0.06, 1.52, M.glassDark, 0, 1.05, 0, cab, false, false);
      var led = W.box(0.2, 0.1, 0.24, M.redLed, 0, 1.09, -0.55, cab, false, false);
      S.gateLeds.push(led);
      W.box(0.24, 0.04, 0.32, M.dark, 0, 1.09, 0.42, cab, false, false);
      W.box(0.14, 0.02, 0.2, M.cyan, 0, 1.115, 0.42, cab, false, false);
      if (i < 3) {
        [-1, 1].forEach(function (side) {
          var pivot = W.group('摆臂', tg);
          pivot.position.set(gx + side * 0.19, 0.72, 41.5);
          W.box(0.06, 0.62, 0.9, M.glass, 0, 0, side * 0.44, pivot, false, false);
          W.box(0.1, 0.66, 0.06, M.steelDark, 0, 0, side * 0.88, pivot, false, false);
          S.gateArms.push({ obj: pivot, side: side });
        });
      }
    });
    // RFID 读写器 mount 在闸机上方
    var pCables = [];
    [62, 68.8].forEach(function (gx) {
      mount(g, 'RFID 125K读写器', gx, 1.55, 40.62, { ry: 0, s: 0.85 });
      pCables.push({ color: C_PWR, r: 0.008, pts: [[gx + 0.06, 1.3, 41.0], [gx + 0.06, 0.6, 41.0], [gx + 0.06, 0.12, 41.0]] });
    });
    mount(g, '串口数码屏', 65.4, 1.5, 40.62, { ry: 0, s: 1.0 });
    mount(g, '数码管', 72.2, 1.5, 40.62, { ry: 0, s: 1.0 });
    W.tubeMesh(pCables, { parent: g, name: 'D区门禁线缆', step: 0.1, maxSeg: 12 });
    // 人脸识别立柱 2 根
    [[60.2, 45.2], [75.4, 45.2]].forEach(function (p) {
      W.cyl(0.09, 0.12, 1.5, M.steelDark, p[0], 0.75, p[1], g, 10);
      W.box(0.36, 0.52, 0.1, M.dark, p[0], 1.7, p[1], g, false, false);
      W.box(0.28, 0.4, 0.02, M.cyanDim, p[0], 1.7, p[1] - 0.06, g, false, false);
    });
    // 考勤大屏（挂东墙 x=79.55 / z=42，可由状态机刷新）
    (function () {
      var c = document.createElement('canvas'); c.width = 512; c.height = 288;
      var ctx = c.getContext('2d');
      var t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding;
      var mat = new T.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0x1d5c7a, emissiveIntensity: 0.7, side: T.DoubleSide });
      var m = new T.Mesh(W.geo.plane(4.6, 2.6), mat);
      m.position.set(79.55, 5.2, 42); m.rotation.y = -Math.PI / 2; g.add(m);
      S.updateAccessScreen = function (status, name) {
        ctx.fillStyle = '#071a2b'; ctx.fillRect(0, 0, 512, 288);
        ctx.strokeStyle = 'rgba(53,197,241,0.4)'; ctx.lineWidth = 2; ctx.strokeRect(8, 8, 496, 272);
        ctx.fillStyle = '#35c5f1'; ctx.font = 'bold 24px monospace';
        ctx.fillText('D  ATTENDANCE / ACCESS', 26, 46);
        ctx.font = 'bold 40px "Microsoft YaHei", sans-serif';
        ctx.fillStyle = status === 'GRANTED' ? '#45d6a0' : '#eaf5fb';
        ctx.fillText(status === 'GRANTED' ? '通行 · 已开门' : '请刷卡 / SCAN', 26, 106);
        ctx.font = '20px monospace'; ctx.fillStyle = '#8fb6cd';
        ctx.fillText('RFID 125K  /  ISO14443  /  2.4G RTLS', 28, 148);
        ctx.fillText(name || '等待员工刷卡…', 28, 186);
        ctx.fillStyle = status === 'GRANTED' ? '#45d6a0' : '#ffab2e';
        ctx.fillRect(28, 212, 456, 6);
        ctx.font = '18px monospace'; ctx.fillStyle = '#8fb6cd';
        ctx.fillText('R07 非法卡锁定   ·   电磁锁 / 蜂鸣器 联动', 28, 252);
        t.needsUpdate = true;
      };
      S.updateAccessScreen('IDLE', '等待员工刷卡…');
    })();
    // 人行门内侧红外对射（z=45.15，x=66.35/68.85）
    W.box(0.14, 1.9, 0.14, M.dark, 66.35, 0.95, 45.15, g, false, false);
    W.box(0.14, 1.9, 0.14, M.dark, 68.85, 0.95, 45.15, g, false, false);
    for (var i = 0; i < 4; i++) {
      W.box(0.03, 0.03, 0.03, M.yellow, 66.35, 0.4 + i * 0.38, 45.15, g, false, false);
      W.box(0.03, 0.03, 0.03, M.yellow, 68.85, 0.4 + i * 0.38, 45.15, g, false, false);
    }
    var beam = W.line([new T.Vector3(66.45, 1.15, 45.15), new T.Vector3(68.75, 1.15, 45.15)], 0xffd24a, 0.55, g);
    S.securityBeams.push(beam);
    mount(g, '红外对射光栅', 66.35, 1.72, 45.15, { ry: Math.PI / 2, s: 0.85 });
    // 门（z=47）到闸机的通行导向黄标线
    var guides = [];
    [63.7, 67.1, 70.5].forEach(function (cx) {
      for (var z = 42.9; z <= 46.9; z += 1.2) guides.push({ p: [cx, 0.07, z] });
    });
    inst(W.geo.box(0.16, 0.02, 0.8), M.yellow, guides, g, false);
    scene.add(g);
  }

  /* ---------------- 顶部设施 ---------------- */
  function buildCeiling(scene) {
    var g = W.group('顶部设施');
    var shades = [], lamps = [], rods = [];
    for (var x = -72; x <= 72; x += 12) {
      for (var z = -42; z <= 42; z += 14) {
        rods.push({ p: [x, LIGHT_Y + 0.5, z] });
        shades.push({ p: [x, LIGHT_Y, z] });
        lamps.push({ p: [x, LIGHT_Y - 0.15, z] });
      }
    }
    inst(W.geo.box(0.04, 1.2, 0.04), M.steelDark, rods, g, false);
    inst(new T.CylinderGeometry(0.5, 0.72, 0.4, 12, 1, true), M.steel, shades, g, false);
    inst(W.geo.box(0.9, 0.04, 0.9), M.lamp, lamps, g, false);
    [[-40, -20], [40, -20], [-40, 24], [40, 24]].forEach(function (p) {
      var pl = new T.PointLight(0xfff0d6, 0.3, 52, 2);
      pl.position.set(p[0], LIGHT_Y - 0.5, p[1]); g.add(pl);
    });
    // 消防管道沿 X 两条（含下垂喷淋头）
    [-28, 16].forEach(function (z) {
      W.cyl(0.1, 0.1, 156, M.pipeRed, 0, PIPE_Y, z, g, 10, false).rotation.z = Math.PI / 2;
      for (var sx = -75; sx <= 75; sx += 6) {
        W.cyl(0.025, 0.025, 0.32, M.pipeRed, sx, PIPE_Y - 0.2, z, g, 6, false);
        W.sphere(0.06, M.offWhite, sx, PIPE_Y - 0.4, z, g, 6).castShadow = false;
      }
    });
    // 桥架
    W.box(156, 0.18, 0.6, M.steel, 0, PIPE_Y + 0.5, 2, g, false, false);
    W.box(0.6, 0.18, 88, M.steel, -14, PIPE_Y + 0.5, -7, g, false, false);
    // 南墙内侧 5 个安全出口牌
    for (var ex = -64; ex <= 64; ex += 32) {
      W.sign('安全出口  EXIT', 'EMERGENCY  ·  R08', 2.6, 0.7, ex, 7.5, 47.65, g, Math.PI,
        { bg: '#1b6b45', bar: '#45d6a0' });
    }
    scene.add(g);
  }

  /* ---------------- 感知节点与数据链路 ---------------- */
  function buildIoT(scene) {
    var sensors = W.group('感知节点'); S.sensorGroup = sensors;
    var flow = W.group('数据链路'); S.flowGroup = flow;
    var hub = new T.Vector3(10, LIGHT_Y - 1, 10);
    var nodeBoxes = [], nodeLeds = [], pulses = [];
    // 边缘网关柜 hub
    W.box(1.6, 2.4, 1.0, M.dark, hub.x, 1.2, hub.z, sensors);
    for (var li = 0; li < 5; li++) W.box(1.2, 0.06, 0.03, M.cyan, hub.x, 0.5 + li * 0.4, hub.z + 0.52, sensors, false, false);
    W.sign('EDGE GATEWAY', 'MQTT / ZIGBEE / LORA / WiFi / BT / 433 / NB-IoT', 5.4, 1.2,
      hub.x, 3.4, hub.z + 0.6, sensors, 0, { bg: '#0d2237' });
    /* 感知节点约 30 个：A 各排端头 / 6 卷帘门内侧 / B / F / E / C / P / Q */
    var spots = [];
    for (var r = 0; r < 7; r++) spots.push([-9 + r * 6, 6.2, -3.4]);           // A 排端头
    [-60, -36, -12, 12, 36, 60].forEach(function (dx) { spots.push([dx, 6.6, 46.8]); }); // 卷帘门内侧
    [[40, 5.5, -30], [68, 5.5, -30], [54, 6.2, -18]].forEach(function (p) { spots.push(p); });   // B
    [[40, 4.8, -6], [68, 4.8, -6]].forEach(function (p) { spots.push(p); });                     // F
    [[40, 3.6, 12], [68, 3.6, 36]].forEach(function (p) { spots.push(p); });                     // E
    [[-60, 4.2, 40], [-30, 4.2, 40], [0, 4.2, 40], [20, 4.2, 40]].forEach(function (p) { spots.push(p); }); // C
    [[-70, 4.5, -12], [-50, 4.5, -12], [-30, 4.5, -12], [-47, 4.5, -36]].forEach(function (p) { spots.push(p); }); // P
    [[-60, 4.2, 10], [-30, 4.2, 10]].forEach(function (p) { spots.push(p); });                   // Q
    spots.forEach(function (p, i) {
      nodeBoxes.push({ p: p });
      nodeLeds.push({ p: [p[0], p[1] + 0.14, p[2] + 0.11] });
      if (i % 3 === 0) {
        var a = new T.Vector3(p[0], p[1] + 0.2, p[2]);
        var mid = new T.Vector3(p[0], LIGHT_Y - 1, (p[2] + hub.z) / 2);
        W.line([a, mid, hub.clone()], 0x35c5f1, 0.16, flow);
        var dot = W.sphere(0.2, M.cyan, a.x, a.y, a.z, flow, 8);
        dot.castShadow = false;
        pulses.push({ mesh: dot, path: [a, mid, hub.clone()], offset: W.rnd() });
      }
    });
    inst(W.geo.box(0.34, 0.26, 0.18), M.white, nodeBoxes, sensors, false);
    inst(W.geo.box(0.16, 0.05, 0.03), M.cyan, nodeLeds, sensors, false);
    W.anim(function (t) {
      pulses.forEach(function (p) {
        var u = (t * 0.32 + p.offset) % 1, pos;
        if (u < 0.5) pos = p.path[0].clone().lerp(p.path[1], u * 2);
        else pos = p.path[1].clone().lerp(p.path[2], (u - 0.5) * 2);
        p.mesh.position.copy(pos);
        p.mesh.scale.setScalar(0.7 + Math.sin(u * Math.PI) * 0.6);
      });
    });
    /* 8 个墙角 / 墙面摄像机（高 8.4） */
    [[-78, -44], [78, -44], [-78, 44], [78, 44]].forEach(function (c) {
      var cam = W.group('摄像头', sensors);
      cam.position.set(c[0], 8.4, c[1]);
      cam.rotation.y = Math.atan2(-c[0], -c[1]);
      W.box(0.2, 0.2, 0.7, M.steelDark, 0, 0, 0, cam, false, false);
      W.box(0.34, 0.26, 0.4, M.white, 0, -0.06, 0.5, cam, false, false);
      W.cyl(0.1, 0.1, 0.08, M.glassDark, 0, -0.06, 0.73, cam, 10, false).rotation.x = Math.PI / 2;
      W.box(0.08, 0.05, 0.02, M.redLed, 0.1, 0.02, 0.71, cam, false, false);
    });
    [[0, -46.8, 0], [0, 46.8, Math.PI], [-79.5, 0, Math.PI / 2], [79.5, 0, -Math.PI / 2]].forEach(function (c) {
      var cam = W.group('摄像头', sensors); cam.position.set(c[0], 8.4, c[1]); cam.rotation.y = c[2];
      W.box(0.2, 0.2, 0.7, M.steelDark, 0, 0, 0, cam, false, false);
      W.box(0.34, 0.26, 0.4, M.white, 0, -0.06, 0.5, cam, false, false);
      W.cyl(0.1, 0.1, 0.08, M.glassDark, 0, -0.06, 0.73, cam, 10, false).rotation.x = Math.PI / 2;
      W.box(0.08, 0.05, 0.02, M.redLed, 0.1, 0.02, 0.71, cam, false, false);
    });
    scene.add(sensors); scene.add(flow);
  }

  W.seatedWorker = seatedWorker;
  W.workstation = workstation;

  W.buildInterior = function (scene) {
    buildFloor(scene);
    buildZoneP(scene);
    buildZoneQ(scene);
    buildZoneA(scene);
    buildZoneB(scene);
    buildZoneF(scene);
    buildZoneE(scene);
    buildZoneC(scene);
    buildZoneD(scene);
    buildCeiling(scene);
    buildIoT(scene);
  };
})(WH);
