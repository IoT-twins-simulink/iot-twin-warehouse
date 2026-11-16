/* ============================================================
 * ES Module 化改造：保留原 IIFE 结构，THREE / WH 命名空间改为显式 import。
 * 依赖顺序由 src/engine/start.js 统一保证。
 * ============================================================ */
import * as THREE from 'three';
import { WH } from './namespace.js';
/* ============================================================
 * dashboard.js — 机房数据大屏
 *  东墙 x≈69.7 一块 10m × 5.6m 的大屏（CanvasTexture 实时重绘）。
 *  左侧：设备类型分布；中部：仓库状态总览；右侧：已安装设备明细；
 *  顶部：KPI；底部：链路与时间。数据来自 W.INSTALL.devices。
 * ============================================================ */
(function (W) {
  'use strict';
  var T = THREE, S = W.state;
  var CW = 1600, CH = 900;
  var canvas, ctx, tex, screen, smallTex, smallCanvas, sideScreen;
  var lastTick = -1;

  var ZONES = [
    { id: 'A', name: '货仓区', t: 22.4, h: 54, s: 'ok' },
    { id: 'B', name: '冷链区', t: 4.2, h: 62, s: 'ok' },
    { id: 'C', name: '分拣区', t: 23.1, h: 51, s: 'ok' },
    { id: 'D', name: '人员管理', t: 24.0, h: 49, s: 'ok' },
    { id: 'M', name: '机房', t: 21.5, h: 44, s: 'master' }
  ];

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();
  }

  function moduleCounts(list) {
    var order = ['zigbee', 'env', 'network', 'personnel', 'security', 'lora'];
    var label = { zigbee: 'ZIGBEE', env: '环境检测', network: '网络平台', personnel: '人员管理', security: '安防', lora: 'LORA' };
    var color = { zigbee: '#39d98a', env: '#f0bd2c', network: '#9fb6cc', personnel: '#35c5f1', security: '#ff6257', lora: '#a88cff' };
    var map = {};
    order.forEach(function (k) { map[k] = 0; });
    list.forEach(function (d) { if (map[d.module] !== undefined) map[d.module]++; });
    return order.map(function (k) {
      return { key: k, label: label[k], color: color[k], n: map[k] };
    });
  }

  function draw() {
    if (!ctx) return;
    var now = new Date();
    var list = (W.INSTALL && W.INSTALL.devices) || [];
    var g = ctx;

    /* 背景 */
    var bg = g.createLinearGradient(0, 0, 0, CH);
    bg.addColorStop(0, '#071522');
    bg.addColorStop(0.55, '#061220');
    bg.addColorStop(1, '#040c14');
    g.fillStyle = bg; g.fillRect(0, 0, CW, CH);
    /* 网格 */
    g.strokeStyle = 'rgba(53,197,241,0.055)'; g.lineWidth = 1;
    for (var gx = 0; gx < CW; gx += 40) { g.beginPath(); g.moveTo(gx, 0); g.lineTo(gx, CH); g.stroke(); }
    for (var gy = 0; gy < CH; gy += 40) { g.beginPath(); g.moveTo(0, gy); g.lineTo(CW, gy); g.stroke(); }

    /* 顶部标题 */
    g.fillStyle = '#35c5f1'; g.fillRect(0, 0, CW, 4);
    g.fillStyle = '#e9f7ff';
    g.font = 'bold 46px "Microsoft YaHei", sans-serif';
    g.fillText('机房数据大屏', 48, 74);
    g.fillStyle = 'rgba(140,205,235,0.6)';
    g.font = '20px "IBM Plex Mono", Consolas, monospace';
    g.fillText('DATA CENTER  ·  WAREHOUSE DIGITAL TWIN  ·  M-01', 48, 106);
    g.textAlign = 'right';
    g.fillStyle = '#9fe4ff';
    g.font = 'bold 34px "IBM Plex Mono", Consolas, monospace';
    g.fillText(('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2) + ':' + ('0' + now.getSeconds()).slice(-2), CW - 48, 72);
    g.fillStyle = 'rgba(140,205,235,0.55)';
    g.font = '18px "Microsoft YaHei", sans-serif';
    g.fillText('系统运行正常  ·  五网在线', CW - 48, 104);
    g.textAlign = 'left';

    /* KPI 卡片 */
    var kpis = [
      ['已安装设备', String(list.length), '台', '#35c5f1'],
      ['在线设备', String(list.filter(function (d) { return d.online !== false; }).length), '台', '#39d98a'],
      ['今日告警', String(list.filter(function (d) { return d.alarm; }).length), '条', '#ff6257'],
      ['覆盖区域', '6', '区', '#f0bd2c'],
      ['联动规则', '12', '条', '#a88cff']
    ];
    var kx = 48, kw = 288, kgap = 16;
    kpis.forEach(function (k, i) {
      var x = kx + i * (kw + kgap), y = 136;
      roundRect(g, x, y, kw, 108, 10);
      g.fillStyle = 'rgba(14,32,48,0.85)'; g.fill();
      g.strokeStyle = 'rgba(90,160,195,0.28)'; g.lineWidth = 1.5; g.stroke();
      g.fillStyle = k[3]; g.fillRect(x, y, 4, 108);
      g.fillStyle = 'rgba(160,205,230,0.72)';
      g.font = '19px "Microsoft YaHei", sans-serif';
      g.fillText(k[0], x + 22, y + 34);
      g.fillStyle = '#f2fbff';
      g.font = 'bold 46px "IBM Plex Mono", Consolas, monospace';
      g.fillText(k[1], x + 22, y + 86);
      g.fillStyle = 'rgba(160,205,230,0.6)';
      g.font = '18px "Microsoft YaHei", sans-serif';
      g.fillText(k[2], x + 28 + k[1].length * 27, y + 86);
    });

    /* 左：设备类型分布 */
    var lx = 48, ly = 280, lw = 470, lh = 470;
    roundRect(g, lx, ly, lw, lh, 12);
    g.fillStyle = 'rgba(12,28,42,0.82)'; g.fill();
    g.strokeStyle = 'rgba(90,160,195,0.24)'; g.stroke();
    g.fillStyle = '#dff2ff';
    g.font = 'bold 24px "Microsoft YaHei", sans-serif';
    g.fillText('设备类型分布', lx + 24, ly + 42);
    g.fillStyle = 'rgba(140,195,225,0.5)';
    g.font = '15px "IBM Plex Mono", monospace';
    g.fillText('DEVICES BY MODULE', lx + 24, ly + 66);

    var mc = moduleCounts(list);
    var maxN = Math.max.apply(null, mc.map(function (m) { return m.n; }).concat([1]));
    mc.forEach(function (m, i) {
      var by = ly + 104 + i * 56;
      g.fillStyle = 'rgba(180,215,235,0.82)';
      g.font = '19px "Microsoft YaHei", sans-serif';
      g.fillText(m.label, lx + 24, by + 16);
      var bx = lx + 140, bw = 250;
      g.fillStyle = 'rgba(255,255,255,0.06)';
      roundRect(g, bx, by, bw, 18, 9); g.fill();
      var w2 = Math.max(6, bw * m.n / maxN);
      g.fillStyle = m.color;
      roundRect(g, bx, by, w2, 18, 9); g.fill();
      g.fillStyle = '#eaf7ff';
      g.font = 'bold 20px "IBM Plex Mono", monospace';
      g.textAlign = 'right';
      g.fillText(String(m.n), lx + lw - 26, by + 16);
      g.textAlign = 'left';
    });
    g.fillStyle = 'rgba(140,195,225,0.5)';
    g.font = '15px "Microsoft YaHei", sans-serif';
    g.fillText('合计 ' + list.length + ' 台 / 六类网关在线', lx + 24, ly + lh - 26);

    /* 中：仓库状态总览 */
    var mx = 542, my = 280, mw = 430, mh = 470;
    roundRect(g, mx, my, mw, mh, 12);
    g.fillStyle = 'rgba(12,28,42,0.82)'; g.fill();
    g.strokeStyle = 'rgba(90,160,195,0.24)'; g.stroke();
    g.fillStyle = '#dff2ff';
    g.font = 'bold 24px "Microsoft YaHei", sans-serif';
    g.fillText('仓库状态总览', mx + 24, my + 42);
    g.fillStyle = 'rgba(140,195,225,0.5)';
    g.font = '15px "IBM Plex Mono", monospace';
    g.fillText('ZONE STATUS  /  TEMP & HUMIDITY', mx + 24, my + 66);

    var t = S.time || 0;
    ZONES.forEach(function (z, i) {
      var ry = my + 98 + i * 66;
      var temp = z.t + Math.sin(t * 0.12 + i) * 0.35;
      var hum = z.h + Math.cos(t * 0.09 + i * 1.7) * 1.6;
      g.fillStyle = 'rgba(255,255,255,0.045)';
      roundRect(g, mx + 18, ry, mw - 36, 54, 8); g.fill();
      g.fillStyle = '#35c5f1';
      g.font = 'bold 24px "IBM Plex Mono", monospace';
      g.fillText(z.id, mx + 34, ry + 36);
      g.fillStyle = 'rgba(200,228,244,0.9)';
      g.font = '20px "Microsoft YaHei", sans-serif';
      g.fillText(z.name, mx + 78, ry + 35);
      g.fillStyle = '#eaf7ff';
      g.font = 'bold 22px "IBM Plex Mono", monospace';
      g.fillText(temp.toFixed(1) + '℃', mx + 206, ry + 35);
      g.fillStyle = 'rgba(160,205,230,0.85)';
      g.font = '20px "IBM Plex Mono", monospace';
      g.fillText(hum.toFixed(0) + '%', mx + 304, ry + 35);
      g.fillStyle = z.s === 'master' ? '#a88cff' : '#39d98a';
      g.beginPath(); g.arc(mx + mw - 42, ry + 27, 7, 0, Math.PI * 2); g.fill();
    });

    /* 右：已安装设备明细 */
    var rx = 996, ry2 = 280, rw = 556, rh = 470;
    roundRect(g, rx, ry2, rw, rh, 12);
    g.fillStyle = 'rgba(12,28,42,0.82)'; g.fill();
    g.strokeStyle = 'rgba(90,160,195,0.24)'; g.stroke();
    g.fillStyle = '#dff2ff';
    g.font = 'bold 24px "Microsoft YaHei", sans-serif';
    g.fillText('已安装设备明细', rx + 24, ry2 + 42);
    g.fillStyle = 'rgba(140,195,225,0.5)';
    g.font = '15px "IBM Plex Mono", monospace';
    g.fillText('INSTALLED DEVICES  /  LIVE VALUES', rx + 24, ry2 + 66);

    g.fillStyle = 'rgba(140,195,225,0.55)';
    g.font = '16px "Microsoft YaHei", sans-serif';
    g.fillText('设备', rx + 28, ry2 + 100);
    g.fillText('安装位置', rx + 250, ry2 + 100);
    g.fillText('实时值', rx + 398, ry2 + 100);
    g.fillText('状态', rx + 500, ry2 + 100);
    g.strokeStyle = 'rgba(90,160,195,0.22)';
    g.beginPath(); g.moveTo(rx + 20, ry2 + 112); g.lineTo(rx + rw - 20, ry2 + 112); g.stroke();

    var rows = list.slice(-8).reverse();
    if (!rows.length) {
      g.fillStyle = 'rgba(160,205,230,0.45)';
      g.font = '20px "Microsoft YaHei", sans-serif';
      g.fillText('尚未安装设备 —— 打开左侧「设备库」，选一台设备后点击场景安装', rx + 28, ry2 + 176);
      g.fillText('支持墙面 / 地面安装，R 旋转，右键拆除', rx + 28, ry2 + 212);
    }
    rows.forEach(function (d, i) {
      var y = ry2 + 142 + i * 40;
      g.fillStyle = 'rgba(255,255,255,0.035)';
      roundRect(g, rx + 18, y - 22, rw - 36, 34, 6); g.fill();
      g.fillStyle = '#dff2ff';
      g.font = '18px "Microsoft YaHei", sans-serif';
      var nm = d.name.length > 12 ? d.name.slice(0, 11) + '…' : d.name;
      g.fillText(nm, rx + 28, y);
      g.fillStyle = 'rgba(160,205,230,0.8)';
      g.font = '16px "IBM Plex Mono", monospace';
      g.fillText('X' + d.x.toFixed(1) + ' Z' + d.z.toFixed(1), rx + 250, y);
      g.fillStyle = '#7fe3ff';
      g.font = 'bold 18px "IBM Plex Mono", monospace';
      g.fillText((d.value === undefined ? '--' : d.value) + (d.unit || ''), rx + 398, y);
      g.fillStyle = d.alarm ? '#ff6257' : '#39d98a';
      g.font = '17px "Microsoft YaHei", sans-serif';
      g.fillText(d.alarm ? '告警' : '在线', rx + 500, y);
    });

    /* 底部 */
    g.fillStyle = 'rgba(90,160,195,0.16)';
    g.fillRect(48, 782, CW - 96, 1);
    g.fillStyle = 'rgba(140,200,230,0.6)';
    g.font = '18px "IBM Plex Mono", monospace';
    g.fillText('NB-IoT  ●  LoRa  ●  ZigBee  ●  WiFi  ●  RS485        EDGE AUTONOMY: ON', 48, 818);
    g.textAlign = 'right';
    g.fillStyle = 'rgba(140,200,230,0.5)';
    g.fillText('更新 ' + ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2) + ':' + ('0' + now.getSeconds()).slice(-2), CW - 48, 818);
    g.textAlign = 'left';

    if (tex) { tex.needsUpdate = true; }
    drawSmall();
  }

  /* 机房侧屏：大盘数据的简化版，放在大屏右侧 */
  function drawSmall() {
    if (!smallCanvas) return;
    var g = smallCanvas.getContext('2d');
    var list = (W.INSTALL && W.INSTALL.devices) || [];
    g.fillStyle = '#061220'; g.fillRect(0, 0, 420, 720);
    g.strokeStyle = 'rgba(90,160,195,0.3)'; g.lineWidth = 3; g.strokeRect(2, 2, 416, 716);
    g.fillStyle = '#35c5f1'; g.fillRect(0, 0, 420, 5);
    g.fillStyle = '#dff2ff'; g.font = 'bold 30px "Microsoft YaHei", sans-serif';
    g.fillText('机房环境', 24, 56);
    g.fillStyle = 'rgba(140,195,225,0.55)'; g.font = '16px "IBM Plex Mono", monospace';
    g.fillText('ROOM / ENVIRONMENT', 24, 82);
    var items = [['温度', '21.5 ℃'], ['湿度', '44 %'], ['机柜数', '14 台'], ['已装设备', list.length + ' 台'],
      ['UPS 负载', '38 %'], ['PUE', '1.32']];
    items.forEach(function (it, i) {
      var y = 130 + i * 84;
      g.fillStyle = 'rgba(255,255,255,0.05)';
      g.fillRect(20, y - 30, 380, 64);
      g.fillStyle = 'rgba(170,210,235,0.8)'; g.font = '18px "Microsoft YaHei", sans-serif';
      g.fillText(it[0], 36, y + 4);
      g.fillStyle = '#8fe8ff'; g.font = 'bold 28px "IBM Plex Mono", monospace';
      g.textAlign = 'right'; g.fillText(it[1], 384, y + 6); g.textAlign = 'left';
    });
    g.fillStyle = 'rgba(140,195,225,0.45)'; g.font = '15px "Microsoft Plex Mono", monospace';
    g.fillText('M-01  ·  ' + new Date().toLocaleTimeString('zh-CN', { hour12: false }), 24, 690);
    if (smallTex) smallTex.needsUpdate = true;
  }

  function init(sc) {
    canvas = document.createElement('canvas');
    canvas.width = CW; canvas.height = CH;
    ctx = canvas.getContext('2d');
    tex = new T.CanvasTexture(canvas);
    tex.encoding = T.sRGBEncoding;
    tex.anisotropy = 8;

    smallCanvas = document.createElement('canvas');
    smallCanvas.width = 420; smallCanvas.height = 720;
    smallTex = new T.CanvasTexture(smallCanvas);
    smallTex.encoding = T.sRGBEncoding;

    var group = W.group('数据大屏');
    if (sc) sc.add(group);
    /* 屏幕边框 + 屏体 */
    W.box(0.34, 5.9, 9.9, new T.MeshStandardMaterial({ color: 0x0a1520, roughness: 0.6, metalness: 0.4 }),
      69.5, 4.4, 9.6, group, false, false);
    var mat = new T.MeshBasicMaterial({ map: tex, toneMapped: false });
    screen = new T.Mesh(new T.PlaneGeometry(9.2, 5.2), mat);
    screen.position.set(69.28, 4.4, 9.6);
    screen.rotation.y = -Math.PI / 2;
    group.add(screen);

    W.box(0.26, 3.0, 1.9, new T.MeshStandardMaterial({ color: 0x0a1520, roughness: 0.6, metalness: 0.4 }),
      69.5, 4.3, 3.3, group, false, false);
    var smat = new T.MeshBasicMaterial({ map: smallTex, toneMapped: false });
    sideScreen = new T.Mesh(new T.PlaneGeometry(1.72, 2.78), smat);
    sideScreen.position.set(69.32, 4.3, 3.3);
    sideScreen.rotation.y = -Math.PI / 2;
    group.add(sideScreen);

    W.sign('数据大屏  DATA WALL', '机房 / 仓库状态 / 设备参数总览', 8.4, 0.8,
      69.4, 8.0, 9.6, group, -Math.PI / 2, { bg: '#0d2237', bar: '#35c5f1' });

    draw();
    W.anim(function (t) {
      if (t - lastTick < 2) return;      // 2 秒重绘一次，避免每帧上传纹理
      lastTick = t;
      draw();
    });
    return group;
  }

  W.DASH = { init: init, refresh: draw, screen: function () { return screen; } };
})(WH);
