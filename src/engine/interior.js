/* ============================================================
 * ES Module 化改造：保留原 IIFE 结构，THREE / WH 命名空间改为显式 import。
 * 依赖顺序由 src/engine/start.js 统一保证。
 * ============================================================ */
import * as THREE from 'three';
import { WH } from './namespace.js';
/* ============================================================
 * interior.js — 厂房内部 · 六大功能区
 *
 *   A 货仓区      x -48..0,  z -30..18  货架 + 储存环境感知 + 执行器
 *   B 冷链区      x   2..30, z -30..2   冷库 + 传感器/执行器设备墙
 *   F 安防区      x  34..48, z -30..2   烟感/火焰/红外对射/声光联动
 *   E 机柜办公区  x   2..48, z   4..18  机柜列 + 工位 + 坐着的人 + 人工核验
 *   C 分拣区      x -48..28, z  20..32  输送线 + RFID 龙门 + 暂存
 *   D 人员管理区  x  30..48, z  20..32  打卡 / 闸机 / 自动门 / 考勤屏
 *
 * 设备一律用 W.DEV.create：深色机壳 + 实景图标卡片（贴图来自 src/sprites.js）。
 * 独立安装的设备（立杆 / 顶棚 / 台面）也在本文件补上电源线与信号线。
 * ============================================================ */
