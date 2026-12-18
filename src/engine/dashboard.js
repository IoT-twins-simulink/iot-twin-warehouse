/* ============================================================
 * dashboard.js — V6.0 机房数据大屏（接入真实遥测、告警与全 9 区状态）
 * ============================================================ */
import * as THREE from 'three';
import { WH } from './namespace.js';
import { ZONES_META } from '../iot/factoryMeta.js';

(function (W) {
  'use strict';
  var T = THREE, S = W.state;
  var CW = 1600, CH = 900;
  var canvas, ctx, tex, screen, smallTex, smallCanvas, sideScreen;
  var lastTick = -1;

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
    var color = { zigbee: '#39d98a', env: '#f0bd2c', network: '#bab6b1', personnel: '#f1ac35', security: '#ff6257', lora: '#ffd58c' };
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
    var realAlerts = (W.ALERTS || []).filter(function (a) { return !a.acked; });
    var devAlarms = list.filter(function (d) { return d.alarm; }).length;
    var totalAlarms = realAlerts.length + devAlarms;
    var tm = W.TELEMETRY || {};
    var g = ctx;

    /* 背景 */
    var bg = g.createLinearGradient(0, 0, 0, CH);
    bg.addColorStop(0, '#171412');
    bg.addColorStop(0.55, '#161310');
    bg.addColorStop(1, '#0e0c0a');
    g.fillStyle = bg; g.fillRect(0, 0, CW, CH);
    g.strokeStyle = 'rgba(241,172,53,0.055)'; g.lineWidth = 1;
    for (var gx = 0; gx < CW; gx += 40) { g.beginPath(); g.moveTo(gx, 0); g.lineTo(gx, CH); g.stroke(); }
    for (var gy = 0; gy < CH; gy += 40) { g.beginPath(); g.moveTo(0, gy); g.lineTo(CW, gy); g.stroke(); }

    /* 顶部标题 */
    g.fillStyle = totalAlarms > 0 ? '#ff6257' : '#f1ac35';
    g.fillRect(0, 0, CW, 4);
    g.fillStyle = '#fff7e9';
    g.font = 'bold 46px "Microsoft YaHei", sans-serif';
    g.fillText('机房数据大屏', 48, 74);
    g.fillStyle = 'rgba(235,200,140,0.6)';
    g.font = '20px "IBM Plex Mono", Consolas, monospace';
    var modeTag = (S.dataMode || 'demo').toUpperCase();
    g.fillText('DATA CENTER  ·  DIGITAL FACTORY V6.0  ·  MODE: ' + modeTag, 48, 106);

    g.textAlign = 'right';
    g.fillStyle = '#ffdc9f';
    g.font = 'bold 34px "IBM Plex Mono", Consolas, monospace';
    g.fillText(('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2) + ':' + ('0' + now.getSeconds()).slice(-2), CW - 48, 72);
    g.fillStyle = totalAlarms > 0 ? '#ff8b80' : '#45d6a0';
    g.font = '18px "Microsoft YaHei", sans-serif';
    g.fillText(totalAlarms > 0 ? ('告警联动激活 · 待处置 ' + totalAlarms + ' 条') : '系统运行正常  ·  五网在线', CW - 48, 104);
    g.textAlign = 'left';

    /* KPI 卡片 */
    var kpis = [
      ['已安装设备', String(list.length), '台', '#f1ac35'],
      ['在线设备', String(list.filter(function (d) { return d.online !== false; }).length), '台', '#39d98a'],
      ['活跃告警', String(totalAlarms), '条', totalAlarms > 0 ? '#ff6257' : '#39d98a'],
      ['覆盖区域', String(ZONES_META.length), '区', '#f0bd2c'],
      ['联动规则', '12', '条', '#ffd58c']
    ];
    var kx = 48, kw = 288, kgap = 16;
    kpis.forEach(function (k, i) {
      var x = kx + i * (kw + kgap), y = 136;
      roundRect(g, x, y, kw, 108, 10);
      g.fillStyle = 'rgba(35,31,27,0.85)'; g.fill();
      g.strokeStyle = 'rgba(154,142,131,0.28)'; g.lineWidth = 1.5; g.stroke();
      g.fillStyle = k[3]; g.fillRect(x, y, 4, 108);
      g.fillStyle = 'rgba(230,204,160,0.72)';
      g.font = '19px "Microsoft YaHei", sans-serif';
      g.fillText(k[0], x + 22, y + 34);
      g.fillStyle = '#fffaf2';
      g.font = 'bold 46px "IBM Plex Mono", Consolas, monospace';
      g.fillText(k[1], x + 22, y + 86);
      g.fillStyle = 'rgba(230,204,160,0.6)';
      g.font = '18px "Microsoft YaHei", sans-serif';
      g.fillText(k[2], x + 28 + k[1].length * 27, y + 86);
    });

    /* 左：设备类型分布 */
    var lx = 48, ly = 280, lw = 470, lh = 470;
    roundRect(g, lx, ly, lw, lh, 12);
    g.fillStyle = 'rgba(30,27,24,0.82)'; g.fill();
    g.strokeStyle = 'rgba(154,142,131,0.24)'; g.stroke();
    g.fillStyle = '#fff3df';
    g.font = 'bold 24px "Microsoft YaHei", sans-serif';
    g.fillText('设备类型分布', lx + 24, ly + 42);
    g.fillStyle = 'rgba(225,194,140,0.5)';
    g.font = '15px "IBM Plex Mono", monospace';
    g.fillText('DEVICES BY MODULE', lx + 24, ly + 66);

    var mc = moduleCounts(list);
    var maxN = Math.max.apply(null, mc.map(function (m) { return m.n; }).concat([1]));
    mc.forEach(function (m, i) {
      var by = ly + 104 + i * 56;
      g.fillStyle = 'rgba(235,215,180,0.82)';
      g.font = '19px "Microsoft YaHei", sans-serif';
      g.fillText(m.label, lx + 24, by + 16);
      var bx = lx + 140, bw = 250;
      g.fillStyle = 'rgba(255,255,255,0.06)';
      roundRect(g, bx, by, bw, 18, 9); g.fill();
      var w2 = Math.max(6, bw * m.n / maxN);
      g.fillStyle = m.color;
      roundRect(g, bx, by, w2, 18, 9); g.fill();
      g.fillStyle = '#fff7ea';
      g.font = 'bold 20px "IBM Plex Mono", monospace';
      g.textAlign = 'right';
      g.fillText(String(m.n), lx + lw - 26, by + 16);
      g.textAlign = 'left';
    });
    g.fillStyle = 'rgba(225,194,140,0.5)';
    g.font = '15px "Microsoft YaHei", sans-serif';
    g.fillText('合计 ' + list.length + ' 台 / 六类网关在线', lx + 24, ly + lh - 26);

    /* 中：九大分区状态总览 */
    var mx = 542, my = 280, mw = 430, mh = 470;
    roundRect(g, mx, my, mw, mh, 12);
    g.fillStyle = 'rgba(30,27,24,0.82)'; g.fill();
    g.strokeStyle = 'rgba(154,142,131,0.24)'; g.stroke();
    g.fillStyle = '#fff3df';
    g.font = 'bold 24px "Microsoft YaHei", sans-serif';
    g.fillText('全厂九区状态总览', mx + 24, my + 42);
    g.fillStyle = 'rgba(225,194,140,0.5)';
    g.font = '15px "IBM Plex Mono", monospace';
    g.fillText('9 ZONES  /  LIVE TELEMETRY', mx + 24, my + 66);

    var t = S.time || 0;
    ZONES_META.forEach(function (z, i) {
      var ry = my + 88 + i * 40;
      var zData = tm[z.id] || {};
      var temp = typeof zData.temp === 'number'
        ? zData.temp
        : (z.id === 'B' && typeof zData.cold === 'number' ? zData.cold : z.baseTemp + Math.sin(t * 0.12 + i) * 0.35);
      var hum = typeof zData.humidity === 'number'
        ? zData.humidity
        : (z.baseHum + Math.cos(t * 0.09 + i * 1.7) * 1.5);
      var hot = (z.id === 'B' ? (temp > 8 || temp < 2) : temp > 30) || realAlerts.some(function (a) { return a.zone === z.id; });

      g.fillStyle = hot ? 'rgba(255,98,87,0.14)' : 'rgba(255,255,255,0.04)';
      roundRect(g, mx + 18, ry, mw - 36, 34, 6); g.fill();
      g.fillStyle = hot ? '#ff7c72' : '#f1ac35';
      g.font = 'bold 20px "IBM Plex Mono", monospace';
      g.fillText(z.id, mx + 32, ry + 24);
      g.fillStyle = 'rgba(244,228,200,0.9)';
      g.font = '17px "Microsoft YaHei", sans-serif';
      g.fillText(z.name, mx + 68, ry + 23);
      g.fillStyle = '#fff7ea';
      g.font = 'bold 18px "IBM Plex Mono", monospace';
      g.fillText(temp.toFixed(1) + '℃', mx + 184, ry + 23);
      g.fillStyle = 'rgba(230,204,160,0.85)';
      g.font = '17px "IBM Plex Mono", monospace';
      g.fillText(hum.toFixed(0) + '%', mx + 286, ry + 23);
      g.fillStyle = hot ? '#ff6257' : (z.id === 'M' ? '#ffd58c' : '#39d98a');
      g.beginPath(); g.arc(mx + mw - 38, ry + 17, 6, 0, Math.PI * 2); g.fill();
    });

    /* 右：已安装设备明细 */
    var rx = 996, ry2 = 280, rw = 556, rh = 470;
    roundRect(g, rx, ry2, rw, rh, 12);
    g.fillStyle = 'rgba(30,27,24,0.82)'; g.fill();
    g.strokeStyle = 'rgba(154,142,131,0.24)'; g.stroke();
    g.fillStyle = '#fff3df';
    g.font = 'bold 24px "Microsoft YaHei", sans-serif';
    g.fillText('已安装设备明细', rx + 24, ry2 + 42);
    g.fillStyle = 'rgba(225,194,140,0.5)';
    g.font = '15px "IBM Plex Mono", monospace';
    g.fillText('INSTALLED DEVICES  /  LIVE VALUES', rx + 24, ry2 + 66);

    g.fillStyle = 'rgba(225,194,140,0.55)';
    g.font = '16px "Microsoft YaHei", sans-serif';
    g.fillText('设备 / 绑定ID', rx + 28, ry2 + 100);
    g.fillText('分区位置', rx + 250, ry2 + 100);
    g.fillText('实时值', rx + 398, ry2 + 100);
    g.fillText('状态', rx + 500, ry2 + 100);
    g.strokeStyle = 'rgba(154,142,131,0.22)';
    g.beginPath(); g.moveTo(rx + 20, ry2 + 112); g.lineTo(rx + rw - 20, ry2 + 112); g.stroke();

    var rows = list.slice(-8).reverse();
    if (!rows.length) {
      g.fillStyle = 'rgba(230,204,160,0.45)';
      g.font = '20px "Microsoft YaHei", sans-serif';
      g.fillText('尚未安装设备 —— 打开左侧「设备库」或点「示例」部署', rx + 28, ry2 + 176);
      g.fillText('支持选中绑定遥测 ID / Del 删除 / Ctrl+Z 撤销', rx + 28, ry2 + 212);
    }
    rows.forEach(function (d, i) {
      var y = ry2 + 142 + i * 40;
      g.fillStyle = d.alarm ? 'rgba(255,98,87,0.12)' : 'rgba(255,255,255,0.035)';
      roundRect(g, rx + 18, y - 22, rw - 36, 34, 6); g.fill();
      g.fillStyle = '#fff3df';
      g.font = '18px "Microsoft YaHei", sans-serif';
      var disp = d.bindId ? (d.bindId + ' · ' + d.name) : d.name;
      var nm = disp.length > 13 ? disp.slice(0, 12) + '…' : disp;
      g.fillText(nm, rx + 28, y);
      g.fillStyle = 'rgba(230,204,160,0.8)';
      g.font = '16px "IBM Plex Mono", monospace';
      g.fillText((d.zone || '?') + ' X' + d.x.toFixed(0) + ' Z' + d.z.toFixed(0), rx + 250, y);
      g.fillStyle = '#ffd07f';
      g.font = 'bold 18px "IBM Plex Mono", monospace';
      g.fillText((d.value === undefined ? '--' : d.value) + (d.unit || ''), rx + 398, y);
      g.fillStyle = d.alarm ? '#ff6257' : (d.online === false ? '#a5a09c' : '#39d98a');
      g.font = '17px "Microsoft YaHei", sans-serif';
      g.fillText(d.alarm ? '告警' : (d.online === false ? '离线' : '在线'), rx + 500, y);
    });

    /* 底部 */
    g.fillStyle = 'rgba(154,142,131,0.16)';
    g.fillRect(48, 782, CW - 96, 1);
    g.fillStyle = realAlerts.length ? '#ff8b80' : 'rgba(230,197,140,0.65)';
    g.font = '18px "IBM Plex Mono", monospace';
    var footMsg = realAlerts.length
      ? ('LATEST ALERT: [' + realAlerts[0].level + '] ' + realAlerts[0].device + ' · ' + realAlerts[0].message)
      : 'NB-IoT  ●  LoRa  ●  ZigBee  ●  WiFi  ●  RS485        EDGE AUTONOMY: ON';
    g.fillText(footMsg.slice(0, 82), 48, 818);
    g.textAlign = 'right';
    g.fillStyle = 'rgba(230,197,140,0.5)';
    g.fillText('更新 ' + ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2) + ':' + ('0' + now.getSeconds()).slice(-2), CW - 48, 818);
    g.textAlign = 'left';

    if (tex) tex.needsUpdate = true;
    drawSmall();
  }

  function drawSmall() {
    if (!smallCanvas) return;
    var g = smallCanvas.getContext('2d');
    var list = (W.INSTALL && W.INSTALL.devices) || [];
    var tm = W.TELEMETRY || {};
    var mData = tm.M || {};
    var mTemp = typeof mData.temp === 'number' ? mData.temp.toFixed(1) : '21.5';
    var mHum = typeof mData.humidity === 'number' ? Math.round(mData.humidity) : '44';

    g.fillStyle = '#161310'; g.fillRect(0, 0, 420, 720);
    g.strokeStyle = 'rgba(154,142,131,0.3)'; g.lineWidth = 3; g.strokeRect(2, 2, 416, 716);
    g.fillStyle = '#f1ac35'; g.fillRect(0, 0, 420, 5);
    g.fillStyle = '#fff3df'; g.font = 'bold 30px "Microsoft YaHei", sans-serif';
    g.fillText('机房环境', 24, 56);
    g.fillStyle = 'rgba(225,194,140,0.55)'; g.font = '16px "IBM Plex Mono", monospace';
    g.fillText('ROOM / ENVIRONMENT', 24, 82);
    var items = [['温度', mTemp + ' ℃'], ['湿度', mHum + ' %'], ['机柜数', '14 台'], ['已装设备', list.length + ' 台'],
      ['UPS 负载', '38 %'], ['PUE', '1.32']];
    items.forEach(function (it, i) {
      var y = 130 + i * 84;
      g.fillStyle = 'rgba(255,255,255,0.05)';
      g.fillRect(20, y - 30, 380, 64);
      g.fillStyle = 'rgba(235,211,170,0.8)'; g.font = '18px "Microsoft YaHei", sans-serif';
      g.fillText(it[0], 36, y + 4);
      g.fillStyle = '#ffd68f'; g.font = 'bold 28px "IBM Plex Mono", monospace';
      g.textAlign = 'right'; g.fillText(it[1], 384, y + 6); g.textAlign = 'left';
    });
    g.fillStyle = 'rgba(225,194,140,0.45)'; g.font = '15px "IBM Plex Mono", monospace';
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
    W.box(0.34, 5.9, 9.9, new T.MeshStandardMaterial({ color: 0x0a1520, roughness: 0.6, metalness: 0.4 }),
      99.5, 4.4, 9.6, group, false, false);
    var mat = new T.MeshBasicMaterial({ map: tex, toneMapped: false });
    screen = new T.Mesh(new T.PlaneGeometry(9.2, 5.2), mat);
    screen.position.set(99.28, 4.4, 9.6);
    screen.rotation.y = -Math.PI / 2;
    group.add(screen);

    W.box(0.26, 3.0, 1.9, new T.MeshStandardMaterial({ color: 0x0a1520, roughness: 0.6, metalness: 0.4 }),
      99.5, 4.3, 3.3, group, false, false);
    var smat = new T.MeshBasicMaterial({ map: smallTex, toneMapped: false });
    sideScreen = new T.Mesh(new T.PlaneGeometry(1.72, 2.78), smat);
    sideScreen.position.set(99.32, 4.3, 3.3);
    sideScreen.rotation.y = -Math.PI / 2;
    group.add(sideScreen);

    W.sign('数据大屏  DATA WALL', '机房 / 全厂九区 / 设备实时态势', 8.4, 0.8,
      99.4, 8.0, 9.6, group, -Math.PI / 2, { bg: '#27221d', bar: '#f1ac35' });

    draw();
    W.anim(function (t) {
      if (t - lastTick < 2) return;
      lastTick = t;
      draw();
    });
    return group;
  }

  W.DASH = { init: init, refresh: draw, screen: function () { return screen; } };
})(WH);
