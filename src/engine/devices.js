/* ============================================================
 * ES Module 化改造：保留原 IIFE 结构，THREE / WH 命名空间改为显式 import。
 * 依赖顺序由 src/engine/start.js 统一保证。
 * ============================================================ */
import * as THREE from 'three';
import { WH } from './namespace.js';
/* ============================================================
 * devices.js — 设备目录 + 设备卡片 + 墙装/顶装安装件
 *
 * 设备外观 = 深色机壳 + 正面「设备卡片」：
 *   卡片由 Canvas 动态合成：顶部强调条 + 实物图标 + 设备铭牌 + 状态灯，
 *   贴图缺失的设备自动生成琥珀色「待补贴图」卡片，一眼可辨。
 * 设备不再集中陈列：由 interior.js 按安装位置贴墙 / 顶装 / 柜顶安装，
 *   电源线（红）与信号线（青）用 W.tubeMesh 合并成单网格。
 * 强调：每台设备背后一张径向光晕，缓慢呼吸。
 *
 * 贴图数据来自 src/sprites.js（tools/make_sprites.py 生成）。
 * ============================================================ */
(function (W) {
  'use strict';
  var T = THREE;

  /* ---------------- 设备目录（依据 V3.0 设备清单 / 六张模块图） ---------------- */
  var CATALOG = {
    zigbee: {
      title: 'ZigBee 终端', meta: '8 台 / 4 类', color: 0x39d98a,
      items: [
        ['315M信号转发器', 2], ['智能农业数据采集器', 2], ['协调器', 2], ['电源', 2]
      ]
    },
    env: {
      title: '环境检测模块', meta: '117 台 / 55 类', color: 0xf0bd2c,
      items: [
        ['电源', 3], ['CO2浓度传感器(433MHz)', 2], ['LoRaPM2.5传感器', 2],
        ['LoRa人体感应传感器', 2], ['LoRa光照传感器', 2], ['LoRa温湿度传感器', 2],
        ['LoRa震动传感器', 2], ['PM10传感器', 2], ['PM2.5传感器', 2],
        ['PM2.5传感器(NB-IoT)', 2], ['PM2.5传感器(蓝牙)', 2], ['人体传感器(WiFi)', 2],
        ['人体传感器(NB-IoT)', 2], ['位移传感器', 2], ['光敏电阻传感器', 2],
        ['光照传感器(433MHz)', 2], ['光照传感器(NB-IoT)', 2], ['光照传感器(WiFi)', 2],
        ['光照传感器(蓝牙)', 2], ['光电旋转编码器', 2], ['内遮阳', 2], ['加热', 2],
        ['喷灌', 2], ['土壤温湿度传感器(433MHz)', 2], ['声音传感器', 2], ['外遮阳', 2],
        ['天窗', 2], ['扭矩传感器', 2], ['拉压力传感器', 2], ['无线遥控开关', 2],
        ['智能插座', 2], ['气压传感器', 2], ['水帘', 2], ['温湿度传感器', 2],
        ['温湿度传感器(433MHz)', 2], ['温湿度传感器(NB-IoT)', 2], ['温湿度传感器(WiFi)', 2],
        ['温湿度传感器(蓝牙)', 2], ['激光测距传感器', 2], ['灯', 4], ['热偶传感器', 2],
        ['空气净化器', 2], ['红外热感传感器', 2], ['角度传感器', 2], ['超声波液位传感器', 2],
        ['转速传感器', 2], ['震动传感器', 2], ['震动传感器(NB-IoT)', 2], ['震动传感器(蓝牙)', 2],
        ['加湿器', 2], ['排风扇', 4], ['电动窗帘', 2], ['电动窗帘(WiFi)', 2],
        ['空调', 2], ['风扇', 4]
      ]
    },
    network: {
      title: '网络与平台', meta: '14 台 / 7 类', color: 0x9fb6cc,
      items: [
        ['DTU-串口转Socket', 2], ['条形码', 2], ['PC', 2], ['WiFi路由器', 2],
        ['网关(433MHz)', 2], ['网关(WiFi)', 2], ['蓝牙网关', 2]
      ]
    },
    personnel: {
      title: '人员管理模块', meta: '132 台 / 33 类', color: 0x35c5f1,
      items: [
        ['电源', 2], ['LoRa网关', 2], ['RFID 125K读写器', 4], ['RFID125K卡片', 8],
        ['RFID125K控制器', 4], ['RFID125K门禁', 4], ['RFID14443卡片', 8],
        ['RFID14443读写器', 4], ['RFID15693卡片', 8], ['RFID15693多路复用器', 2],
        ['RFID15693天线', 8], ['RFID15693读写器', 4], ['RFID18000卡片', 8],
        ['RFID18000读写器', 4], ['RFID2.4G卡片', 8], ['串口数码屏', 4],
        ['二维码', 2], ['应急按钮', 2], ['扫码枪', 4], ['数码管', 2],
        ['数码管(NB-IoT)', 2], ['数码管(WiFi)', 2], ['数码管(蓝牙)', 2],
        ['有源2.4G读卡器', 4], ['电磁锁', 2], ['门磁报警器', 2],
        ['LoRa继电器', 4], ['继电器', 4], ['继电器(433MHz)', 4],
        ['继电器(NB-IoT)', 4], ['继电器(WiFi)', 4], ['继电器(蓝牙)', 4], ['蜂鸣器', 2]
      ]
    },
    security: {
      title: '安防模块', meta: '29 台 / 14 类', color: 0xff6257,
      items: [
        ['电源', 3], ['LoRa烟雾传感器', 2], ['液化石油气传感器', 2], ['火焰传感器', 2],
        ['烟雾传感器', 2], ['烟雾传感器(433MHz)', 2], ['烟雾传感器(NB-IoT)', 2],
        ['烟雾传感器(WiFi)', 2], ['烟雾传感器(蓝牙)', 2], ['电容接近开关', 2],
        ['电感式接近开关', 2], ['红外反射开关', 2], ['红外对射光栅', 2], ['红外传感器(蓝牙)', 2]
      ]
    },
    lora: {
      title: 'LoRa 部分', meta: '4 台 / 2 类', color: 0xa88cff,
      items: [['LoRa网关', 2], ['电源', 2]]
    }
  };

  var ALL = [], seen = {};
  Object.keys(CATALOG).forEach(function (k) {
    CATALOG[k].items.forEach(function (it) {
      if (!seen[it[0]]) { seen[it[0]] = 1; ALL.push(it[0]); }
    });
  });

  /* ---------------- 材质 ---------------- */
  var chassis = new T.MeshStandardMaterial({
    color: 0x1b2833, roughness: 0.52, metalness: 0.38,
    emissive: 0x081420, emissiveIntensity: 0.5
  });
  var shelfMat = new T.MeshStandardMaterial({ color: 0x53708a, roughness: 0.55, metalness: 0.4 });

  /* ---------------- 设备卡片纹理 ----------------
   * 256×320：顶部强调条 + 图标区 + 铭牌 + 状态灯。
   * 有贴图 → 裁剪透明边后填满图标区；无贴图 → 琥珀色占位卡片。 */
  var CARD_W = 256, CARD_H = 320;
  var CARD_ASPECT = CARD_H / CARD_W;
  var ACCENT = '#35c5f1', WARN = '#f0a92e';
  var matCache = {};

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();
  }

  /* 裁掉图标四周的透明留白，让实物图案在卡片里更大更清晰 */
  function trimIcon(img) {
    var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    var c = document.createElement('canvas');
    c.width = iw; c.height = ih;
    var g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    var data;
    try { data = g.getImageData(0, 0, iw, ih).data; }
    catch (e) { return { c: c, w: iw, h: ih }; }
    var minX = iw, minY = ih, maxX = -1, maxY = -1;
    for (var y = 0; y < ih; y++) {
      var row = y * iw * 4;
      for (var x = 0; x < iw; x++) {
        if (data[row + x * 4 + 3] > 14) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return { c: c, w: iw, h: ih };
    var pad = 2;
    minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
    maxX = Math.min(iw - 1, maxX + pad); maxY = Math.min(ih - 1, maxY + pad);
    var out = document.createElement('canvas');
    out.width = maxX - minX + 1; out.height = maxY - minY + 1;
    out.getContext('2d').drawImage(c, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
    return { c: out, w: out.width, h: out.height };
  }

  function buildCard(name, icon) {
    var c = document.createElement('canvas');
    c.width = CARD_W; c.height = CARD_H;
    var g = c.getContext('2d');
    var accent = icon ? ACCENT : WARN;

    var grd = g.createLinearGradient(0, 0, 0, CARD_H);
    grd.addColorStop(0, 'rgba(23,38,52,0.99)');
    grd.addColorStop(0.55, 'rgba(13,24,34,0.99)');
    grd.addColorStop(1, 'rgba(7,15,23,0.99)');
    roundRect(g, 2, 2, CARD_W - 4, CARD_H - 4, 17);
    g.fillStyle = grd; g.fill();
    g.lineWidth = 2;
    g.strokeStyle = icon ? 'rgba(96,178,214,0.55)' : 'rgba(240,169,46,0.55)';
    g.stroke();

    /* 顶部强调条 + 内发光 */
    g.save();
    roundRect(g, 2, 2, CARD_W - 4, CARD_H - 4, 17); g.clip();
    var barGrd = g.createLinearGradient(0, 0, CARD_W, 0);
    barGrd.addColorStop(0, accent); barGrd.addColorStop(1, 'rgba(53,197,241,0.1)');
    g.fillStyle = icon ? barGrd : accent;
    g.globalAlpha = 0.9; g.fillRect(2, 2, CARD_W - 4, 4); g.globalAlpha = 1;
    var shine = g.createLinearGradient(0, 2, 0, 90);
    shine.addColorStop(0, icon ? 'rgba(53,197,241,0.10)' : 'rgba(240,169,46,0.10)');
    shine.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = shine; g.fillRect(2, 2, CARD_W - 4, 90);
    g.restore();

    /* 图标区 */
    if (icon) {
      var bw = 214, bh = 190, bx = (CARD_W - bw) / 2, by = 26;
      var s = Math.min(bw / icon.w, bh / icon.h);
      var dw = icon.w * s, dh = icon.h * s;
      g.shadowColor = 'rgba(53,197,241,0.35)'; g.shadowBlur = 14;
      g.drawImage(icon.c, bx + (bw - dw) / 2, by + (bh - dh) / 2, dw, dh);
      g.shadowBlur = 0;
    } else {
      g.strokeStyle = 'rgba(240,169,46,0.55)'; g.lineWidth = 3;
      roundRect(g, 88, 70, 80, 96, 10); g.stroke();
      g.beginPath(); g.moveTo(128, 70); g.lineTo(128, 50); g.stroke();
      g.beginPath(); g.arc(128, 46, 7, 0, Math.PI * 2); g.stroke();
      g.fillStyle = 'rgba(240,169,46,0.5)';
      g.fillRect(100, 96, 56, 5); g.fillRect(100, 112, 38, 5); g.fillRect(100, 128, 48, 5);
    }

    /* 分隔线 */
    g.strokeStyle = 'rgba(120,190,220,0.22)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(16, 230); g.lineTo(CARD_W - 16, 230); g.stroke();

    /* 铭牌 */
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#e8f6ff';
    g.font = 'bold 23px "Microsoft YaHei", "Noto Sans SC", sans-serif';
    var label = name;
    while (g.measureText(label).width > 194 && label.length > 4) label = label.slice(0, -1);
    if (label !== name) label = label.slice(0, -1) + '…';
    g.fillText(label, 16, 262);

    g.fillStyle = icon ? 'rgba(150,214,238,0.6)' : 'rgba(240,169,46,0.75)';
    g.font = '12px "IBM Plex Mono", Consolas, monospace';
    g.fillText(icon ? 'IOT NODE · ONLINE' : 'PLACEHOLDER · 待补贴图', 16, 284);

    /* 状态灯 */
    var led = icon ? '#3ee39a' : '#f0a92e';
    g.beginPath(); g.arc(228, 256, 12, 0, Math.PI * 2);
    g.fillStyle = icon ? 'rgba(62,227,154,0.16)' : 'rgba(240,169,46,0.16)'; g.fill();
    g.beginPath(); g.arc(228, 256, 5.5, 0, Math.PI * 2);
    g.fillStyle = led; g.fill();
    return c;
  }

  function cardTexture(name, icon) {
    var t = new T.CanvasTexture(buildCard(name, icon));
    t.encoding = T.sRGBEncoding;
    t.anisotropy = 8;
    return t;
  }

  function matFor(name) {
    if (!matCache[name]) {
      matCache[name] = new T.MeshBasicMaterial({
        map: cardTexture(name, null),
        transparent: true, alphaTest: 0.04, toneMapped: false
      });
    }
    return matCache[name];
  }

  /* 独立设备的强调光晕：共用一张材质，整体缓慢呼吸 */
  var stdHalo = null;
  function haloMat() {
    if (!stdHalo) {
      stdHalo = new T.MeshBasicMaterial({
        map: W.glowTexture, color: 0x2f7f9e, transparent: true, opacity: 0.46,
        blending: T.AdditiveBlending, depthWrite: false, toneMapped: false
      });
      W.anim(function (t) {
        stdHalo.opacity = 0.34 + 0.14 * (0.5 + 0.5 * Math.sin(t * 1.4));
      });
    }
    return stdHalo;
  }

  /* ---------------- 设备对象 ---------------- */
  var DEV = {
    catalog: CATALOG,
    all: ALL,
    instances: [],
    green: chassis,
    SPRITES: {},
    applySprites: null,
    matFor: matFor,

    /* 单台设备：深色机壳 + 正面设备卡片 */
    create: function (name, opts) {
      opts = opts || {};
      var g = W.group('设备·' + name);
      var w = opts.w || 0.34, h = opts.h || 0.44, d = opts.d || 0.16;
      var body = W.box(w, h, d, chassis, 0, h / 2, 0, g, false, false);
      var pw = w * 0.92, ph = pw * CARD_ASPECT;
      var panel = new T.Mesh(new T.PlaneGeometry(pw, ph), matFor(name));
      panel.position.set(0, h * 0.5, d / 2 + 0.006);
      g.add(panel);
      /* 光晕：让每台设备在墙面/顶面上有辨识度 */
      if (!opts.noHalo) {
        var halo = new T.Mesh(new T.PlaneGeometry(w * 1.9, h * 1.7), haloMat());
        halo.position.set(0, h * 0.5, -d * 0.5 - 0.012);
        halo.renderOrder = 1;
        g.add(halo);
      }
      if (opts.base) {
        W.box(w * 1.04, 0.055, d * 1.5, shelfMat, 0, 0.028, 0.01, g, false, false);
      }
      g.userData = {
        deviceName: name, panel: panel, body: body, isDevice: true,
        w: w, h: h, d: d, pw: pw, ph: ph
      };
      DEV.instances.push(g);
      return g;
    },

    /* 单个模块的代表设备名（用于按区域挑选） */
    names: function (module, n) {
      var items = (CATALOG[module] || CATALOG.env).items;
      return items.slice(0, n || items.length).map(function (i) { return i[0]; });
    }
  };

  /* 贴图替换接口：登记后调用一次即把占位卡片换成真实设备图标 */
  DEV.applySprites = function (map, done) {
    map = map || DEV.SPRITES;
    var counts = {};
    DEV.instances.forEach(function (g) {
      var n = g.userData.deviceName;
      counts[n] = (counts[n] || 0) + 1;
    });
    var names = Object.keys(map).filter(function (n) { return matCache[n]; });
    if (!names.length) { if (done) done(0); return; }
    var pending = names.length, touched = 0;
    names.forEach(function (name) {
      var img = new Image();
      img.onload = function () {
        var mat = matCache[name];
        var icon = trimIcon(img);
        var tex = cardTexture(name, icon);
        if (mat.map) mat.map.dispose();
        mat.map = tex;
        mat.needsUpdate = true;
        touched += counts[name] || 0;
        if (--pending === 0 && done) done(touched);
      };
      img.onerror = function () {
        if (--pending === 0 && done) done(touched);
      };
      img.src = map[name];
    });
  };

  W.DEV = DEV;
})(WH);
