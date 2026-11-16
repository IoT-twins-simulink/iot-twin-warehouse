/* ============================================================
 * ES Module 化改造：保留原 IIFE 结构，THREE / WH 命名空间改为显式 import。
 * 依赖顺序由 src/engine/start.js 统一保证。
 * ============================================================ */
import * as THREE from 'three';
import { WH } from './namespace.js';
/* ============================================================
 * textures.js — 程序化贴图库
 * 全部用 Canvas2D 现场绘制，不依赖任何外部图片，保证 file:// 离线可用。
 * 设计意图：写实感来自"表面信息密度"——接缝、噪点、标线、编号、
 * 胶带、磨损，而不是靠增加多边形数量。
 * ============================================================ */
(function (W) {
  'use strict';
  var T = THREE;
  var cache = {};

  function make(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return { c: c, x: c.getContext('2d') };
  }

  function texture(c, rx, ry, clamp, linear) {
    var t = new T.CanvasTexture(c);
    if (clamp) {
      t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
    } else {
      t.wrapS = t.wrapT = T.RepeatWrapping;
      t.repeat.set(rx || 1, ry || 1);
    }
    t.anisotropy = 16;   // 高精度各向异性过滤，斜视地面/货架时不再糊
    if (!linear) t.encoding = T.sRGBEncoding;
    return t;
  }

  // 稳定的伪随机，保证每次刷新看到的是同一座仓库
  var _seed = 20261110;
  function rnd() {
    _seed |= 0; _seed = (_seed + 0x6D2B79F5) | 0;
    var t = Math.imul(_seed ^ (_seed >>> 15), 1 | _seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // 在整块画布上撒噪点，模拟材料颗粒
  function grain(x, w, h, amount, dark) {
    var img = x.getImageData(0, 0, w, h), d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var n = (rnd() - 0.5) * amount;
      d[i] = Math.max(0, Math.min(255, d[i] + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n * (dark ? 0.8 : 1)));
    }
    x.putImageData(img, 0, 0);
  }

  function blob(x, w, h, count, color, maxR) {
    for (var i = 0; i < count; i++) {
      var px = rnd() * w, py = rnd() * h, r = 8 + rnd() * maxR;
      var g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, 6.283); x.fill();
    }
  }

  /* ---------- 1. 室内混凝土地坪 ---------- */
  function concrete() {
    var o = make(512, 512), x = o.x;
    x.fillStyle = '#b7bbbd'; x.fillRect(0, 0, 512, 512);
    blob(x, 512, 512, 34, 'rgba(88,94,98,0.10)', 46);
    blob(x, 512, 512, 22, 'rgba(255,255,255,0.09)', 34);
    grain(x, 512, 512, 22);
    // 地坪分格缝（6m 一格，按 512px 比例）
    x.strokeStyle = 'rgba(74,80,84,0.34)'; x.lineWidth = 1.6;
    for (var i = 0; i <= 512; i += 128) {
      x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 512); x.stroke();
      x.beginPath(); x.moveTo(0, i); x.lineTo(512, i); x.stroke();
    }
    return texture(o.c, 10, 6.4);
  }

  /* ---------- 2. 沥青 / 水泥硬化场 ---------- */
  function asphalt() {
    var o = make(512, 512), x = o.x;
    x.fillStyle = '#565c61'; x.fillRect(0, 0, 512, 512);
    blob(x, 512, 512, 40, 'rgba(30,34,38,0.16)', 40);
    grain(x, 512, 512, 34);
    for (var i = 0; i < 900; i++) {
      x.fillStyle = rnd() > .5 ? 'rgba(210,214,216,0.13)' : 'rgba(20,24,26,0.16)';
      x.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    return texture(o.c, 12, 10);
  }

  /* ---------- 3. 草地 ---------- */
  function grass() {
    var o = make(512, 512), x = o.x;
    x.fillStyle = '#6f8a58'; x.fillRect(0, 0, 512, 512);
    blob(x, 512, 512, 60, 'rgba(38,66,32,0.20)', 40);
    blob(x, 512, 512, 45, 'rgba(160,186,110,0.16)', 32);
    grain(x, 512, 512, 40);
    x.strokeStyle = 'rgba(44,72,36,0.22)'; x.lineWidth = 1;
    for (var i = 0; i < 2600; i++) {
      var px = rnd() * 512, py = rnd() * 512;
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + (rnd() - .5) * 4, py - 3 - rnd() * 5); x.stroke();
    }
    return texture(o.c, 24, 24);
  }

  /* ---------- 4. 瓦楞钢墙板 ---------- */
  function corrugated() {
    var o = make(256, 256), x = o.x;
    x.fillStyle = '#c9d1d6'; x.fillRect(0, 0, 256, 256);
    for (var i = 0; i < 256; i += 16) {
      var g = x.createLinearGradient(i, 0, i + 16, 0);
      g.addColorStop(0, 'rgba(52,66,76,0.30)');
      g.addColorStop(0.18, 'rgba(255,255,255,0.34)');
      g.addColorStop(0.55, 'rgba(190,202,210,0.05)');
      g.addColorStop(1, 'rgba(48,62,72,0.28)');
      x.fillStyle = g; x.fillRect(i, 0, 16, 256);
    }
    grain(x, 256, 256, 12);
    // 板缝与螺钉
    x.strokeStyle = 'rgba(60,74,84,0.28)'; x.lineWidth = 1;
    x.beginPath(); x.moveTo(0, 128); x.lineTo(256, 128); x.stroke();
    x.fillStyle = 'rgba(70,84,94,0.45)';
    for (var j = 8; j < 256; j += 16) { x.fillRect(j, 8, 2, 2); x.fillRect(j, 248, 2, 2); }
    return texture(o.c, 1, 1);
  }

  /* ---------- 5. 屋面板 ---------- */
  function roof() {
    var o = make(256, 256), x = o.x;
    x.fillStyle = '#9aa9b2'; x.fillRect(0, 0, 256, 256);
    for (var i = 0; i < 256; i += 32) {
      x.fillStyle = 'rgba(255,255,255,0.16)'; x.fillRect(i, 0, 3, 256);
      x.fillStyle = 'rgba(38,52,62,0.30)'; x.fillRect(i + 29, 0, 3, 256);
    }
    grain(x, 256, 256, 14);
    return texture(o.c, 1, 1);
  }

  /* ---------- 6. 纸箱（含胶带、标签、条码） ---------- */
  function carton() {
    var o = make(256, 256), x = o.x;
    x.fillStyle = '#c49a6c'; x.fillRect(0, 0, 256, 256);
    // 瓦楞纸横纹
    x.strokeStyle = 'rgba(120,86,52,0.14)'; x.lineWidth = 1;
    for (var y = 0; y < 256; y += 4) { x.beginPath(); x.moveTo(0, y); x.lineTo(256, y); x.stroke(); }
    grain(x, 256, 256, 20);
    // 折痕
    x.strokeStyle = 'rgba(96,66,38,0.36)'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(128, 0); x.lineTo(128, 256); x.stroke();
    // 封箱胶带
    x.fillStyle = 'rgba(226,214,178,0.88)'; x.fillRect(0, 0, 256, 26);
    x.fillStyle = 'rgba(180,164,128,0.5)'; x.fillRect(0, 24, 256, 3);
    // 物流标签
    x.fillStyle = '#f2f0e8'; x.fillRect(24, 62, 132, 92);
    x.fillStyle = '#1d2b36'; x.font = 'bold 17px monospace';
    x.fillText('SKU  A-2041', 32, 84);
    x.fillText('QTY  24 PCS', 32, 104);
    x.fillText('WHS  N-03', 32, 124);
    for (var i = 0, px = 32; i < 34; i++) {
      var bw = 1 + (i % 3 === 0 ? 2 : 1);
      x.fillStyle = i % 2 ? '#1d2b36' : '#f2f0e8';
      x.fillRect(px, 132, bw, 16); px += bw + 1;
    }
    // 易碎 / 向上标识
    x.strokeStyle = 'rgba(60,50,38,0.55)'; x.lineWidth = 2;
    x.strokeRect(190, 66, 40, 40);
    x.font = 'bold 22px monospace'; x.fillStyle = 'rgba(60,50,38,0.65)'; x.fillText('↑', 199, 96);
    return texture(o.c, 1, 1);
  }

  /* ---------- 7. 木托盘 ---------- */
  function wood() {
    var o = make(256, 256), x = o.x;
    x.fillStyle = '#b18a5c'; x.fillRect(0, 0, 256, 256);
    for (var i = 0; i < 256; i += 3) {
      x.strokeStyle = 'rgba(90,58,30,' + (0.08 + rnd() * 0.16).toFixed(2) + ')';
      x.lineWidth = 1 + rnd();
      x.beginPath(); x.moveTo(0, i + rnd() * 3); x.lineTo(256, i + rnd() * 3); x.stroke();
    }
    grain(x, 256, 256, 22);
    return texture(o.c, 1, 1);
  }

  /* ---------- 8. 集装箱侧板 ---------- */
  function container() {
    var o = make(512, 256), x = o.x;
    x.fillStyle = '#2f5f7e'; x.fillRect(0, 0, 512, 256);
    for (var i = 0; i < 512; i += 22) {
      var g = x.createLinearGradient(i, 0, i + 22, 0);
      g.addColorStop(0, 'rgba(10,30,44,0.42)');
      g.addColorStop(.35, 'rgba(190,220,236,0.22)');
      g.addColorStop(1, 'rgba(10,30,44,0.38)');
      x.fillStyle = g; x.fillRect(i, 0, 22, 256);
    }
    grain(x, 512, 256, 16);
    x.fillStyle = 'rgba(240,244,246,0.86)'; x.font = 'bold 34px monospace';
    x.fillText('WHSU 304 117-8', 40, 100);
    x.font = '18px monospace'; x.fillText('40 HC  /  26 000 KG', 40, 132);
    x.fillStyle = 'rgba(255,255,255,0.13)'; x.fillRect(0, 0, 512, 12);
    return texture(o.c, 1, 1);
  }

  /* ---------- 9. 厂区总平面（道路 / 停车 / 绿化 / 标线） ----------
   * 一整张图铺在 260 × 200 的场地上：坐标与 3D 世界一一对应。
   * X 世界 -130..130 → U 0..2048，Z 世界 -100..100 → V 0..1600（V 向下 = Z 增大）
   */
  function yardMap() {
    // 物理画布放大 1.5 倍，绘制仍用原逻辑坐标：等比提升清晰度且不必改任何绘图数值
    var S = 1.5, LW = 2048, LH = 1600, w = 3072, h = 2400;
    var o = make(w, h), x = o.x;
    x.scale(S, S);
    var X = function (wx) { return (wx + 130) / 260 * LW; };
    var Z = function (wz) { return (wz + 100) / 200 * LH; };
    var rect = function (x0, z0, x1, z1, color) {
      x.fillStyle = color;
      x.fillRect(X(x0), Z(z0), X(x1) - X(x0), Z(z1) - Z(z0));
    };
    // 草地底 + 噪点
    x.fillStyle = '#6f8a58'; x.fillRect(0, 0, LW, LH);
    blob(x, LW, LH, 220, 'rgba(40,66,34,0.16)', 90);
    grain(x, w, h, 16);
    // 全场地硬化区
    rect(-118, -78, 118, 92, '#8a9094');
    // 主环道（深色沥青）
    rect(-118, 44, 118, 78, '#4f555a');
    rect(-118, -78, -92, 92, '#4f555a');
    rect(92, -78, 118, 92, '#4f555a');
    rect(-118, -78, 118, -56, '#4f555a');
    // 沥青颗粒
    x.save(); x.globalAlpha = .22; grain(x, w, h, 26); x.restore();
    // 月台前作业区水泥
    rect(-58, 34, 58, 44, '#9ba0a3');
    // 道路中心虚线
    x.strokeStyle = 'rgba(240,226,150,0.85)'; x.lineWidth = 4; x.setLineDash([26, 22]);
    x.beginPath(); x.moveTo(X(-88), Z(61)); x.lineTo(X(88), Z(61)); x.stroke();
    x.beginPath(); x.moveTo(X(-105), Z(-66)); x.lineTo(X(105), Z(-66)); x.stroke();
    x.setLineDash([]);
    // 边缘实线
    x.strokeStyle = 'rgba(235,238,240,0.72)'; x.lineWidth = 3;
    x.strokeRect(X(-118), Z(48), X(118) - X(-118), Z(76) - Z(48));
    // 货车泊位（月台前 4 个）
    x.strokeStyle = 'rgba(246,196,72,0.92)'; x.lineWidth = 4;
    [-37, -13, 11, 35].forEach(function (cx, i) {
      x.strokeRect(X(cx - 8.6), Z(36), X(cx + 8.6) - X(cx - 8.6), Z(64) - Z(36));
      x.fillStyle = 'rgba(246,196,72,0.85)'; x.font = 'bold 26px monospace';
      x.fillText('D' + (i + 1), X(cx - 1.4), Z(41));
    });
    // 装卸安全黄黑警戒带
    for (var i = -58; i < 58; i += 3.2) {
      x.fillStyle = (Math.floor((i + 58) / 3.2) % 2) ? '#e8b62c' : '#2a2e31';
      x.fillRect(X(i), Z(33.2), X(i + 3.2) - X(i), Z(34.8) - Z(33.2));
    }
    // 小客车停车位
    x.strokeStyle = 'rgba(238,240,242,0.8)'; x.lineWidth = 3;
    for (var p = 0; p < 8; p++) {
      var px = -76 + p * 6.5;
      x.strokeRect(X(px), Z(-44), X(px + 5.6) - X(px), Z(-33) - Z(-44));
    }
    // 斑马线（园区入口）
    for (var q = 0; q < 9; q++) {
      x.fillStyle = 'rgba(244,246,248,0.86)';
      x.fillRect(X(-2 + q * 2.6), Z(78), X(1.4 + q * 2.6) - X(-2 + q * 2.6), Z(88) - Z(78));
    }
    // 绿化隔离带
    rect(-88, 28, -62, 32, '#5f7c4c'); rect(62, 28, 88, 32, '#5f7c4c');
    rect(-88, -52, -62, -48, '#5f7c4c'); rect(62, -52, 88, -48, '#5f7c4c');
    // 场地说明文字
    x.fillStyle = 'rgba(236,240,242,0.55)'; x.font = 'bold 22px monospace';
    x.fillText('HEAVY VEHICLE ROUTE  /  HEAVY VEHICLE ROUTE', X(-86), Z(72));
    x.fillText('P  STAFF PARKING', X(-78), Z(-31));
    x.fillText('CONTAINER YARD', X(64), Z(-14));
    // 方向箭头
    x.fillStyle = 'rgba(240,244,246,0.65)';
    [-60, -20, 20, 60].forEach(function (ax) {
      var sx = X(ax), sy = Z(58);
      x.beginPath(); x.moveTo(sx + 34, sy); x.lineTo(sx - 6, sy - 14); x.lineTo(sx - 6, sy - 5);
      x.lineTo(sx - 34, sy - 5); x.lineTo(sx - 34, sy + 5); x.lineTo(sx - 6, sy + 5);
      x.lineTo(sx - 6, sy + 14); x.closePath(); x.fill();
    });
    return texture(o.c, 1, 1, true);
  }

  /* ---------- 10. 库内地面标线（透明叠加层） ----------
   * 世界：X -50..50 → 0..2048，Z -32..32 → 0..1280
   */
  function floorMarkings() {
    var S = 1.5, LW = 2048, LH = 1280, w = 3072, h = 1920;
    var o = make(w, h), x = o.x;
    x.scale(S, S);
    var X = function (wx) { return (wx + 50) / 100 * LW; };
    var Z = function (wz) { return (wz + 32) / 64 * LH; };
    x.clearRect(0, 0, LW, LH);
    function box(x0, z0, x1, z1, color) {
      x.fillStyle = color; x.fillRect(X(x0), Z(z0), X(x1) - X(x0), Z(z1) - Z(z0));
    }
    // 六大功能区底色（极淡，不破坏混凝土地坪质感）
    box(-48, -30, -1, 18, 'rgba(53,197,241,0.055)');   // A 货仓区
    box(2, -30, 30, 2, 'rgba(120,190,235,0.075)');     // B 冷链区
    box(34, -30, 48, 2, 'rgba(255,98,87,0.060)');      // F 安防区
    box(2, 4, 48, 18, 'rgba(70,214,160,0.050)');       // E 机柜办公
    box(-48, 20, 28, 30, 'rgba(246,196,72,0.055)');    // C 分拣区
    box(30, 20, 48, 30, 'rgba(70,214,160,0.070)');     // D 人员管理
    // 主通道（南北向）黄线
    x.strokeStyle = 'rgba(238,186,44,0.92)'; x.lineWidth = 6;
    [-2, 2, 28, 30, -46].forEach(function (lx) {
      x.beginPath(); x.moveTo(X(lx), Z(-30)); x.lineTo(X(lx), Z(30)); x.stroke();
    });
    // 货架排位框 + 库位编号
    x.strokeStyle = 'rgba(240,196,60,0.55)'; x.lineWidth = 3;
    x.fillStyle = 'rgba(240,226,150,0.78)'; x.font = 'bold 20px monospace';
    for (var r = 0; r < 7; r++) {
      var cx = -42 + r * 6;
      x.strokeRect(X(cx - 2.1), Z(-28), X(cx + 2.1) - X(cx - 2.1), Z(13) - Z(-28));
      for (var b = 0; b < 8; b++) {
        var bz = -27 + b * 5;
        x.fillText('A' + String(r + 1).padStart(2, '0') + '-' + String(b + 1).padStart(2, '0'), X(cx - 1.9), Z(bz + 1.6));
      }
    }
    // 横向消防通道（斜纹）
    x.save();
    x.beginPath(); x.rect(X(-48), Z(14), X(48) - X(-48), Z(17) - Z(14)); x.clip();
    for (var s = -50; s < 50; s += 2.4) {
      x.fillStyle = (Math.round(s) % 2 === 0) ? 'rgba(232,182,44,0.30)' : 'rgba(40,44,46,0.20)';
      x.beginPath();
      x.moveTo(X(s), Z(14)); x.lineTo(X(s + 1.2), Z(14));
      x.lineTo(X(s + 3.4), Z(17)); x.lineTo(X(s + 2.2), Z(17)); x.closePath(); x.fill();
    }
    x.restore();
    // 分拣区箭头与工位框
    x.fillStyle = 'rgba(246,196,72,0.75)';
    [-38, -20, -2, 16].forEach(function (ax) {
      x.fillRect(X(ax), Z(18), X(ax + 12) - X(ax), 4);
      x.beginPath(); x.moveTo(X(ax + 14), Z(19)); x.lineTo(X(ax + 10), Z(18)); x.lineTo(X(ax + 10), Z(20)); x.fill();
    });
    // 分区大字
    x.font = 'bold 94px monospace';
    [['A', -24, 6, 'rgba(53,197,241,0.22)'], ['B', 16, -14, 'rgba(120,190,235,0.26)'],
     ['F', 41, -14, 'rgba(255,120,110,0.22)'], ['E', 25, 11, 'rgba(70,214,160,0.20)'],
     ['C', -20, 26, 'rgba(246,196,72,0.22)'], ['D', 39, 26, 'rgba(70,214,160,0.24)']].forEach(function (a) {
      x.fillStyle = a[3]; x.fillText(a[0], X(a[1]), Z(a[2]));
    });
    x.font = 'bold 30px monospace'; x.fillStyle = 'rgba(236,244,248,0.42)';
    x.fillText('A  货仓区 / 储存环境感知', X(-46), Z(-29.4));
    x.fillText('B  冷链区 / 2~8 C', X(3), Z(-29.4));
    x.fillText('F  安防联动区', X(35), Z(-29.4));
    x.fillText('E  机柜 & 人工核验办公', X(3), Z(5));
    x.fillText('C  出入库与分拣', X(-46), Z(21));
    x.fillText('D  人员管理 / 打卡门禁', X(31), Z(21));
    return texture(o.c, 1, 1, true);
  }

  /* ---------- 11. 通用标牌 ---------- */
  function sign(title, sub, opt) {
    opt = opt || {};
    var o = make(512, 160), x = o.x;
    x.fillStyle = opt.bg || '#0d2a44'; x.fillRect(0, 0, 512, 160);
    x.fillStyle = opt.bar || '#35c5f1'; x.fillRect(0, 0, 10, 160);
    x.fillStyle = opt.fg || '#eaf5fb';
    x.font = 'bold 46px "Microsoft YaHei", sans-serif'; x.fillText(title, 32, 68);
    x.fillStyle = opt.sub || 'rgba(190,220,238,0.78)';
    x.font = '22px monospace'; x.fillText(sub || '', 34, 112);
    x.strokeStyle = 'rgba(120,190,230,0.4)'; x.lineWidth = 2; x.strokeRect(1, 1, 510, 158);
    return texture(o.c, 1, 1, true);
  }

  /* ---------- 12. 现场数字看板 / 冷库温控屏 ---------- */
  function screen(kind) {
    var o = make(512, 288), x = o.x;
    x.fillStyle = '#071a2b'; x.fillRect(0, 0, 512, 288);
    x.strokeStyle = 'rgba(53,197,241,0.34)'; x.lineWidth = 2; x.strokeRect(8, 8, 496, 272);
    x.fillStyle = '#35c5f1'; x.font = 'bold 24px monospace';
    if (kind === 'cold') {
      x.fillText('B  COLD CHAIN  /  冷链区', 26, 46);
      x.font = 'bold 96px monospace'; x.fillStyle = '#7ee6ff'; x.fillText('4.2 C', 26, 158);
      x.font = '22px monospace'; x.fillStyle = '#8fb6cd';
      x.fillText('HUM  62 %     SET  2~8 C', 28, 202);
      x.fillStyle = '#45d6a0'; x.fillRect(28, 226, 456, 6);
      x.fillStyle = '#45d6a0'; x.font = '20px monospace'; x.fillText('NORMAL  /  R02 R11 ONLINE', 28, 262);
    } else if (kind === 'access') {
      x.fillText('D  ACCESS CONTROL', 26, 46);
      x.font = 'bold 40px monospace'; x.fillStyle = '#eaf5fb'; x.fillText('通行  128', 26, 108);
      x.font = '20px monospace'; x.fillStyle = '#8fb6cd';
      x.fillText('RFID 125K  /  2.4G RTLS', 28, 146);
      x.fillText('08:42  张工    IN   OK', 28, 184);
      x.fillText('08:43  李工    IN   OK', 28, 216);
      x.fillText('08:45  皖A·62  OUT  OK', 28, 248);
    } else {
      x.fillText('WAREHOUSE  OPERATIONS  BOARD', 26, 46);
      x.font = 'bold 42px monospace'; x.fillStyle = '#eaf5fb'; x.fillText('今日作业  1,284', 26, 108);
      x.fillStyle = '#45d6a0'; x.font = '22px monospace'; x.fillText('入库 462   出库 517   盘点 305', 28, 150);
      x.fillStyle = '#ffb23f'; x.fillText('月台 D1 D2 作业中   D3 待泊', 28, 190);
      x.fillStyle = '#35c5f1'; x.fillText('设备在线 304 / 304    链路 112', 28, 230);
      x.fillStyle = 'rgba(53,197,241,0.5)'; x.fillRect(26, 252, 460, 3);
    }
    return texture(o.c, 1, 1, true);
  }

  /* ---------- 13. 天空渐变 ---------- */
  function sky() {
    var o = make(16, 512), x = o.x;
    var g = x.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0.00, '#3d7bb5');
    g.addColorStop(0.34, '#7fb2d8');
    g.addColorStop(0.62, '#b9d5e7');
    g.addColorStop(0.82, '#dbe8ee');
    g.addColorStop(1.00, '#e9eef0');
    x.fillStyle = g; x.fillRect(0, 0, 16, 512);
    return texture(o.c, 1, 1, true);
  }

  /* ---------- 14. 地坪凹凸贴图（线性空间，仅用于 bumpMap） ---------- */
  function bump() {
    var o = make(512, 512), x = o.x;
    x.fillStyle = '#808080'; x.fillRect(0, 0, 512, 512);
    for (var i = 0; i < 26000; i++) {
      var v = Math.floor(96 + rnd() * 116);
      x.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
      x.fillRect(rnd() * 512, rnd() * 512, 2, 2);
    }
    x.strokeStyle = '#4c4c4c'; x.lineWidth = 2;
    for (var p = 0; p <= 512; p += 128) {
      x.beginPath(); x.moveTo(p, 0); x.lineTo(p, 512); x.stroke();
      x.beginPath(); x.moveTo(0, p); x.lineTo(512, p); x.stroke();
    }
    grain(x, 512, 512, 16);
    return texture(o.c, 10, 6.4, false, true);   // linear=true：凹凸图不做 sRGB 解码
  }

  /* ---------- 懒加载导出 ---------- */
  W.tex = {
    get: function (name) {
      if (!cache[name]) {
        var fn = {
          concrete: concrete, asphalt: asphalt, grass: grass, corrugated: corrugated,
          roof: roof, carton: carton, wood: wood, container: container,
          yardMap: yardMap, floorMarkings: floorMarkings, sky: sky, bump: bump
        }[name];
        if (!fn) throw new Error('未知贴图: ' + name);
        cache[name] = fn();
      }
      return cache[name];
    },
    sign: sign,
    screen: screen,
    rnd: rnd
  };
})(WH);
