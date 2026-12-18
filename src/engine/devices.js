/* ============================================================
 * devices.js — V6.0 工业设备目录 + 6 类物理外壳形态 + 矢量面板贴图
 *
 * 1) 移除廉价常亮发光雾团 stdHalo，改为机壳边框实体物理状态灯（绿色在线 / 红色告警）；
 * 2) 按设备职能区分 6 种真实工业硬件形态：
 *      gateway / ceiling_sensor / env_probe / rfid / actuator / industrial_box；
 * 3) 为 39 类暂缺实景贴图的设备绘制高精度工业工程矢量图标，彻底消除“待补贴图”占位标签。
 * ============================================================ */
import * as THREE from 'three';
import { WH } from './namespace.js';

(function (W) {
  'use strict';
  var T = THREE;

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
      title: '人员管理模块', meta: '132 台 / 33 类', color: 0xf1ac35,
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

  /* ---------------- 工业实体外壳材质 ---------------- */
  var chassis = new T.MeshStandardMaterial({
    color: 0x26313b, roughness: 0.44, metalness: 0.58, envMapIntensity: 1.05
  });
  var chassisDark = new T.MeshStandardMaterial({
    color: 0x1a2128, roughness: 0.55, metalness: 0.42
  });
  var alumMat = new T.MeshStandardMaterial({
    color: 0x9aa6b0, roughness: 0.34, metalness: 0.85, envMapIntensity: 1.15
  });
  var shelfMat = new T.MeshStandardMaterial({
    color: 0x526575, roughness: 0.48, metalness: 0.55
  });
  var probeMat = new T.MeshStandardMaterial({
    color: 0xc9d2d8, roughness: 0.42, metalness: 0.32
  });
  var ledOkMat = new T.MeshStandardMaterial({
    color: 0x3cd196, emissive: 0x3cd196, emissiveIntensity: 1.4, roughness: 0.3
  });
  var ledAlarmMat = new T.MeshStandardMaterial({
    color: 0xff4b3e, emissive: 0xff4b3e, emissiveIntensity: 1.9, roughness: 0.3
  });
  var ledOffMat = new T.MeshStandardMaterial({
    color: 0x45525c, roughness: 0.6, metalness: 0.2
  });

  /* ---------------- 6 类硬件外观形态识别 ---------------- */
  function housingKind(name) {
    if (/网关|路由|协调器|DTU|转发|PC/.test(name)) return 'gateway';
    if (/烟雾|火焰|气体|人体|红外|开关|光栅|蜂鸣器/.test(name)) return 'ceiling_sensor';
    if (/温湿度|PM|CO2|光照|光敏|气压|热偶|土壤|液位|震动|声音|采集器/.test(name)) return 'env_probe';
    if (/RFID|卡片|门禁|读卡|扫码|二维码|数码|电磁锁|门磁/.test(name)) return 'rfid';
    if (/风扇|排风|空调|加热|加湿|水帘|净化|遮阳|窗帘|天窗|喷灌/.test(name)) return 'actuator';
    return 'industrial_box';
  }

  /* ---------------- 工业矢量图标绘制（彻底消灭占位符文字） ---------------- */
  var CARD_W = 256, CARD_H = 320;
  var CARD_ASPECT = CARD_H / CARD_W;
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

  function trimIcon(img) {
    var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    var c = document.createElement('canvas');
    c.width = iw; c.height = ih;
    var g = c.getContext('2d', { willReadFrequently: true });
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

  function drawProceduralIcon(g, name, kind) {
    g.save();
    g.translate(128, 120);
    g.strokeStyle = '#92c4de';
    g.fillStyle = '#1f3344';
    g.lineWidth = 3;

    if (kind === 'gateway') {
      // 双天线网关盒
      g.fillStyle = '#243442';
      roundRect(g, -54, -22, 108, 66, 8); g.fill(); g.stroke();
      g.strokeStyle = '#b4c6d4'; g.lineWidth = 5;
      g.beginPath(); g.moveTo(-36, -22); g.lineTo(-36, -74); g.stroke();
      g.beginPath(); g.moveTo(36, -22); g.lineTo(36, -74); g.stroke();
      // RF 弧线
      g.strokeStyle = '#4fc0e8'; g.lineWidth = 2.2;
      g.beginPath(); g.arc(0, -68, 16, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
      g.beginPath(); g.arc(0, -68, 28, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
      // 端口指示灯
      for (var i = -36; i <= 36; i += 18) {
        g.fillStyle = i === 0 ? '#3cd196' : '#4fc0e8';
        g.fillRect(i - 4, 16, 8, 8);
      }
    } else if (kind === 'ceiling_sensor') {
      // 吸顶探头/烟感格栅
      g.fillStyle = '#2a3744';
      g.beginPath(); g.arc(0, 0, 62, 0, Math.PI * 2); g.fill(); g.stroke();
      g.strokeStyle = '#5c7f96'; g.lineWidth = 2;
      g.beginPath(); g.arc(0, 0, 44, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(0, 0, 22, 0, Math.PI * 2); g.stroke();
      for (var a = 0; a < 8; a++) {
        var ang = (a / 8) * Math.PI * 2;
        g.beginPath();
        g.moveTo(Math.cos(ang) * 26, Math.sin(ang) * 26);
        g.lineTo(Math.cos(ang) * 42, Math.sin(ang) * 42);
        g.stroke();
      }
      g.fillStyle = /烟雾|火焰|气体/.test(name) ? '#f07855' : '#4fc0e8';
      g.beginPath(); g.arc(0, -4, 7, 0, Math.PI * 2); g.fill();
    } else if (kind === 'env_probe') {
      // 百叶防辐射工业环境探头
      g.fillStyle = '#253543';
      roundRect(g, -46, -64, 92, 68, 8); g.fill(); g.stroke();
      g.fillStyle = '#111c26';
      g.fillRect(-32, -50, 64, 34);
      g.fillStyle = '#5ad4f5';
      g.font = 'bold 16px monospace';
      g.textAlign = 'center';
      g.fillText(/CO2/.test(name) ? 'PPM' : /PM/.test(name) ? 'PM2.5' : /光照|光敏/.test(name) ? 'LUX' : /震动/.test(name) ? 'VIB' : 'SENS', 0, -28);
      g.textAlign = 'left';
      // 底部百叶探头
      g.fillStyle = '#8fa4b5';
      for (var r = 0; r < 4; r++) {
        roundRect(g, -22, 12 + r * 14, 44, 9, 3);
        g.fill();
      }
    } else if (kind === 'rfid') {
      // 门禁读卡/数码显示面板
      g.fillStyle = '#1f2d3a';
      roundRect(g, -44, -68, 88, 132, 10); g.fill(); g.stroke();
      g.strokeStyle = '#4fc0e8'; g.lineWidth = 2.5;
      g.beginPath(); g.arc(0, -18, 14, -Math.PI * 0.75, -Math.PI * 0.25); g.stroke();
      g.beginPath(); g.arc(0, -18, 26, -Math.PI * 0.75, -Math.PI * 0.25); g.stroke();
      g.fillStyle = '#2b3d4f';
      roundRect(g, -24, 6, 48, 34, 4); g.fill(); g.stroke();
    } else if (kind === 'actuator') {
      // 风扇/空调执行器叶片
      g.fillStyle = '#23313d';
      roundRect(g, -56, -56, 112, 112, 12); g.fill(); g.stroke();
      g.strokeStyle = '#8cb4cc';
      g.beginPath(); g.arc(0, 0, 42, 0, Math.PI * 2); g.stroke();
      for (var b = 0; b < 4; b++) {
        g.save();
        g.rotate((b * Math.PI) / 2 + 0.35);
        g.fillStyle = '#6b9ab4';
        g.beginPath();
        g.ellipse(18, 0, 16, 7, 0.2, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      g.fillStyle = '#c8d6e0';
      g.beginPath(); g.arc(0, 0, 8, 0, Math.PI * 2); g.fill();
    } else {
      // DIN 导轨继电器/控制模块
      g.fillStyle = '#22303c';
      roundRect(g, -50, -56, 100, 112, 8); g.fill(); g.stroke();
      g.fillStyle = '#141e27';
      g.fillRect(-38, -36, 76, 44);
      g.strokeStyle = '#4fc0e8'; g.lineWidth = 2.4;
      g.beginPath(); g.moveTo(-22, -14); g.lineTo(-4, -14); g.lineTo(12, -26); g.moveTo(12, -14); g.lineTo(26, -14); g.stroke();
      for (var k = -30; k <= 30; k += 20) {
        g.fillStyle = '#8d9ca8';
        g.beginPath(); g.arc(k, 32, 5, 0, Math.PI * 2); g.fill();
      }
    }
    g.restore();
  }

  function buildCard(name, icon) {
    var c = document.createElement('canvas');
    c.width = CARD_W;
    c.height = CARD_H;
    var g = c.getContext('2d');
    var kind = housingKind(name);
    var accent = '#48a9ce';

    // 哑光工业机壳面板底
    var grd = g.createLinearGradient(0, 0, 0, CARD_H);
    grd.addColorStop(0, '#222d37');
    grd.addColorStop(0.6, '#172028');
    grd.addColorStop(1, '#10171e');
    roundRect(g, 2, 2, CARD_W - 4, CARD_H - 4, 10);
    g.fillStyle = grd;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(130, 162, 184, 0.36)';
    g.stroke();

    // 顶部细金属色条
    g.save();
    roundRect(g, 2, 2, CARD_W - 4, CARD_H - 4, 10);
    g.clip();
    g.fillStyle = accent;
    g.fillRect(2, 2, CARD_W - 4, 4);
    g.restore();

    // 四角螺丝孔
    g.fillStyle = '#5e6d7a';
    [[14, 16], [CARD_W - 14, 16], [14, CARD_H - 14], [CARD_W - 14, CARD_H - 14]].forEach(function (pt) {
      g.beginPath(); g.arc(pt[0], pt[1], 3.2, 0, Math.PI * 2); g.fill();
    });

    // 图标区
    if (icon) {
      var bw = 208, bh = 186, bx = (CARD_W - bw) / 2, by = 26;
      var s = Math.min(bw / icon.w, bh / icon.h);
      var dw = icon.w * s, dh = icon.h * s;
      g.drawImage(icon.c, bx + (bw - dw) / 2, by + (bh - dh) / 2, dw, dh);
    } else {
      drawProceduralIcon(g, name, kind);
    }

    // 铭牌分隔线
    g.strokeStyle = 'rgba(145, 175, 196, 0.22)';
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(16, 228); g.lineTo(CARD_W - 16, 228); g.stroke();

    // 铭牌文字
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#e2edf5';
    g.font = 'bold 22px "Microsoft YaHei", "Noto Sans SC", sans-serif';
    var label = name;
    while (g.measureText(label).width > 192 && label.length > 4) label = label.slice(0, -1);
    if (label !== name) label = label.slice(0, -1) + '…';
    g.fillText(label, 16, 260);

    g.fillStyle = 'rgba(160, 198, 220, 0.70)';
    g.font = '12px "IBM Plex Mono", Consolas, monospace';
    var subTag = kind.toUpperCase().replace('_', ' ') + ' · ONLINE';
    g.fillText(subTag, 16, 284);

    // 面板丝印指示圆
    g.beginPath(); g.arc(228, 256, 5.5, 0, Math.PI * 2);
    g.fillStyle = '#3cd196'; g.fill();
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
      matCache[name] = new T.MeshStandardMaterial({
        map: cardTexture(name, null),
        roughness: 0.48,
        metalness: 0.22
      });
    }
    return matCache[name];
  }

  function setLedState(g, online, alarm) {
    if (!g || !g.userData || !g.userData.ledMesh) return;
    g.userData.ledMesh.material = alarm ? ledAlarmMat : (online !== false ? ledOkMat : ledOffMat);
  }

  function iconSvg(name) {
    var kind = housingKind(name);
    if (kind === 'gateway') {
      return '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="10" width="16" height="9" rx="2" stroke="currentColor" stroke-width="1.5"/><path d="M8 10V4M16 10V4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="8" cy="14.5" r="1" fill="#3cd196"/><circle cx="12" cy="14.5" r="1" fill="currentColor"/><circle cx="16" cy="14.5" r="1" fill="currentColor"/></svg>';
    }
    if (kind === 'ceiling_sensor') {
      return '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="1.2"/><circle cx="12" cy="12" r="1.4" fill="#ff9a3c"/></svg>';
    }
    if (kind === 'env_probe') {
      return '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="5" y="4" width="14" height="9" rx="2" stroke="currentColor" stroke-width="1.5"/><path d="M9 15h6M9 18h6M10 21h4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
    }
    if (kind === 'rfid') {
      return '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="5" y="3.5" width="14" height="17" rx="2.5" stroke="currentColor" stroke-width="1.5"/><path d="M9.5 10.5a3.5 3.5 0 0 1 5 0M8 8a5.8 5.8 0 0 1 8 0" stroke="#35c5f1" stroke-width="1.3" stroke-linecap="round"/><rect x="8.5" y="13.5" width="7" height="4" rx="1" stroke="currentColor" stroke-width="1.2"/></svg>';
    }
    if (kind === 'actuator') {
      return '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="12" r="5" stroke="currentColor" stroke-width="1.3"/><path d="M12 7v10M7 12h10" stroke="currentColor" stroke-width="1.2"/></svg>';
    }
    return '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" stroke="currentColor" stroke-width="1.5"/><path d="M8 10h3l2.5-2.5M14 10h2" stroke="#35c5f1" stroke-width="1.4" stroke-linecap="round"/><circle cx="8" cy="15" r="1" fill="currentColor"/><circle cx="12" cy="15" r="1" fill="currentColor"/><circle cx="16" cy="15" r="1" fill="currentColor"/></svg>';
  }

  /* ---------------- 创建带真实硬件外形的设备 ---------------- */
  var DEV = {
    catalog: CATALOG,
    all: ALL,
    instances: [],
    green: chassis,
    SPRITES: {},
    applySprites: null,
    matFor: matFor,
    housingKind: housingKind,
    setLedState: setLedState,
    iconSvg: iconSvg,

    create: function (name, opts) {
      opts = opts || {};
      var g = W.group('设备·' + name);
      var kind = housingKind(name);
      var w = opts.w || 0.34, h = opts.h || 0.44, d = opts.d || 0.16;
      var body = W.box(w, h, d, chassis, 0, h / 2, 0, g, false, false);

      // 外壳金属特征部件（保留 6 类工业外观辨识度的同时精简子网格数）
      if (kind === 'gateway') {
        // 双 SMA 天线
        [-w * 0.3, w * 0.3].forEach(function (ax) {
          W.cyl(0.012, 0.016, h * 0.45, chassisDark, ax, h + h * 0.22, -d * 0.15, g, 8, false);
        });
      } else if (kind === 'ceiling_sensor') {
        // 圆形探头遮光罩环
        var ring = W.cyl(w * 0.42, w * 0.46, 0.04, alumMat, 0, h * 0.5, d * 0.5 + 0.015, g, 12, false);
        ring.rotation.x = Math.PI / 2;
      } else if (kind === 'env_probe') {
        // 底部单柱防辐射探头
        W.cyl(w * 0.18, w * 0.18, 0.08, probeMat, 0, -0.045, 0, g, 10, false);
      } else if (kind === 'rfid') {
        // 斜面读卡金属边框
        W.box(w * 1.04, h * 1.03, 0.025, alumMat, 0, h * 0.5, -d * 0.48, g, false, false);
      } else if (kind === 'actuator') {
        // 顶部金属防护筋
        W.box(w * 1.05, 0.035, d * 1.08, alumMat, 0, h - 0.018, 0, g, false, false);
      } else {
        // 工业控制箱 DIN 导轨安装唇口
        W.box(w * 0.86, 0.025, d * 1.06, alumMat, 0, h + 0.012, 0, g, false, false);
      }

      var pw = w * 0.90, ph = pw * CARD_ASPECT;
      var panel = new T.Mesh(new T.PlaneGeometry(pw, ph), matFor(name));
      panel.position.set(0, h * 0.5, d / 2 + 0.006);
      g.add(panel);

      // 物理状态指示灯（替代原有夸张霓虹雾团）
      var ledMesh = W.box(w * 0.14, 0.024, 0.02, ledOkMat, w * 0.34, h * 0.9, d / 2 + 0.008, g, false, false);

      if (opts.base) {
        W.box(w * 1.04, 0.055, d * 1.5, shelfMat, 0, 0.028, 0.01, g, false, false);
      }
      g.userData = {
        deviceName: name, panel: panel, body: body, ledMesh: ledMesh, isDevice: true,
        kind: kind, w: w, h: h, d: d, pw: pw, ph: ph
      };
      DEV.instances.push(g);
      return g;
    },

    names: function (module, n) {
      var items = (CATALOG[module] || CATALOG.env).items;
      return items.slice(0, n || items.length).map(function (i) { return i[0]; });
    }
  };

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