(function (W) {
  'use strict';
  var T = THREE, M = W.mat, S = W.state, D = W.DEV;
  var EAVE = W.CFG ? W.CFG.EAVE : 15;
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
    var f = W.plane(100, 64, M.floor, 0, 0.02, 0, g);
    f.castShadow = false; f.receiveShadow = true;
    var mk = W.plane(100, 64, M.floorMark, 0, 0.05, 0, g);
    mk.castShadow = false; mk.receiveShadow = false;
    W.box(100, 0.3, 0.2, M.concrete, 0, 0.15, -31.8, g, false, false);
    W.box(100, 0.3, 0.2, M.concrete, 0, 0.15, 31.8, g, false, false);
    // 分区之间的矮护栏（不遮挡俯视，又划清边界）
    var rail = [];
    for (var z = -28; z <= 16; z += 2) rail.push({ p: [0, 0.55, z] });
    inst(W.geo.box(0.1, 1.1, 0.1), M.steel, rail, g, false);
    W.box(0.08, 0.08, 46, M.yellow, 0, 1.1, -6, g, false, false);
    scene.add(g);
  }

  /* ---------------- A 货仓区：货架 + 储存环境感知 ---------------- */
  function buildZoneA(scene) {
    var g = W.group('A·货仓区');
    var posts = [], beams = [], pallets = [], feet = [], cartons = [], wraps = [];
    var cartonColors = [0xffffff, 0xe8d9c0, 0xc9d8df, 0xd9cfa8, 0xdfe6e9, 0xe5cdb0];
    var levels = [1.25, 3.15, 5.05, 6.95];
    var bayLen = 5, bayCount = 8, z0 = -28;

    for (var r = 0; r < 7; r++) {
      var cx = -42 + r * 6;
      for (var b = 0; b < bayCount; b++) {
        var zA = z0 + b * bayLen, zB = zA + bayLen, zc = zA + bayLen / 2;
        [zA, zB].forEach(function (zz) {
          [-0.62, 0.62].forEach(function (dx) { posts.push({ p: [cx + dx, 4.0, zz] }); });
        });
        levels.forEach(function (ly) {
          [-0.62, 0.62].forEach(function (dx) { beams.push({ p: [cx + dx, ly, zc] }); });
          [-1.2, 1.2].forEach(function (dz) {
            var pz = zc + dz;
            pallets.push({ p: [cx, ly + 0.16, pz] });
            for (var k = -1; k <= 1; k++) feet.push({ p: [cx + k * 0.45, ly + 0.045, pz] });
            if (W.rnd() <= 0.16) return;                 // 少量空库位，体现作业节奏
            if (W.rnd() > 0.78) {
              wraps.push({ p: [cx, ly + 0.95, pz], s: [1, W.rr(0.9, 1.25), 1] });
            } else {
              var n = W.rnd() > .55 ? 2 : 1;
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
    inst(W.geo.box(0.1, 0.14, 4.9), M.rackBlue, beams, g);
    inst(W.geo.box(1.2, 0.14, 1.0), M.wood, pallets, g, false);
    inst(W.geo.box(0.16, 0.1, 1.0), M.wood, feet, g, false);
    inst(W.geo.box(1.0, 0.8, 1.0), M.carton, cartons, g, false);
    inst(W.geo.box(1.14, 1.45, 0.96), M.wrap, wraps, g, false);

    /* 储存环境感知：每排端头一组绿色占位传感器 */
    var envSensors = ['温湿度传感器', 'CO2浓度传感器(433MHz)', 'PM2.5传感器', '光照传感器(WiFi)',
      '震动传感器', '位移传感器', '气压传感器', '声音传感器', '激光测距传感器', '红外热感传感器',
      '角度传感器', '超声波液位传感器', 'PM10传感器', '光敏电阻传感器'];
    var aCables = [];
    for (var rr = 0; rr < 7; rr++) {
      var rx = -42 + rr * 6;
      var pole = W.group('货架端头传感', g); pole.position.set(rx, 0, 13.4);
      W.box(0.1, 2.1, 0.1, M.steelDark, 0, 1.05, 0, pole, false, false);
      var a = D.create(envSensors[rr * 2 % envSensors.length]); a.position.set(-0.28, 1.45, 0.12); pole.add(a);
      var b2 = D.create(envSensors[(rr * 2 + 1) % envSensors.length]); b2.position.set(0.28, 1.05, 0.12); pole.add(b2);
      aCables = aCables.concat(
        wireDown([rx - 0.28, 1.45, 13.52], [rx, 13.43]),
        wireDown([rx + 0.28, 1.05, 13.52], [rx, 13.43])
      );
      W.sign('A-' + String(rr + 1).padStart(2, '0') + ' 库位', 'AMBIENT / SENSOR NODE', 1.9, 0.6,
        0, 2.35, 0.1, pole, 0, { bg: '#0c2b21', bar: '#39d98a' });
    }
    /* 顶部执行器：排风扇 / 灯 / 加湿器 / 空调（顶部接线到吊点） */
    var actuators = ['排风扇', '灯', '加湿器', '空调', '风扇', '空气净化器', '天窗'];
    actuators.forEach(function (name, i) {
      var d = D.create(name);
      d.position.set(-44 + i * 6, LIGHT_Y - 0.6, -15);
      d.scale.setScalar(1.35);
      g.add(d);
      aCables = aCables.concat(wireUp([-44 + i * 6, LIGHT_Y - 0.6 + 0.44 * 1.35, -15], 1.0));
    });
    /* 主通道两侧的储存环境感知阵列：沿通道行走时依次可见 */
    var aisleSensors = ['温湿度传感器', 'CO2浓度传感器(433MHz)', 'PM2.5传感器', '光照传感器(WiFi)',
      '震动传感器', '超声波液位传感器', '热偶传感器', '气压传感器'];
    [12, 4, -4, -12].forEach(function (pz, i) {
      var pole = W.group('通道传感柱', g); pole.position.set(-3.2, 0, pz);
      W.box(0.1, 2.2, 0.1, M.steelDark, 0, 1.1, 0, pole, false, false);
      var a2 = D.create(aisleSensors[i * 2 % aisleSensors.length]); a2.position.set(0, 1.6, 0.12); pole.add(a2);
      var b3 = D.create(aisleSensors[(i * 2 + 1) % aisleSensors.length]); b3.position.set(0, 1.05, 0.12); pole.add(b3);
      aCables = aCables.concat(
        wireDown([-3.2, 1.6, pz + 0.12], [-3.2, pz + 0.02]),
        wireDown([-3.2, 1.05, pz + 0.12], [-3.2, pz + 0.02])
      );
    });
    W.tubeMesh(aCables, { parent: g, name: 'A区设备线缆', step: 0.12, maxSeg: 14 });
    /* 环境状态看板：正对主通道，实时反映货物保存环境 */
    W.sign('A 区 · 储存环境监测', 'TEMP 22.4℃   HUM 54%   CO2 420ppm   PM2.5 28μg/m³',
      6.4, 1.2, -2, 5.2, 14, g, 0, { bg: '#0c2b21', bar: '#39d98a' });
    /* ===== 环境检测设备：按安装位置贴墙布置（不再做展柜陈列） ===== */
    var aCables2 = [];
    var envWall = ['温湿度传感器', 'CO2浓度传感器(433MHz)', 'PM2.5传感器', '光照传感器(WiFi)',
      '气压传感器', '声音传感器', '位移传感器', '红外热感传感器', 'PM10传感器'];
    // 西墙：货架尽头一侧的墙面监测点（朝 +X）
    W.box(0.12, 0.10, 38, M.steelDark, -47.42, 2.52, -6, g, false, false);
    envWall.forEach(function (name, i) {
      var z = -22 + i * 4.25;
      mount(g, name, -47.5, 3.05, z, { ry: Math.PI / 2 });
      dropTo(aCables2, -47.5, 3.05, z, Math.PI / 2, 2.52);
    });
    // 北墙：高位环境监测（朝 +Z）
    W.box(38, 0.10, 0.12, M.steelDark, -26, 2.72, -29.42, g, false, false);
    ['温湿度传感器(433MHz)', 'CO2浓度传感器(433MHz)', '温湿度传感器(WiFi)', 'PM2.5传感器', '光照传感器(NB-IoT)']
      .forEach(function (name, i) {
        var x = -42 + i * 8;
        mount(g, name, x, 3.3, -29.5, { ry: 0 });
        dropTo(aCables2, x, 3.3, -29.5, 0, 2.72);
      });
    // 线槽落地：西墙 / 北墙各一根竖向线管
    aCables2.push({ color: C_PWR, r: 0.012, pts: [[-47.4, 2.5, 12.2], [-47.4, 1.6, 12.2], [-47.4, 0.16, 12.2]] });
    aCables2.push({ color: C_SIG, r: 0.010, pts: [[-47.32, 2.5, 12.2], [-47.32, 1.5, 12.2], [-47.32, 0.16, 12.2]] });
    aCables2.push({ color: C_PWR, r: 0.012, pts: [[-8.2, 2.7, -29.4], [-8.2, 1.5, -29.4], [-8.2, 0.16, -29.4]] });
    aCables2.push({ color: C_SIG, r: 0.010, pts: [[-8.12, 2.7, -29.4], [-8.12, 1.4, -29.4], [-8.12, 0.16, -29.4]] });

    /* 货物存放位置贴二维码：由工作人员用扫码枪复核（ONE ITEM ONE CODE） */
    var qrCables = [];
    for (var qr = 0; qr < 6; qr++) {
      var qx = -42 + qr * 6;
      mount(g, '二维码', qx + 0.66, 1.62, 12.28, { ry: 0, s: 0.62 });
      W.box(0.20, 0.03, 0.03, M.steelDark, qx + 0.66, 1.9, 12.24, g, false, false);
      qrCables.push({ color: C_SIG, r: 0.006, pts: [[qx + 0.66, 1.44, 12.2], [qx + 0.66, 1.2, 12.16]] });
    }
    W.sign('扫码复核  SCAN & VERIFY', 'ONE ITEM ONE CODE · WMS 同步', 2.4, 0.62,
      -21, 1.62, 12.9, g, 0, { bg: '#0c2b21', bar: '#39d98a' });
    mount(g, '扫码枪', -21, 1.32, 13.05, { ry: 0, s: 0.9 });
    mount(g, '条形码', -19.9, 1.32, 13.05, { ry: 0, s: 0.8 });
    // 货架火焰检测：对着货架通道
    mount(g, '火焰传感器', -30, 2.72, 12.4, { ry: 0, s: 1.0 });
    aCables2 = aCables2.concat(wireDown([-30, 2.72 - 0.16, 12.5], [-30, 13.2], 0.06));
    W.tubeMesh(aCables2.concat(qrCables), { parent: g, name: 'A区墙装线缆', step: 0.1, maxSeg: 14 });
    scene.add(g);
  }

  /* ---------------- B 冷链区 ---------------- */
  function buildZoneB(scene) {
    var g = W.group('B·冷链区');
    var wall = M.wallCold;
    // 夹芯板封闭冷库 2..30 / -30..2
    W.box(28, 7.4, 0.22, wall, 16, 3.7, 2, g);
    W.box(0.22, 7.4, 32, wall, 2, 3.7, -14, g);
    W.box(28, 7.4, 0.22, wall, 16, 3.7, -30, g);
    W.box(0.22, 7.4, 32, wall, 30, 3.7, -14, g);
    for (var x = 3; x < 30; x += 2.5) {
      W.box(0.05, 7.3, 0.02, M.offWhite, x, 3.7, 2.13, g, false, false);
      W.box(0.05, 7.3, 0.02, M.offWhite, x, 3.7, -29.87, g, false, false);
    }
    // 冷库平移门（可开合，由状态机联动）
    var door = W.box(3.6, 4.4, 0.24, M.white, 12, 2.2, 2.02, g);
    S.coldDoor = door;
    W.box(0.12, 4.4, 0.32, M.steel, 6.2, 2.2, 2.1, g, false, false);
    W.box(0.12, 4.4, 0.32, M.steel, 15.8, 2.2, 2.1, g, false, false);
    W.box(3.7, 0.16, 0.32, M.steel, 11, 4.45, 2.1, g, false, false);
    W.box(4.4, 0.3, 0.4, M.steel, 11.2, 4.55, 2.1, g, false, false);
    W.box(0.9, 0.16, 0.18, M.steelDark, 13.6, 2.1, 1.85, g, false, false);
    W.sign('冷库门  COLD ROOM  2~8℃', 'R02 / R11  ·  TEMP CLOSED LOOP', 3.8, 0.82,
      11, 5.05, 2.16, g, 0, { bg: '#123653', bar: '#7ee6ff' });
    W.screen('cold', 3.2, 1.8, 20, 3.4, 2.16, g, 0);
    W.sign('B 冷链仓储区  2~8℃', 'COLD CHAIN  ·  R02 / R11  ·  TEMP & HUMIDITY', 9.4, 1.25,
      22, 5.6, 2.16, g, 0, { bg: '#123653', bar: '#7ee6ff' });
    // 库内货架 2 排（不锈钢冷库货架，蓝灰配色压住全白）
    var posts = [], beams = [], goods = [];
    [9.6, 21.4].forEach(function (cx) {
      for (var b = 0; b < 5; b++) {
        var zz = -27 + b * 5;
        [-0.65, 0.65].forEach(function (dx) { posts.push({ p: [cx + dx, 3, zz] }); });
        for (var l = 0; l < 3; l++) {
          var ly = 1.2 + l * 1.9;
          [-0.65, 0.65].forEach(function (dx) { beams.push({ p: [cx + dx, ly, zz + 2.4] }); });
          goods.push({ p: [cx, ly + 0.55, zz + 2.4], s: [1, W.rr(0.8, 1.2), 1] });
        }
      }
    });
    inst(W.geo.box(0.12, 6, 0.12), M.steel, posts, g, false);
    inst(W.geo.box(0.1, 0.12, 4.8), M.rackBlue, beams, g, false);
    // 冷库地坪：浅蓝灰耐磨地面 + 冷通道标线
    var coldFloorMat = new T.MeshStandardMaterial({ color: 0x8fa9b8, roughness: 0.82, metalness: 0.06 });
    W.plane(27.6, 31.4, coldFloorMat, 16, 0.036, -14, g).receiveShadow = true;
    [4.5, 20.5].forEach(function (lx) {
      W.box(1.9, 0.008, 26, M.yellow, lx, 0.045, -14, g, false, false);
    });
    // 通道中部暂存货垛（冷库内常见整托暂存）
    [[15.5, -9], [15.5, -13.5], [15.5, -18]].forEach(function (p) {
      W.box(1.3, 0.14, 1.05, M.wood, p[0], 0.09, p[1], g, false, false);
      W.box(1.2, 1.1, 0.95, M.wrap, p[0], 0.72, p[1], g, false, false);
      W.box(0.95, 0.5, 0.8, M.carton, p[0], 1.55, p[1], g, false, false);
    });
    // 库内手推车 / 周转筐，增加作业感
    [[11, -6, 0], [21, -18, 0.5]].forEach(function (p) {
      var cart = W.group('冷库周转车', g); cart.position.set(p[0], 0, p[1]); cart.rotation.y = p[2];
      W.box(1.1, 0.10, 0.7, M.steel, 0, 0.55, 0, cart);
      W.box(1.05, 0.5, 0.65, M.wrap, 0, 0.85, 0, cart);
      [[-0.45, -0.28], [0.45, -0.28], [-0.45, 0.28], [0.45, 0.28]].forEach(function (w2) {
        W.cyl(0.08, 0.08, 0.06, M.dark, w2[0], 0.08, w2[1], cart, 8, false).rotation.z = Math.PI / 2;
      });
    });
    inst(W.geo.box(1.15, 1.0, 1.0), M.wrap, goods, g, false);
    // 冷风机
    [-22, -12].forEach(function (cz) {
      W.box(2.4, 1.3, 1.0, M.white, 28.4, 5.4, cz, g);
      for (var i = 0; i < 3; i++) W.cyl(0.36, 0.36, 0.08, M.steelDark, 27.4, 5.4, cz - 0.32 + i * 0.32, g, 12, false).rotation.z = Math.PI / 2;
    });
    /* ===== 冷库内部：设备贴内墙安装（换掉展柜式设备墙） ===== */
    var bCables = [];
    // 北内墙：温湿度 / 热偶 / 多协议节点 / 烟雾（朝 +Z）
    W.box(24, 0.09, 0.10, M.steelDark, 16, 3.3, -29.5, g, false, false);
    [['温湿度传感器', 5.6], ['热偶传感器', 10.4], ['LoRa温湿度传感器', 15.2],
      ['CO2浓度传感器(433MHz)', 20.0], ['LoRa烟雾传感器', 24.8]].forEach(function (it) {
      mount(g, it[0], it[1], 3.86, -29.56, { ry: 0 });
      dropTo(bCables, it[1], 3.86, -29.56, 0, 3.3);
    });
    // 西内墙：执行器高位安装（朝 +X）
    W.box(0.09, 0.09, 28, M.steelDark, 2.3, 3.1, -14, g, false, false);
    [['空调', -25], ['加热', -19.5], ['加湿器', -14], ['排风扇', -8.5], ['水帘', -3]].forEach(function (it) {
      mount(g, it[0], 2.22, 4.5, it[1], { ry: Math.PI / 2, s: 1.15 });
      dropTo(bCables, 2.22, 4.5, it[1], Math.PI / 2, 3.1);
    });
    // 东内墙：多协议温湿度节点（朝 -X）
    W.box(0.09, 0.09, 26, M.steelDark, 29.82, 2.72, -14, g, false, false);
    [['温湿度传感器(蓝牙)', -24], ['温湿度传感器(NB-IoT)', -18], ['温湿度传感器(WiFi)', -12],
      ['热偶传感器', -6]].forEach(function (it) {
      mount(g, it[0], 29.76, 3.28, it[1], { ry: -Math.PI / 2 });
      dropTo(bCables, 29.76, 3.28, it[1], -Math.PI / 2, 2.72);
    });
    // 库内温控屏 + 门帘 + 工作台
    W.screen('cold', 2.6, 1.5, 14, 2.65, -29.62, g, 0);
    for (var sc = 0; sc < 8; sc++) {
      W.box(0.42, 3.1, 0.02, M.offWhite, 10.1 + sc * 0.47, 1.55, 1.7, g, false, false);
    }
    var coldBench = W.group('冷库工作台', g); coldBench.position.set(20, 0, -6.5);
    W.box(2.2, 0.08, 0.9, M.steel, 0, 0.92, 0, coldBench);
    [[-0.95, -0.3], [0.95, -0.3], [-0.95, 0.3], [0.95, 0.3]].forEach(function (p) {
      W.box(0.07, 0.9, 0.07, M.steelDark, p[0], 0.45, p[1], coldBench, false, false);
    });
    W.box(0.55, 0.4, 0.06, M.dark, 0.5, 1.16, 0.1, coldBench, false, false);
    // 库内货垛（缠绕膜托盘）
    for (var cpx = 5.5; cpx < 28; cpx += 4.6) {
      W.box(1.25, 0.14, 1.05, M.wood, cpx, 0.09, -2.6, g, false, false);
      W.box(1.15, 1.25, 0.95, M.wrap, cpx, 0.82, -2.6, g, false, false);
      W.box(0.9, 0.55, 0.75, M.carton, cpx, 1.72, -2.6, g, false, false);
    }
    // 门口：电磁锁 / 门磁 / 数码屏（贴门框）
    [['电磁锁', 13.15, 2.2], ['门磁报警器', 8.85, 2.1], ['串口数码屏', 9.5, 1.55]].forEach(function (it) {
      mount(g, it[0], it[1], it[2], 2.14, { ry: 0, s: 0.85 });
      dropTo(bCables, it[1], it[2], 2.14, 0, 1.25);
      bCables.push({ color: C_PWR, r: 0.009, pts: [[it[1] + 0.05, 1.25, 2.2], [it[1] + 0.05, 0.9, 2.16], [it[1] + 0.05, 0.12, 2.14]] });
    });
    W.tubeMesh(bCables, { parent: g, name: 'B区冷库线缆', step: 0.1, maxSeg: 14 });
    scene.add(g);
  }

  /* ---------------- F 安防区 ---------------- */
  function buildZoneF(scene) {
    var g = W.group('F·安防区');
    // 半高隔断 + 红色地面标识
    W.box(14, 2.2, 0.16, M.steelDark, 41, 1.1, 2, g, false, true);
    W.box(0.16, 2.2, 32, M.steelDark, 34, 1.1, -14, g, false, true);
    W.sign('F 安防与消防联动区', 'SECURITY  ·  R04 / R05 / R06  ·  SMOKE / FLAME / IR',
      9, 1.3, 41, 3.0, 2.1, g, 0, { bg: '#3a1414', bar: '#ff6257' });
    /* ===== 安防设备：烟雾探测器沿室内墙体高处均布（换掉展柜设备墙） ===== */
    var fCables = [];
    var smokeNames = ['烟雾传感器', '烟雾传感器(433MHz)', '烟雾传感器(WiFi)', '烟雾传感器(NB-IoT)',
      '烟雾传感器(蓝牙)', 'LoRa烟雾传感器', '液化石油气传感器'];
    // 东墙高位（朝 -X）
    W.box(0.09, 0.09, 30, M.steelDark, 47.72, 3.9, -14, g, false, false);
    for (var si = 0; si < 6; si++) {
      var sz = -28 + si * 5.6;
      mount(g, smokeNames[si % smokeNames.length], 47.66, 4.42, sz, { ry: -Math.PI / 2 });
      dropTo(fCables, 47.66, 4.42, sz, -Math.PI / 2, 3.9);
    }
    // 北墙高位（朝 +Z）
    W.box(0.09, 0.09, 14, M.steelDark, 41, 4.12, -29.5, g, false, false);
    for (var sj = 0; sj < 3; sj++) {
      var sx2 = 36 + sj * 5;
      mount(g, ['烟雾传感器', '火焰传感器', 'LoRa烟雾传感器'][sj], sx2, 4.62, -29.56, { ry: 0 });
      dropTo(fCables, sx2, 4.62, -29.56, 0, 4.12);
    }
    // 隔断门侧的接近开关 / 反射开关（低位安装）
    mount(g, '红外反射开关', 34.12, 1.35, -6, { ry: Math.PI / 2 });
    mount(g, '电容接近开关', 34.12, 1.35, -2, { ry: Math.PI / 2 });
    mount(g, '电感式接近开关', 34.12, 1.35, -10, { ry: Math.PI / 2 });
    W.tubeMesh(fCables, { parent: g, name: 'F区墙装线缆', step: 0.1, maxSeg: 14 });
    // 人行门口红外对射：检测人员进出（与 RFID 同一道门）
    [31.15].forEach(function (fz) {
      W.box(0.14, 1.9, 0.14, M.dark, 44.35, 0.95, fz, g, false, false);
      W.box(0.14, 1.9, 0.14, M.dark, 46.85, 0.95, fz, g, false, false);
      for (var i = 0; i < 4; i++) {
        W.box(0.03, 0.03, 0.03, M.yellow, 44.35, 0.4 + i * 0.38, fz, g, false, false);
        W.box(0.03, 0.03, 0.03, M.yellow, 46.85, 0.4 + i * 0.38, fz, g, false, false);
      }
      var beam = W.line([new T.Vector3(44.45, 1.15, fz), new T.Vector3(46.75, 1.15, fz)], 0xffd24a, 0.55, g);
      S.securityBeams = S.securityBeams || []; S.securityBeams.push(beam);
      mount(g, '红外对射光栅', 44.35, 1.72, fz, { ry: Math.PI / 2, s: 0.85 });
    });
    // 声光告警灯 + 消防喷淋
    var beacon = W.group('声光告警灯', g); beacon.position.set(41, 0, -1.5);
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

  /* ---------------- E 机柜 & 人工核验办公区 ---------------- */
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
    var g = W.group('人工核验工位'); g.position.set(x, 0, z); g.rotation.y = rotY || 0;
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
    /* 原机柜与办公人员已迁入东侧扩建机房（machine.js），这里保留机房前厅与缓冲区 */
    var g = W.group('E·机房前厅');
    W.sign('机房前厅  DATA CENTER LOBBY', '进入机房需授权  ·  机柜与办公人员已迁入东侧扩建区', 8.6, 1.15,
      30, 3.4, 4.2, g, 0, { bg: '#0d2237', bar: '#35c5f1' });
    // 地面导视箭头，指向东侧机房入口
    for (var i = 0; i < 4; i++) {
      W.box(0.9, 0.02, 0.22, M.yellow, 26 + i * 3.2, 0.06, 6.5, g, false, false);
      W.box(0.5, 0.02, 0.22, M.yellow, 27.1 + i * 3.2, 0.06, 6.05, g, false, false).rotation.y = 0.6;
    }
    // 等候区
    [[22.5, 10.4], [24.2, 10.4]].forEach(function (p) {
      W.box(0.5, 0.08, 0.5, M.dark, p[0], 0.46, p[1], g, false, false);
      W.box(0.5, 0.55, 0.08, M.dark, p[0], 0.76, p[1] - 0.21, g, false, false);
      W.box(0.07, 0.44, 0.07, M.steelDark, p[0], 0.22, p[1], g, false, false);
    });
    W.box(2.4, 0.06, 0.7, M.wood, 26.4, 0.42, 13.2, g, false, false);
    scene.add(g);
  }

  /* ---------------- C 出入库与分拣区 ---------------- */
  function buildZoneC(scene) {
    var g = W.group('C·出入库与分拣');
    var conv = W.group('输送线', g);
    W.box(58, 0.16, 1.5, M.steelDark, -11, 0.9, 24, conv);
    W.box(58, 0.1, 0.1, M.steel, -11, 1.0, 23.3, conv, false, false);
    W.box(58, 0.1, 0.1, M.steel, -11, 1.0, 24.7, conv, false, false);
    for (var cx = -39; cx <= 17; cx += 2) {
      W.cyl(0.09, 0.09, 1.4, M.steel, cx, 1.0, 24, conv, 8, false).rotation.x = Math.PI / 2;
    }
    for (var lx = -38; lx <= 16; lx += 4) {
      W.box(0.12, 0.85, 0.12, M.steelDark, lx, 0.45, 23.4, conv, false, false);
      W.box(0.12, 0.85, 0.12, M.steelDark, lx, 0.45, 24.6, conv, false, false);
    }
    var parcels = [];
    for (var p = 0; p < 9; p++) {
      var pm = new T.Mesh(W.geo.box(1.0, 0.65, 0.9), W.rnd() > .5 ? M.carton : M.cartonAlt);
      pm.position.set(-38 + p * 6.5, 1.35, 24); pm.castShadow = false;
      conv.add(pm); parcels.push(pm);
    }
    W.anim(function (t) {
      parcels.forEach(function (pm, i) { pm.position.x = -40 + ((t * 2.6 + i * 6.5) % 58); });
    });
    // RFID 超高频龙门（整托批量盘点）
    var gate = W.group('RFID龙门', g);
    [-1, 1].forEach(function (s) {
      W.box(0.3, 3.2, 0.3, M.steelDark, -8 + s * 1.4, 1.6, 24, gate);
      W.box(0.12, 2.2, 0.9, M.white, -8 + s * 1.25, 1.8, 24, gate, false, false);
    });
    W.box(3.2, 0.32, 0.32, M.steelDark, -8, 3.3, 24, gate);
    W.box(1.2, 0.16, 0.16, M.cyan, -8, 3.1, 24.2, gate, false, false);
    W.sign('RFID 18000 批量盘点', 'UHF GATE  /  PALLET LEVEL', 3.6, 0.8, -8, 3.9, 24.2, gate, 0, { bg: '#123653' });
    // 分拣工位 + 人工辅助识别设备（台面走线到地面）
    var cCables = [];
    for (var w = 0; w < 3; w++) {
      var wx = -32 + w * 16;
      W.box(2.6, 0.12, 1.3, M.offWhite, wx, 0.9, 28.6, g);
      W.box(0.12, 0.9, 0.12, M.steelDark, wx - 1.1, 0.45, 28.1, g, false, false);
      W.box(0.12, 0.9, 0.12, M.steelDark, wx + 1.1, 0.45, 28.1, g, false, false);
      W.box(0.7, 0.5, 0.08, M.glassDark, wx + 0.8, 1.25, 28.6, g, false, false);
      var d = D.create(W.pick(['RFID14443读写器', '扫码枪', '串口数码屏', 'RFID18000读写器']));
      d.position.set(wx - 0.7, 0.96, 28.6); g.add(d);
      cCables = cCables.concat(wireDown([wx - 0.7, 0.96, 28.6], [wx - 0.7, 28.0], 0.06));
    }
    W.tubeMesh(cCables, { parent: g, name: 'C区分拣线缆', step: 0.12, maxSeg: 14 });
    // 托盘暂存：每垛贴二维码，工作人员用扫码枪逐托复核
    [[-44, 29], [-39, 29], [-34, 29], [6, 29], [11, 29], [16, 29], [22, 29]].forEach(function (p, pi) {
      var q = W.group('暂存托盘', g); q.position.set(p[0], 0, p[1]);
      W.box(1.3, 0.15, 1.1, M.wood, 0, 0.1, 0, q);
      W.box(1.2, 1.2, 1.0, W.rnd() > .5 ? M.wrap : M.carton, 0, 0.78, 0, q);
      if (pi % 2 === 0) mount(g, '二维码', p[0] + 0.38, 1.42, p[1] + 0.52, { ry: 0, s: 0.6 });
    });
    W.screen('ops', 8, 2.7, -22, 7.2, 31.6, g, Math.PI);
    W.sign('C 出入库与分拣区', 'INBOUND · SORTING · OUTBOUND  /  ONE ITEM ONE CODE', 10, 1.4,
      16, 8.6, 31.6, g, Math.PI, { bg: '#0d2a44', bar: '#f0bb27' });
    scene.add(g);
  }

  /* ---------------- D 人员管理 / 门禁区 ---------------- */
  function buildZoneD(scene) {
    var g = W.group('D·人员管理与门禁');
    // 玻璃隔断
    W.box(0.1, 3.1, 12, M.glass, 30, 1.55, 26, g, false, false);
    W.box(18, 3.1, 0.1, M.glass, 39, 1.55, 20, g, false, false);
    W.sign('D 人员管理系统', 'ATTENDANCE  ·  ACCESS CONTROL  ·  AUTO DOOR', 8.4, 1.2,
      39, 3.9, 20.1, g, 0, { bg: '#0d2a44', bar: '#35c5f1' });
    // 登记台 + 管理员（坐着）
    var reg = W.group('登记台', g); reg.position.set(46, 0, 21.5);
    W.box(2.2, 0.1, 1.0, M.white, 0, 0.78, 0, reg);
    W.box(0.7, 0.46, 0.05, M.dark, -0.4, 1.1, -0.2, reg, false, false);
    W.box(0.62, 0.38, 0.01, M.cyanDim, -0.4, 1.1, -0.17, reg, false, false);
    ['RFID 125K读写器', 'RFID125K卡片', 'RFID125K控制器', '串口数码屏'].forEach(function (name, i) {
      var d = D.create(name); d.position.set(-0.9 + i * 0.45, 0.84, 0.24); d.scale.setScalar(0.8); reg.add(d);
    });
    reg.add(seatedWorker(0, 0.75, Math.PI, 0x2f6b9e));
    /* 登记台设备走线 */
    var dCables = [];
    for (var di = 0; di < 4; di++) {
      dCables = dCables.concat(wireDown([46 - 0.9 + di * 0.45, 0.84, 21.74], [46 - 0.9 + di * 0.45, 21.12], 0.06));
    }
    W.tubeMesh(dCables, { parent: g, name: 'D区登记台线缆', step: 0.12, maxSeg: 14 });
    /* ===== 人员管理设备：装在闸机与门禁位置（换掉展柜设备墙） ===== */
    var pCables = [];
    [33.6, 41.2].forEach(function (gx) {
      mount(g, 'RFID 125K读写器', gx, 1.22, 25.5, { ry: 0, s: 0.85 });
      pCables.push({ color: C_PWR, r: 0.008, pts: [[gx + 0.06, 1.0, 25.9], [gx + 0.06, 0.6, 25.9], [gx + 0.06, 0.12, 25.9]] });
    });
    mount(g, '串口数码屏', 37.4, 2.55, 20.06, { ry: 0, s: 1.0 });
    mount(g, '数码管', 43.0, 2.55, 20.06, { ry: 0, s: 1.0 });
    // 控制箱：继电器 / 控制器贴在 D 区玻璃隔断内侧
    [['继电器', 22.0], ['继电器(WiFi)', 22.9], ['RFID125K控制器', 23.8]].forEach(function (it) {
      mount(g, it[0], 30.14, 1.55, it[1], { ry: Math.PI / 2, s: 0.8 });
      dropTo(pCables, 30.14, 1.55, it[1], Math.PI / 2, 0.9);
    });
    W.box(0.06, 0.5, 2.6, M.steelDark, 30.1, 0.9, 22.9, g, false, false);
    W.tubeMesh(pCables, { parent: g, name: 'D区门禁线缆', step: 0.1, maxSeg: 12 });
    /* 三通道摆臂闸机（摆臂与指示灯交给状态机联动） */
    var tg = W.group('闸机组', g);
    S.gateArms = []; S.gateLeds = [];
    [33.6, 37.4, 41.2, 45.0].forEach(function (gx, i) {
      var cab = W.group('闸机', tg); cab.position.set(gx, 0, 25.5);
      W.box(0.34, 1.02, 1.5, M.steel, 0, 0.51, 0, cab);
      W.box(0.36, 0.06, 1.52, M.glassDark, 0, 1.05, 0, cab, false, false);
      var led = W.box(0.2, 0.1, 0.24, M.redLed, 0, 1.09, -0.55, cab, false, false);
      S.gateLeds.push(led);
      W.box(0.24, 0.04, 0.32, M.dark, 0, 1.09, 0.42, cab, false, false);
      W.box(0.14, 0.02, 0.2, M.cyan, 0, 1.115, 0.42, cab, false, false);
      if (i < 3) {
        [-1, 1].forEach(function (side) {
          var pivot = W.group('摆臂', tg);
          pivot.position.set(gx + side * 0.19, 0.72, 25.5);
          W.box(0.06, 0.62, 0.9, M.glass, 0, 0, side * 0.44, pivot, false, false);
          W.box(0.1, 0.66, 0.06, M.steelDark, 0, 0, side * 0.88, pivot, false, false);
          S.gateArms.push({ obj: pivot, side: side });
        });
      }
    });
    // 人脸识别立柱
    [[32.2, 30.2], [47.4, 30.2]].forEach(function (p) {
      W.cyl(0.09, 0.12, 1.5, M.steelDark, p[0], 0.75, p[1], g, 10);
      W.box(0.36, 0.52, 0.1, M.dark, p[0], 1.7, p[1], g, false, false);
      W.box(0.28, 0.4, 0.02, M.cyanDim, p[0], 1.7, p[1] - 0.06, g, false, false);
    });
    // 考勤大屏（可由状态机刷新）
    (function () {
      var c = document.createElement('canvas'); c.width = 512; c.height = 288;
      var ctx = c.getContext('2d');
      var t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding;
      var mat = new T.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0x1d5c7a, emissiveIntensity: 0.7, side: T.DoubleSide });
      var m = new T.Mesh(W.geo.plane(4.6, 2.6), mat);
      m.position.set(49.55, 5.2, 26); m.rotation.y = -Math.PI / 2; g.add(m);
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
    // 通行导向地标
    for (var z = 21; z < 31; z += 2) W.box(0.16, 0.02, 1.1, M.yellow, 42.5, 0.07, z, g, false, false);
    scene.add(g);
  }

  /* ---------------- 顶部设施 ---------------- */
  function buildCeiling(scene) {
    var g = W.group('顶部设施');
    var shades = [], lamps = [], rods = [];
    for (var x = -44; x <= 44; x += 11) {
      for (var z = -26; z <= 26; z += 13) {
        rods.push({ p: [x, LIGHT_Y + 0.5, z] });
        shades.push({ p: [x, LIGHT_Y, z] });
        lamps.push({ p: [x, LIGHT_Y - 0.15, z] });
      }
    }
    inst(W.geo.box(0.04, 1.2, 0.04), M.steelDark, rods, g, false);
    inst(new T.CylinderGeometry(0.5, 0.72, 0.4, 12, 1, true), M.steel, shades, g, false);
    inst(W.geo.box(0.9, 0.04, 0.9), M.lamp, lamps, g, false);
    [[-24, -16], [26, 12]].forEach(function (p) {
      var pl = new T.PointLight(0xfff0d6, 0.3, 42, 2);
      pl.position.set(p[0], LIGHT_Y - 0.5, p[1]); g.add(pl);
    });
    [-20, 8].forEach(function (z) {
      W.cyl(0.1, 0.1, 96, M.pipeRed, 0, PIPE_Y, z, g, 10, false).rotation.z = Math.PI / 2;
      for (var x = -46; x <= 46; x += 6) {
        W.cyl(0.025, 0.025, 0.32, M.pipeRed, x, PIPE_Y - 0.2, z, g, 6, false);
        W.sphere(0.06, M.offWhite, x, PIPE_Y - 0.4, z, g, 6);
      }
    });
    W.box(96, 0.18, 0.6, M.steel, 0, PIPE_Y + 0.5, -2, g, false, false);
    for (var sx = -40; sx <= 40; sx += 20) {
      W.sign('安全出口  EXIT', 'EMERGENCY  ·  R08', 2.6, 0.7, sx, 7.5, 31.65, g, Math.PI,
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
    W.box(1.6, 2.4, 1.0, M.dark, hub.x, 1.2, hub.z, sensors);
    for (var li = 0; li < 5; li++) W.box(1.2, 0.06, 0.03, M.cyan, hub.x, 0.5 + li * 0.4, hub.z + 0.52, sensors, false, false);
    W.sign('EDGE GATEWAY', 'MQTT / ZIGBEE / LORA / WiFi / BT / 433 / NB-IoT', 5.4, 1.2,
      hub.x, 3.4, hub.z + 0.6, sensors, 0, { bg: '#0d2237' });
    var spots = [];
    for (var r = 0; r < 7; r++) { spots.push([-42 + r * 6, 6.2, 13]); spots.push([-42 + r * 6, 3.4, -28]); }
    [-37.5, -12.5, 12.5, 37.5].forEach(function (dx) { spots.push([dx, 6.6, 30.8]); });
    [[6, -12], [24, -12], [41, -24], [-30, 24], [-8, 26], [20, 26], [40, 26], [46, 22], [16, 3]].forEach(function (p) {
      spots.push([p[0], 3.2, p[1]]);
    });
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
    [[-48, -20, 0], [48, -20, 0], [-48, 20, 0], [48, 20, 0], [-20, 30.5, Math.PI], [20, 30.5, Math.PI]].forEach(function (c) {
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
