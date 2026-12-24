/* ============================================================
 * textures.js — V6.0 工业级 PBR 程序化贴图库（Albedo + Normal + Roughness）
 *
 * 全部由 Canvas2D + Sobel 法线滤镜现场生成，离线可用。
 * 1) 修复 V5.0 扩容后 yardMap（360×260m）与 floorMarkings（160×96m）错位问题；
 * 2) 为地坪 / 彩钢墙板 / 屋面 / 沥青 / 集装箱 / 纸箱 / 木托盘 / 冷库板 /
 *    机房防静电地板 生成完整法线图与粗糙度贴图；
 * 3) 提供 W.tex.dynamicScreen() 供 3D 现场屏幕实时刷新。
 * ============================================================ */
import * as THREE from 'three';
import { WH } from './namespace.js';

(function (W) {
  'use strict';
  var T = THREE;
  var cache = {};
  var heightCanvases = {};

  function make(w, h) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return { c: c, x: c.getContext('2d', { willReadFrequently: true }) };
  }

  function texture(c, rx, ry, clamp, linear) {
    var t = new T.CanvasTexture(c);
    if (clamp) {
      t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
    } else {
      t.wrapS = t.wrapT = T.RepeatWrapping;
      t.repeat.set(rx || 1, ry || 1);
    }
    t.anisotropy = 16;
    if (!linear) t.encoding = T.sRGBEncoding;
    return t;
  }

  // 稳定伪随机
  var _seed = 20261217;
  function rnd() {
    _seed |= 0;
    _seed = (_seed + 0x6D2B79F5) | 0;
    var t = Math.imul(_seed ^ (_seed >>> 15), 1 | _seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function grain(x, w, h, amount, dark) {
    var img = x.getImageData(0, 0, w, h);
    var d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var n = (rnd() - 0.5) * amount;
      d[i] = Math.max(0, Math.min(255, d[i] + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n * (dark ? 0.85 : 1)));
    }
    x.putImageData(img, 0, 0);
  }

  function blob(x, w, h, count, color, maxR) {
    for (var i = 0; i < count; i++) {
      var px = rnd() * w;
      var py = rnd() * h;
      var r = 8 + rnd() * maxR;
      var g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g;
      x.beginPath();
      x.arc(px, py, r, 0, 6.283);
      x.fill();
    }
  }

  /* 3×3 Sobel 滤波器：由亮度高度图生成切线空间法线贴图（线性空间） */
  function heightToNormal(srcCanvas, strength, rx, ry, clamp) {
    var w = srcCanvas.width;
    var h = srcCanvas.height;
    var sctx = srcCanvas.getContext('2d', { willReadFrequently: true });
    var src = sctx.getImageData(0, 0, w, h).data;
    var outObj = make(w, h);
    var outImg = outObj.x.createImageData(w, h);
    var dst = outImg.data;
    var str = strength === undefined ? 2.2 : strength;

    function lum(px, py) {
      var xx = ((px % w) + w) % w;
      var yy = ((py % h) + h) % h;
      var idx = (yy * w + xx) * 4;
      return (src[idx] * 0.299 + src[idx + 1] * 0.587 + src[idx + 2] * 0.114) / 255;
    }

    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var tl = lum(x - 1, y - 1);
        var t = lum(x, y - 1);
        var tr = lum(x + 1, y - 1);
        var l = lum(x - 1, y);
        var r = lum(x + 1, y);
        var bl = lum(x - 1, y + 1);
        var b = lum(x, y + 1);
        var br = lum(x + 1, y + 1);

        var dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
        var dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
        var nx = -dx * str;
        var ny = -dy * str;
        var nz = 1.0;
        var len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        var i4 = (y * w + x) * 4;
        dst[i4] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
        dst[i4 + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
        dst[i4 + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
        dst[i4 + 3] = 255;
      }
    }
    outObj.x.putImageData(outImg, 0, 0);
    return texture(outObj.c, rx, ry, clamp, true);
  }

  /* 粗糙度贴图：将亮度映射到 [minR, maxR]（线性空间） */
  function makeRoughness(srcCanvas, minR, maxR, rx, ry, clamp, invert) {
    var w = srcCanvas.width;
    var h = srcCanvas.height;
    var src = srcCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
    var outObj = make(w, h);
    var outImg = outObj.x.createImageData(w, h);
    var dst = outImg.data;
    for (var i = 0; i < src.length; i += 4) {
      var l = (src[i] * 0.299 + src[i + 1] * 0.587 + src[i + 2] * 0.114) / 255;
      if (invert) l = 1 - l;
      var v = Math.round((minR + l * (maxR - minR)) * 255);
      dst[i] = v;
      dst[i + 1] = v;
      dst[i + 2] = v;
      dst[i + 3] = 255;
    }
    outObj.x.putImageData(outImg, 0, 0);
    return texture(outObj.c, rx, ry, clamp, true);
  }

  /* ---------- 1. 室内金刚砂混凝土地坪（含伸缩缝 + 微光泽磨损） ---------- */
  function concrete() {
    var o = make(512, 512), x = o.x;
    x.fillStyle = '#7d8489';
    x.fillRect(0, 0, 512, 512);
    blob(x, 512, 512, 42, 'rgba(42,48,54,0.16)', 52);
    blob(x, 512, 512, 28, 'rgba(175,184,190,0.11)', 38);
    // 叉车与轮胎微磨痕
    x.strokeStyle = 'rgba(48,54,60,0.08)';
    x.lineWidth = 5;
    for (var t = 0; t < 12; t++) {
      var y = rnd() * 512;
      x.beginPath();
      x.moveTo(0, y);
      x.bezierCurveTo(170, y + (rnd() - 0.5) * 16, 340, y + (rnd() - 0.5) * 16, 512, y);
      x.stroke();
    }
    grain(x, 512, 512, 20);
    // 伸缩缝（128px 一格）
    x.strokeStyle = 'rgba(34,39,43,0.52)';
    x.lineWidth = 2;
    for (var i = 0; i <= 512; i += 128) {
      x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 512); x.stroke();
      x.beginPath(); x.moveTo(0, i); x.lineTo(512, i); x.stroke();
      x.strokeStyle = 'rgba(176,184,190,0.14)';
      x.lineWidth = 1;
      x.beginPath(); x.moveTo(i + 2, 0); x.lineTo(i + 2, 512); x.stroke();
      x.beginPath(); x.moveTo(0, i + 2); x.lineTo(512, i + 2); x.stroke();
      x.strokeStyle = 'rgba(34,39,43,0.52)';
      x.lineWidth = 2;
    }
    heightCanvases.concrete = o.c;
    return texture(o.c, 16, 9.6);
  }

  /* ---------- 2. 颗粒沥青 ---------- */
  function asphalt() {
    var o = make(512, 512), x = o.x;
    x.fillStyle = '#3c4146';
    x.fillRect(0, 0, 512, 512);
    blob(x, 512, 512, 48, 'rgba(20,23,26,0.22)', 44);
    blob(x, 512, 512, 24, 'rgba(84,90,96,0.14)', 36);
    grain(x, 512, 512, 34);
    for (var i = 0; i < 1100; i++) {
      x.fillStyle = rnd() > 0.5 ? 'rgba(180,186,192,0.14)' : 'rgba(16,18,20,0.22)';
      x.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    heightCanvases.asphalt = o.c;
    return texture(o.c, 14, 12);
  }

  /* ---------- 3. 去饱和写实草坪 ---------- */
  function grass() {
    var o = make(512, 512), x = o.x;
    x.fillStyle = '#4d613e';
    x.fillRect(0, 0, 512, 512);
    blob(x, 512, 512, 70, 'rgba(28,44,22,0.26)', 48);
    blob(x, 512, 512, 45, 'rgba(116,132,84,0.18)', 36);
    blob(x, 512, 512, 24, 'rgba(92,82,62,0.14)', 28);
    grain(x, 512, 512, 32);
    x.strokeStyle = 'rgba(32,50,24,0.24)';
    x.lineWidth = 1;
    for (var i = 0; i < 2400; i++) {
      var px = rnd() * 512;
      var py = rnd() * 512;
      x.beginPath();
      x.moveTo(px, py);
      x.lineTo(px + (rnd() - 0.5) * 4, py - 3 - rnd() * 5);
      x.stroke();
    }
    return texture(o.c, 28, 28);
  }

  /* ---------- 4. 压型瓦楞彩钢墙板（RAL 7035 冷灰） ---------- */
  function corrugated() {
    var o = make(256, 256), x = o.x;
    x.fillStyle = '#adb6bd';
    x.fillRect(0, 0, 256, 256);
    for (var i = 0; i < 256; i += 16) {
      var g = x.createLinearGradient(i, 0, i + 16, 0);
      g.addColorStop(0.00, 'rgba(42,52,60,0.34)');
      g.addColorStop(0.20, 'rgba(240,246,250,0.32)');
      g.addColorStop(0.55, 'rgba(168,178,186,0.06)');
      g.addColorStop(1.00, 'rgba(38,48,56,0.30)');
      x.fillStyle = g;
      x.fillRect(i, 0, 16, 256);
    }
    grain(x, 256, 256, 10);
    // 水平搭接缝 + 自攻螺钉
    x.strokeStyle = 'rgba(42,52,60,0.38)';
    x.lineWidth = 1.5;
    x.beginPath(); x.moveTo(0, 128); x.lineTo(256, 128); x.stroke();
    x.fillStyle = 'rgba(54,66,76,0.58)';
    for (var j = 8; j < 256; j += 16) {
      x.fillRect(j - 1, 6, 3, 3);
      x.fillRect(j - 1, 132, 3, 3);
      x.fillRect(j - 1, 246, 3, 3);
    }
    heightCanvases.corrugated = o.c;
    return texture(o.c, 2, 1);
  }

  /* ---------- 5. 屋面压型钢板 ---------- */
  function roof() {
    var o = make(256, 256), x = o.x;
    x.fillStyle = '#7b868e';
    x.fillRect(0, 0, 256, 256);
    for (var i = 0; i < 256; i += 32) {
      x.fillStyle = 'rgba(230,238,244,0.18)';
      x.fillRect(i, 0, 4, 256);
      x.fillStyle = 'rgba(30,40,48,0.38)';
      x.fillRect(i + 28, 0, 4, 256);
    }
    grain(x, 256, 256, 14);
    heightCanvases.roof = o.c;
    return texture(o.c, 4, 2);
  }

  /* ---------- 6. 牛皮瓦楞纸箱 ---------- */
  function carton() {
    var o = make(256, 256), x = o.x;
    x.fillStyle = '#b68e60';
    x.fillRect(0, 0, 256, 256);
    x.strokeStyle = 'rgba(92,64,36,0.16)';
    x.lineWidth = 1;
    for (var y = 0; y < 256; y += 4) {
      x.beginPath(); x.moveTo(0, y); x.lineTo(256, y); x.stroke();
    }
    grain(x, 256, 256, 22);
    x.strokeStyle = 'rgba(72,48,26,0.38)';
    x.lineWidth = 2;
    x.beginPath(); x.moveTo(128, 0); x.lineTo(128, 256); x.stroke();
    // 封箱胶带
    x.fillStyle = 'rgba(218,204,166,0.88)';
    x.fillRect(0, 0, 256, 24);
    x.fillStyle = 'rgba(154,138,104,0.52)';
    x.fillRect(0, 23, 256, 3);
    // 物流面单
    x.fillStyle = '#ece9df';
    x.fillRect(24, 62, 134, 92);
    x.fillStyle = '#1c262f';
    x.font = 'bold 16px monospace';
    x.fillText('SKU  A-2041', 32, 84);
    x.fillText('QTY  24 PCS', 32, 104);
    x.fillText('WHS  N-03', 32, 124);
    for (var i = 0, px = 32; i < 34; i++) {
      var bw = 1 + (i % 3 === 0 ? 2 : 1);
      x.fillStyle = i % 2 ? '#1c262f' : '#ece9df';
      x.fillRect(px, 132, bw, 16);
      px += bw + 1;
    }
    x.strokeStyle = 'rgba(48,40,30,0.55)';
    x.lineWidth = 2;
    x.strokeRect(190, 66, 40, 40);
    x.font = 'bold 22px monospace';
    x.fillStyle = 'rgba(48,40,30,0.65)';
    x.fillText('↑', 199, 96);
    heightCanvases.carton = o.c;
    return texture(o.c, 1, 1);
  }

  /* ---------- 7. 实木托盘 ---------- */
  function wood() {
    var o = make(256, 256), x = o.x;
    x.fillStyle = '#9e794c';
    x.fillRect(0, 0, 256, 256);
    for (var i = 0; i < 256; i += 3) {
      x.strokeStyle = 'rgba(72,46,22,' + (0.10 + rnd() * 0.18).toFixed(2) + ')';
      x.lineWidth = 1 + rnd();
      x.beginPath(); x.moveTo(0, i + rnd() * 3); x.lineTo(256, i + rnd() * 3); x.stroke();
    }
    // 拼接板缝
    x.fillStyle = 'rgba(46,30,16,0.38)';
    x.fillRect(0, 84, 256, 2);
    x.fillRect(0, 170, 256, 2);
    grain(x, 256, 256, 22);
    heightCanvases.wood = o.c;
    return texture(o.c, 1, 1);
  }

  /* ---------- 8. 集装箱压型侧板 ---------- */
  function container() {
    var o = make(512, 256), x = o.x;
    x.fillStyle = '#2c536e';
    x.fillRect(0, 0, 512, 256);
    for (var i = 0; i < 512; i += 22) {
      var g = x.createLinearGradient(i, 0, i + 22, 0);
      g.addColorStop(0, 'rgba(8,22,34,0.48)');
      g.addColorStop(0.35, 'rgba(180,210,228,0.20)');
      g.addColorStop(1, 'rgba(8,22,34,0.42)');
      x.fillStyle = g;
      x.fillRect(i, 0, 22, 256);
    }
    blob(x, 512, 256, 22, 'rgba(20,28,34,0.16)', 38);
    grain(x, 512, 256, 16);
    x.fillStyle = 'rgba(232,238,242,0.84)';
    x.font = 'bold 32px monospace';
    x.fillText('WHSU 304 117-8', 40, 100);
    x.font = '18px monospace';
    x.fillText('40 HC  /  26 000 KG', 40, 132);
    x.fillStyle = 'rgba(255,255,255,0.11)';
    x.fillRect(0, 0, 512, 10);
    x.fillRect(0, 246, 512, 10);
    heightCanvases.container = o.c;
    return texture(o.c, 1, 1);
  }

  /* ---------- 9. 冷库 PIR 保温夹芯板 ---------- */
  function coldPanel() {
    var o = make(256, 256), x = o.x;
    x.fillStyle = '#c9d4dc';
    x.fillRect(0, 0, 256, 256);
    for (var i = 0; i < 256; i += 64) {
      x.fillStyle = 'rgba(70,86,98,0.26)';
      x.fillRect(i, 0, 2, 256);
      x.fillStyle = 'rgba(255,255,255,0.34)';
      x.fillRect(i + 2, 0, 2, 256);
    }
    grain(x, 256, 256, 8);
    heightCanvases.coldPanel = o.c;
    return texture(o.c, 4, 2);
  }

  /* ---------- 10. 机房 600×600mm 防静电架空地板 ---------- */
  function raisedFloor() {
    var o = make(256, 256), x = o.x;
    x.fillStyle = '#485660';
    x.fillRect(0, 0, 256, 256);
    blob(x, 256, 256, 12, 'rgba(30,38,44,0.18)', 30);
    grain(x, 256, 256, 10);
    x.strokeStyle = 'rgba(18,24,28,0.68)';
    x.lineWidth = 3;
    x.strokeRect(1.5, 1.5, 253, 253);
    x.beginPath();
    x.moveTo(128, 0); x.lineTo(128, 256);
    x.moveTo(0, 128); x.lineTo(256, 128);
    x.stroke();
    // 通风冲孔格栅块
    x.fillStyle = 'rgba(18,24,28,0.52)';
    for (var px = 148; px < 240; px += 12) {
      for (var py = 20; py < 110; py += 12) {
        x.fillRect(px, py, 5, 5);
      }
    }
    heightCanvases.raisedFloor = o.c;
    return texture(o.c, 16, 16);
  }

  /* ---------- 11. 厂区总平面（精确匹配 V5.0 360×260m 坐标系） ----------
   * 世界坐标：X -180..180 → 0..LW，Z -130..130 → 0..LH
   */
  function yardMap() {
    var S = 1.5, LW = 2400, LH = 1733;
    var w = Math.round(LW * S), h = Math.round(LH * S);
    var o = make(w, h), x = o.x;
    x.scale(S, S);
    var X = function (wx) { return (wx + 180) / 360 * LW; };
    var Z = function (wz) { return (wz + 130) / 260 * LH; };
    var rect = function (x0, z0, x1, z1, color) {
      x.fillStyle = color;
      x.fillRect(X(x0), Z(z0), X(x1) - X(x0), Z(z1) - Z(z0));
    };

    // 园区绿化草地底
    x.fillStyle = '#4d613e';
    x.fillRect(0, 0, LW, LH);
    blob(x, LW, LH, 260, 'rgba(26,42,20,0.22)', 110);
    blob(x, LW, LH, 140, 'rgba(104,122,74,0.16)', 80);

    // 内部硬质水泥场地（围栏内侧）
    rect(-158, -108, 158, 108, '#666c71');

    // 1) 主环道（深色沥青：匹配 truck ring [-145..145, -86..74]）
    rect(-156, 62, 156, 88, '#3b4045');       // 南环道 z=74
    rect(-156, -98, 156, -72, '#3b4045');     // 北环道 z=-86
    rect(-156, -98, -132, 88, '#3b4045');     // 西环道 x=-145
    rect(132, -98, 156, 88, '#3b4045');       // 东环道 x=145

    // 南侧主出入口通道（x -24..24, z 84..130）
    rect(-24, 84, 24, 130, '#3b4045');
    // 北侧备用入口（x -24..24, z -130..-98）
    rect(-24, -130, 24, -98, '#3b4045');

    // 2) 月台前重型水泥作业区（x -86..86, z 48..65）
    rect(-86, 48, 86, 65, '#767c80');

    // 3) 集装箱堆场水泥硬化坪（x 108..154, z -44..14）
    rect(108, -44, 154, 14, '#70767a');

    // 4) 员工停车场沥青坪（x -142..-116, z -48..-22）
    rect(-144, -48, -114, -22, '#41464b');

    // 5) 绿化隔离带（路旁草坪岛）
    rect(-132, 56, -90, 61, '#4a5f3c');
    rect(90, 56, 132, 61, '#4a5f3c');
    rect(-132, -68, -90, -62, '#4a5f3c');
    rect(90, -68, 132, -62, '#4a5f3c');

    // 噪点纹理叠加
    grain(x, w, h, 14);

    // 6) 道路中心黄虚线
    x.strokeStyle = 'rgba(222,182,76,0.78)';
    x.lineWidth = 3.5;
    x.setLineDash([24, 20]);
    x.beginPath(); x.moveTo(X(-144), Z(74)); x.lineTo(X(144), Z(74)); x.stroke();
    x.beginPath(); x.moveTo(X(-144), Z(-85)); x.lineTo(X(144), Z(-85)); x.stroke();
    x.beginPath(); x.moveTo(X(-144), Z(-85)); x.lineTo(X(-144), Z(74)); x.stroke();
    x.beginPath(); x.moveTo(X(144), Z(-85)); x.lineTo(X(144), Z(74)); x.stroke();
    x.beginPath(); x.moveTo(X(0), Z(88)); x.lineTo(X(0), Z(128)); x.stroke();
    x.setLineDash([]);

    // 道路边缘白线
    x.strokeStyle = 'rgba(224,228,232,0.58)';
    x.lineWidth = 2.5;
    x.strokeRect(X(-155), Z(-97), X(155) - X(-155), Z(87) - Z(-97));

    // 7) 6 个月台货车泊位 D1..D6（精确对应 DOORS = [-60, -36, -12, 12, 36, 60]）
    x.strokeStyle = 'rgba(232,180,58,0.86)';
    x.lineWidth = 3.5;
    [-60, -36, -12, 12, 36, 60].forEach(function (cx, i) {
      x.strokeRect(X(cx - 5.2), Z(55), X(cx + 5.2) - X(cx - 5.2), Z(72) - Z(55));
      x.fillStyle = 'rgba(232,180,58,0.85)';
      x.font = 'bold 22px monospace';
      x.fillText('D' + (i + 1), X(cx - 1.5), Z(60.5));
    });

    // 8) 员工停车位（对应 x -136..-122, z -42..-30）
    x.strokeStyle = 'rgba(230,234,238,0.75)';
    x.lineWidth = 2.5;
    [-42, -30].forEach(function (pz) {
      [-136, -129, -122].forEach(function (px2) {
        x.strokeRect(X(px2 - 2.6), Z(pz - 1.6), X(px2 + 2.6) - X(px2 - 2.6), Z(pz + 1.6) - Z(pz - 1.6));
      });
    });

    // 9) 主大门斑马线（z=92..97）
    for (var q = 0; q < 10; q++) {
      x.fillStyle = 'rgba(236,240,244,0.82)';
      var zx0 = -16 + q * 3.4;
      x.fillRect(X(zx0), Z(92), X(zx0 + 1.8) - X(zx0), Z(97) - Z(92));
    }

    // 10) 场地地面喷漆字样 & 引导箭头
    x.fillStyle = 'rgba(226,232,236,0.42)';
    x.font = 'bold 20px monospace';
    x.fillText('HEAVY VEHICLE ROUTE', X(-108), Z(81));
    x.fillText('HEAVY VEHICLE ROUTE', X(42), Z(81));
    x.fillText('STAFF PARKING', X(-140), Z(-24));
    x.fillText('CONTAINER BUFFER', X(112), Z(-40));

    x.fillStyle = 'rgba(230,236,240,0.50)';
    [-90, -40, 40, 90].forEach(function (ax) {
      var sx = X(ax), sy = Z(70);
      x.beginPath();
      x.moveTo(sx + 28, sy); x.lineTo(sx - 6, sy - 10); x.lineTo(sx - 6, sy - 4);
      x.lineTo(sx - 28, sy - 4); x.lineTo(sx - 28, sy + 4); x.lineTo(sx - 6, sy + 4);
      x.lineTo(sx - 6, sy + 10); x.closePath(); x.fill();
    });

    return texture(o.c, 1, 1, true);
  }

  /* ---------- 12. 库内地面标线（精确匹配 V5.0 160×96m 九大分区） ----------
   * 世界坐标：X -80..80 → 0..LW，Z -48..48 → 0..LH
   */
  function floorMarkings() {
    var LW = 3200, LH = 1920;
    var o = make(LW, LH), x = o.x;
    var X = function (wx) { return (wx + 80) / 160 * LW; };
    var Z = function (wz) { return (wz + 48) / 96 * LH; };
    x.clearRect(0, 0, LW, LH);

    function zoneBox(x0, z0, x1, z1, fill, stroke) {
      var rx = X(x0), ry = Z(z0), rw = X(x1) - rx, rh = Z(z1) - ry;
      x.fillStyle = fill;
      x.fillRect(rx, ry, rw, rh);
      if (stroke) {
        x.strokeStyle = stroke;
        x.lineWidth = 3;
        x.strokeRect(rx, ry, rw, rh);
      }
    }

    // 八个厂房内部分区（极淡专业环氧色块 + 细腻边线）
    zoneBox(-76, -44, -18, -10, 'rgba(214,155,44,0.055)', 'rgba(214,155,44,0.28)'); // P 生产区
    zoneBox(-76, -4, -18, 28, 'rgba(56,184,124,0.05)', 'rgba(56,184,124,0.25)');    // Q 质检包装
    zoneBox(-12, -44, 30, -2, 'rgba(53,172,216,0.05)', 'rgba(53,172,216,0.24)');    // A 立体仓储
    zoneBox(36, -44, 72, -16, 'rgba(110,185,225,0.08)', 'rgba(110,185,225,0.34)');  // B 冷链区
    zoneBox(36, -10, 72, 6, 'rgba(216,74,64,0.055)', 'rgba(216,74,64,0.30)');      // F 安防区
    zoneBox(36, 10, 72, 38, 'rgba(66,182,148,0.045)', 'rgba(66,182,148,0.25)');     // E 办公区
    zoneBox(-76, 32, 28, 44, 'rgba(220,174,56,0.055)', 'rgba(220,174,56,0.28)');   // C 分拣物流
    zoneBox(34, 38, 72, 47.5, 'rgba(53,172,216,0.06)', 'rgba(53,172,216,0.28)');   // D 门禁区

    // P 区机器人安全隔离警示斜纹边框
    x.save();
    x.strokeStyle = 'rgba(224,172,42,0.52)';
    x.lineWidth = 4;
    x.strokeRect(X(-72), Z(-36.5), X(-22) - X(-72), Z(-17.5) - Z(-36.5));
    x.restore();

    // A 区 7 排货架精准库位框 + 编号（x = -9 + r*6, z0 = -42, bayLen = 4.75, 8 跨）
    x.strokeStyle = 'rgba(224,176,56,0.48)';
    x.lineWidth = 2.5;
    x.fillStyle = 'rgba(232,212,138,0.72)';
    x.font = 'bold 17px monospace';
    for (var r = 0; r < 7; r++) {
      var cx = -9 + r * 6;
      x.strokeRect(X(cx - 1.35), Z(-42.5), X(cx + 1.35) - X(cx - 1.35), Z(-3.5) - Z(-42.5));
      for (var b = 0; b < 8; b++) {
        var bz = -42 + b * 4.75 + 2.35;
        x.fillText('A' + String(r + 1).padStart(2, '0') + '-' + String(b + 1).padStart(2, '0'),
          X(cx - 1.25), Z(bz + 0.5));
      }
    }

    // 消防斜纹安全带（主横向通道两侧提示 z=27.2..28.8）
    x.save();
    x.beginPath();
    x.rect(X(-76), Z(27.2), X(76) - X(-76), Z(28.8) - Z(27.2));
    x.clip();
    for (var s = -78; s < 78; s += 2.2) {
      x.fillStyle = (Math.round(s) % 2 === 0) ? 'rgba(218,166,42,0.22)' : 'rgba(28,32,36,0.16)';
      x.beginPath();
      x.moveTo(X(s), Z(27.2));
      x.lineTo(X(s + 1.1), Z(27.2));
      x.lineTo(X(s + 2.8), Z(28.8));
      x.lineTo(X(s + 1.7), Z(28.8));
      x.closePath();
      x.fill();
    }
    x.restore();

    // C 区物流通道方向箭头（z=34.5）
    x.fillStyle = 'rgba(232,184,64,0.68)';
    [-60, -34, -8, 14].forEach(function (ax) {
      var sx = X(ax), sy = Z(34.5);
      x.fillRect(sx, sy - 3, X(ax + 11) - sx, 6);
      x.beginPath();
      x.moveTo(X(ax + 13), sy);
      x.lineTo(X(ax + 10.5), sy - 9);
      x.lineTo(X(ax + 10.5), sy + 9);
      x.closePath();
      x.fill();
    });

    // 地面喷漆分区大字（低调工业半透明模板字）
    x.font = 'bold 120px monospace';
    [
      ['P', -50, -25, 'rgba(224,172,42,0.13)'],
      ['Q', -50, 14, 'rgba(64,194,134,0.13)'],
      ['A', 7, -21, 'rgba(53,182,228,0.13)'],
      ['B', 52, -28, 'rgba(130,200,240,0.16)'],
      ['F', 52, -1, 'rgba(230,86,76,0.15)'],
      ['E', 52, 26, 'rgba(72,196,158,0.12)'],
      ['C', -26, 39, 'rgba(228,180,58,0.14)'],
      ['D', 51, 44, 'rgba(53,182,228,0.14)']
    ].forEach(function (a) {
      x.fillStyle = a[3];
      x.fillText(a[0], X(a[1]), Z(a[2]));
    });

    x.font = 'bold 26px "Microsoft YaHei", sans-serif';
    x.fillStyle = 'rgba(226,236,244,0.34)';
    x.fillText('P  智能制造产线区', X(-74), Z(-41.5));
    x.fillText('Q  质检与包装区', X(-74), Z(-1.5));
    x.fillText('A  立体仓储环境监测区', X(-10.5), Z(-41.5));
    x.fillText('B  冷链闭环区 (2~8℃)', X(38), Z(-41.5));
    x.fillText('F  安防与消防联动区', X(38), Z(-7.5));
    x.fillText('E  综合调度办公区', X(38), Z(12.5));
    x.fillText('C  出入库与分拣通道', X(-74), Z(34.2));
    x.fillText('D  人员门禁与考勤区', X(36), Z(40.2));

    return texture(o.c, 1, 1, true);
  }

  /* ---------- 13. 通用工业铭牌 ---------- */
  function sign(title, sub, opt) {
    opt = opt || {};
    var o = make(512, 160), x = o.x;
    x.fillStyle = opt.bg || '#102436';
    x.fillRect(0, 0, 512, 160);
    x.fillStyle = opt.bar || '#35c5f1';
    x.fillRect(0, 0, 10, 160);
    x.fillStyle = opt.fg || '#e8f1f8';
    x.font = 'bold 44px "Microsoft YaHei", sans-serif';
    x.fillText(title, 30, 68);
    x.fillStyle = opt.sub || 'rgba(186,210,226,0.78)';
    x.font = '21px monospace';
    x.fillText(sub || '', 32, 112);
    x.strokeStyle = 'rgba(130,175,205,0.34)';
    x.lineWidth = 2;
    x.strokeRect(1, 1, 510, 158);
    return texture(o.c, 1, 1, true);
  }

  /* ---------- 14. 动态 3D 现场屏幕（支持实时更新 CanvasTexture） ---------- */
  function dynamicScreen(kind, width, height) {
    var cw = width || 512, ch = height || 288;
    var o = make(cw, ch);
    var tex = texture(o.c, 1, 1, true);

    function drawStaticOrLive(data) {
      var x = o.x;
      data = data || {};
      x.fillStyle = '#071522';
      x.fillRect(0, 0, cw, ch);
      x.strokeStyle = data.alarm ? 'rgba(255,98,87,0.72)' : 'rgba(53,197,241,0.34)';
      x.lineWidth = 3;
      x.strokeRect(8, 8, cw - 16, ch - 16);

      if (kind === 'cold') {
        var temp = typeof data.temp === 'number' ? data.temp : 4.2;
        var hum = typeof data.hum === 'number' ? data.hum : 62;
        var alarm = !!data.alarm || temp > 8 || temp < 2;
        x.fillStyle = alarm ? '#ff7c72' : '#35c5f1';
        x.font = 'bold 24px monospace';
        x.fillText('B  COLD CHAIN  /  冷链闭环', 26, 46);
        x.font = 'bold 92px monospace';
        x.fillStyle = alarm ? '#ff8b80' : '#80e4ff';
        x.fillText(temp.toFixed(1) + ' C', 26, 156);
        x.font = '22px monospace';
        x.fillStyle = '#8fb6cd';
        x.fillText('HUM  ' + Math.round(hum) + ' %     SET  2~8 C', 28, 202);
        x.fillStyle = alarm ? '#ff6257' : '#45d6a0';
        x.fillRect(28, 226, cw - 56, 6);
        x.font = '20px monospace';
        x.fillText(alarm ? 'ALARM · DOOR CLOSED / BOOST COOLING' : 'NORMAL  /  R02 R11 ONLINE', 28, 262);
      } else if (kind === 'envA') {
        var tA = typeof data.temp === 'number' ? data.temp : 22.4;
        var hA = typeof data.hum === 'number' ? data.hum : 54;
        var co2 = typeof data.co2 === 'number' ? data.co2 : 420;
        var pm = typeof data.pm25 === 'number' ? data.pm25 : 28;
        var hot = !!data.alarm || tA > 30 || pm > 75 || co2 > 1000;
        x.fillStyle = hot ? '#ff9a3c' : '#39d98a';
        x.fillRect(0, 0, 10, ch);
        x.font = 'bold 26px "Microsoft YaHei", sans-serif';
        x.fillStyle = '#eaf5fb';
        x.fillText('A 区 · 储存环境实时监测', 28, 48);
        x.font = 'bold 24px monospace';
        x.fillStyle = hot ? '#ffb23f' : '#7fe3ff';
        x.fillText(
          'TEMP ' + tA.toFixed(1) + '℃   HUM ' + Math.round(hA) + '%   CO2 ' + Math.round(co2) + 'ppm   PM2.5 ' + Math.round(pm),
          28, 104
        );
      } else if (kind === 'access') {
        var count = data.count || 128;
        x.fillStyle = '#35c5f1';
        x.font = 'bold 24px monospace';
        x.fillText('D  ACCESS CONTROL', 26, 46);
        x.font = 'bold 40px monospace';
        x.fillStyle = '#eaf5fb';
        x.fillText('通行  ' + count, 26, 108);
        x.font = '20px monospace';
        x.fillStyle = '#8fb6cd';
        x.fillText('RFID 125K  /  2.4G RTLS', 28, 146);
        x.fillText(data.lastLine || '08:45  实时刷卡闸机联动正常', 28, 200);
      } else {
        var jobs = data.jobs || 1284;
        var online = data.online !== undefined ? data.online : 304;
        var total = data.total !== undefined ? data.total : 304;
        var alarms = data.alarms || 0;
        x.fillStyle = '#35c5f1';
        x.font = 'bold 24px monospace';
        x.fillText('WAREHOUSE  OPERATIONS  BOARD', 26, 46);
        x.font = 'bold 42px monospace';
        x.fillStyle = '#eaf5fb';
        x.fillText('今日作业  ' + Number(jobs).toLocaleString('en-US'), 26, 108);
        x.fillStyle = '#45d6a0';
        x.font = '22px monospace';
        x.fillText('生产 P1/P2 运行   分拣线正常   月台作业中', 28, 150);
        x.fillStyle = alarms > 0 ? '#ff6257' : '#ffb23f';
        x.fillText(alarms > 0 ? ('活跃告警 ' + alarms + ' 条 · 请核查联动处置') : '月台 D1 D2 D4 作业中   D5 进场', 28, 190);
        x.fillStyle = '#35c5f1';
        x.fillText('设备在线 ' + online + ' / ' + total + '    五网融合链路在线', 28, 230);
        x.fillStyle = 'rgba(53,197,241,0.5)';
        x.fillRect(26, 252, cw - 52, 3);
      }
      tex.needsUpdate = true;
    }

    drawStaticOrLive({});
    return { texture: tex, canvas: o.c, ctx: o.x, update: drawStaticOrLive };
  }

  function screen(kind) {
    return dynamicScreen(kind).texture;
  }

  /* ---------- 15. 地坪凹凸贴图（保留兼容） ---------- */
  function bump() {
    var o = make(512, 512), x = o.x;
    x.fillStyle = '#808080';
    x.fillRect(0, 0, 512, 512);
    for (var i = 0; i < 24000; i++) {
      var v = Math.floor(96 + rnd() * 116);
      x.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
      x.fillRect(rnd() * 512, rnd() * 512, 2, 2);
    }
    x.strokeStyle = '#4c4c4c';
    x.lineWidth = 2;
    for (var p = 0; p <= 512; p += 128) {
      x.beginPath(); x.moveTo(p, 0); x.lineTo(p, 512); x.stroke();
      x.beginPath(); x.moveTo(0, p); x.lineTo(512, p); x.stroke();
    }
    grain(x, 512, 512, 16);
    return texture(o.c, 16, 9.6, false, true);
  }

  /* 确保高度图已生成后再派发法线/粗糙度贴图 */
  function getTex(name) {
    if (cache[name]) return cache[name];
    var map = {
      concrete: concrete,
      asphalt: asphalt,
      grass: grass,
      corrugated: corrugated,
      roof: roof,
      carton: carton,
      wood: wood,
      container: container,
      coldPanel: coldPanel,
      raisedFloor: raisedFloor,
      yardMap: yardMap,
      floorMarkings: floorMarkings,
      bump: bump
    };
    if (map[name]) {
      cache[name] = map[name]();
      return cache[name];
    }
    var derived = {
      concreteNormal: function () { getTex('concrete'); return heightToNormal(heightCanvases.concrete, 2.4, 16, 9.6, false); },
      concreteRough: function () { getTex('concrete'); return makeRoughness(heightCanvases.concrete, 0.42, 0.80, 16, 9.6, false, true); },
      corrugatedNormal: function () { getTex('corrugated'); return heightToNormal(heightCanvases.corrugated, 3.0, 2, 1, false); },
      corrugatedRough: function () { getTex('corrugated'); return makeRoughness(heightCanvases.corrugated, 0.44, 0.72, 2, 1, false, false); },
      roofNormal: function () { getTex('roof'); return heightToNormal(heightCanvases.roof, 2.8, 4, 2, false); },
      asphaltNormal: function () { getTex('asphalt'); return heightToNormal(heightCanvases.asphalt, 2.2, 14, 12, false); },
      asphaltRough: function () { getTex('asphalt'); return makeRoughness(heightCanvases.asphalt, 0.76, 0.96, 14, 12, false, true); },
      containerNormal: function () { getTex('container'); return heightToNormal(heightCanvases.container, 3.2, 1, 1, false); },
      cartonNormal: function () { getTex('carton'); return heightToNormal(heightCanvases.carton, 1.8, 1, 1, false); },
      woodNormal: function () { getTex('wood'); return heightToNormal(heightCanvases.wood, 2.2, 1, 1, false); },
      coldPanelNormal: function () { getTex('coldPanel'); return heightToNormal(heightCanvases.coldPanel, 2.0, 4, 2, false); },
      raisedFloorNormal: function () { getTex('raisedFloor'); return heightToNormal(heightCanvases.raisedFloor, 2.4, 16, 16, false); }
    };
    if (!derived[name]) throw new Error('未知贴图: ' + name);
    cache[name] = derived[name]();
    return cache[name];
  }

  W.tex = {
    get: getTex,
    sign: sign,
    screen: screen,
    dynamicScreen: dynamicScreen,
    rnd: rnd
  };
})(WH);
