/* ============================================================
 * installer.js — V6.0 工业设备安装、选中检查器、遥测绑定与撤销栈
 *
 * 新增能力：
 *   1) 非安装模式下点击 3D 设备选中并高亮外框，触发 device:selected 事件；
 *   2) Delete / Backspace 删除选中设备，Ctrl+Z 撤销（最多 30 步）；
 *   3) 设备绑定遥测 ID（bindId）、分区自动归属（inferZone）、告警阈值；
 *   4) 扩展可安装墙面至 B 区冷库与 F/E 隔断；
 *   5) 真实遥测与 2s 模拟读数刷新联动，同步更新设备 LED 与机房大屏。
 * ============================================================ */
import * as THREE from 'three';
import { WH } from './namespace.js';
import { inferZone } from '../iot/factoryMeta.js';

(function (W) {
  'use strict';
  var T = THREE;
  var KEY = 'wb.install.v1';
  var DEV_W = 0.30, DEV_H = 0.36, DEV_D = 0.12;

  var PLINTH_H = 0.07;
  var FLANGE_H = 0.02;
  var FLOOR_LIFT = PLINTH_H + FLANGE_H;
  var SNAP_FLOOR = 0.5, SNAP_WALL = 0.25;
  var COLLIDE_R = 0.55;
  var TRAY_Y = 0.15;
  var COL_OK = 0x35c5f1, COL_OK_EDGE = 0x7fe3ff;
  var COL_BAD = 0xff6257, COL_BAD_EDGE = 0xff8f86;
  var COL_POWER = 0x8d3228, COL_SIGNAL = 0x2c789a;

  var INSTALL = {
    devices: [],
    current: null,
    selectedId: null,
    rot: 0,
    active: false,
    ghost: null,
    roots: [],
    raycaster: null,
    ndc: null
  };
  var scene, camera, canvas;
  var dom = {};
  var undoStack = [];
  var selBox = null;
  var lastDashUpdate = 0;

  function cfg() {
    var C = W.CFG || {};
    return { HW: C.HW || 80, HD: C.HD || 48, EAVE: C.EAVE || 16 };
  }
  function annex() {
    return W.ANNEX || { x0: 80, x1: 100, z0: -4, z1: 16, floorY: 0.37 };
  }
  function floorYAt(x, z) {
    var A = annex();
    if (x >= A.x0 && x <= A.x1 && z >= A.z0 && z <= A.z1) return A.floorY + 0.03;
    return 0.03;
  }

  /* ---------------- 可安装表面（含 B 区冷库墙与 F/E 隔断） ---------------- */
  function surfaces() {
    var C = cfg(), A = annex();
    var fx = C.HW - 1, fz = C.HD - 1;
    var wx = C.HW - 0.4, wz = C.HD - 0.4;
    var top = C.EAVE - 2;
    return [
      { kind: 'floor', y: 0.03, x0: -fx, x1: fx, z0: -fz, z1: fz },
      { kind: 'floor', y: A.floorY + 0.03, x0: A.x0 + 0.8, x1: A.x1 - 0.8, z0: A.z0 + 0.8, z1: A.z1 - 0.8 },
      { kind: 'wallX', x: -wx, nx: 1, z0: -fz, z1: fz, y0: 0.3, y1: top },
      { kind: 'wallZ', z: -wz, nz: 1, x0: -fx, x1: fx, y0: 0.3, y1: top },
      { kind: 'wallZ', z: wz, nz: -1, x0: -fx, x1: fx, y0: 0.3, y1: top },
      { kind: 'wallX', x: wx, nx: -1, z0: -fz, z1: 4, y0: 0.3, y1: top },
      { kind: 'wallX', x: wx, nx: -1, z0: 9, z1: fz, y0: 0.3, y1: top },
      // 机房内墙
      { kind: 'wallZ', z: A.z0 + 0.4, nz: 1, x0: A.x0, x1: A.x1, y0: 0.4, y1: 7.6 },
      { kind: 'wallZ', z: A.z1 - 0.4, nz: -1, x0: A.x0, x1: A.x1, y0: 0.4, y1: 7.6 },
      { kind: 'wallX', x: A.x1 - 0.4, nx: -1, z0: A.z0, z1: A.z1, y0: 0.4, y1: 7.6 },
      // B 区冷库内外墙
      { kind: 'wallZ', z: -15.86, nz: 1, x0: 36.2, x1: 71.8, y0: 0.4, y1: 7.1 },
      { kind: 'wallZ', z: -16.14, nz: -1, x0: 36.2, x1: 71.8, y0: 0.4, y1: 7.1 },
      { kind: 'wallZ', z: -43.86, nz: 1, x0: 36.2, x1: 71.8, y0: 0.4, y1: 7.1 },
      { kind: 'wallX', x: 71.86, nx: -1, z0: -43.8, z1: -16.2, y0: 0.4, y1: 7.1 },
      { kind: 'wallX', x: 35.86, nx: -1, z0: -43.8, z1: -32.2, y0: 0.4, y1: 7.1 },
      { kind: 'wallX', x: 35.86, nx: -1, z0: -27.8, z1: -16.2, y0: 0.4, y1: 7.1 },
      // F/E 半高隔断
      { kind: 'wallZ', z: -9.88, nz: 1, x0: 36.2, x1: 71.8, y0: 0.4, y1: 2.1 },
      { kind: 'wallX', x: 35.88, nx: -1, z0: -9.8, z1: 5.8, y0: 0.4, y1: 2.1 }
    ];
  }

  function pickSurface(ray) {
    var best = null;
    surfaces().forEach(function (s) {
      var t;
      if (s.kind === 'floor') t = (s.y - ray.origin.y) / ray.direction.y;
      else if (s.kind === 'wallZ') t = (s.z - ray.origin.z) / ray.direction.z;
      else t = (s.x - ray.origin.x) / ray.direction.x;
      if (!isFinite(t) || t <= 0.4 || t > 220) return;
      var p = ray.origin.clone().addScaledVector(ray.direction, t);
      if (p.x < s.x0 || p.x > s.x1 || p.z < s.z0 || p.z > s.z1) return;
      if (s.kind !== 'floor' && (p.y < s.y0 || p.y > s.y1)) return;
      if (!best || t < best.t) best = { t: t, p: p, s: s };
    });
    return best;
  }

  function snap(v, step) { return Math.round(v / step) * step; }

  function conflicts(x, z) {
    for (var i = 0; i < INSTALL.devices.length; i++) {
      var d = INSTALL.devices[i];
      var dx = d.x - x, dz = d.z - z;
      if (dx * dx + dz * dz < COLLIDE_R * COLLIDE_R) return true;
    }
    return false;
  }

  function placementFor(hit) {
    if (!hit) return null;
    var s = hit.s, p = hit.p;
    var pl = { wall: s.kind !== 'floor', conflict: false };
    if (s.kind === 'floor') {
      var m = 0.4;
      pl.x = snap(Math.max(s.x0 + m, Math.min(s.x1 - m, p.x)), SNAP_FLOOR);
      pl.z = snap(Math.max(s.z0 + m, Math.min(s.z1 - m, p.z)), SNAP_FLOOR);
      pl.y = s.y + FLOOR_LIFT;
      pl.ry = (INSTALL.rot || 0);
    } else {
      var nx = s.nx || 0, nz = s.nz || 0;
      var u = s.kind === 'wallX' ? p.z : p.x;
      var u0 = (s.kind === 'wallX' ? s.z0 : s.x0) + DEV_W / 2 + 0.05;
      var u1 = (s.kind === 'wallX' ? s.z1 : s.x1) - DEV_W / 2 - 0.05;
      u = snap(Math.max(u0, Math.min(u1, u)), SNAP_WALL);
      var vy = snap(Math.max(s.y0 + DEV_H / 2, Math.min(s.y1 - DEV_H / 2, p.y)), SNAP_WALL);
      pl.ry = Math.atan2(nx, nz) + (INSTALL.rot || 0);
      if (s.kind === 'wallX') { pl.x = s.x + nx * (DEV_D / 2 + 0.01); pl.z = u; }
      else { pl.x = u; pl.z = s.z + nz * (DEV_D / 2 + 0.01); }
      pl.y = vy - DEV_H / 2;
    }
    pl.conflict = conflicts(pl.x, pl.z);
    return pl;
  }

  function telemetry(name, zone) {
    var n = name;
    if (/温湿度|温度/.test(n)) {
      var base = zone === 'B' ? W.rr(3.2, 5.4) : W.rr(20.5, 25.8);
      return { unit: '℃', v: base.toFixed(1) };
    }
    if (/湿度/.test(n)) return { unit: '%', v: W.rr(42, 66).toFixed(0) };
    if (/CO2|二氧化碳/.test(n)) return { unit: 'ppm', v: W.rr(390, 780).toFixed(0) };
    if (/PM2\.5|PM10/.test(n)) return { unit: 'μg/m³', v: W.rr(14, 48).toFixed(0) };
    if (/烟雾|火焰|气体/.test(n)) return { unit: '', v: '正常' };
    if (/光照|光敏/.test(n)) return { unit: 'lux', v: W.rr(180, 560).toFixed(0) };
    if (/液位/.test(n)) return { unit: '%', v: W.rr(35, 80).toFixed(0) };
    if (/气压/.test(n)) return { unit: 'kPa', v: W.rr(100, 102).toFixed(1) };
    if (/位移|测距|角度|扭矩|压力|震动/.test(n)) return { unit: 'mm', v: W.rr(0.2, 4.5).toFixed(2) };
    if (/电流|电表|电压/.test(n)) return { unit: 'A', v: W.rr(1.8, 7.2).toFixed(2) };
    if (/RFID|读卡|门禁|扫码/.test(n)) return { unit: '', v: '待机' };
    if (/门磁/.test(n)) return { unit: '', v: '闭合' };
    if (/继电器|开关|插座/.test(n)) return { unit: '', v: '通' };
    if (/风扇|空调|加湿|加热|净化/.test(n)) return { unit: '', v: '运行' };
    if (/数码管|屏/.test(n)) return { unit: '', v: '显示中' };
    return { unit: '', v: '在线' };
  }

  function moduleOf(name) {
    var cat = W.DEV.catalog;
    for (var k in cat) {
      if (cat[k].items.some(function (it) { return it[0] === name; })) return k;
    }
    return 'env';
  }

  /* ---------------- 安装件 & 线缆 ---------------- */
  var GALV = null;
  function galvMat() {
    if (!GALV) {
      GALV = new T.MeshStandardMaterial({ color: 0xa2b0ba, roughness: 0.34, metalness: 0.85, envMapIntensity: 1.15 });
    }
    return GALV;
  }

  function mountHardware(g, rec) {
    var M = W.mat;
    if (rec.wall) {
      W.box(DEV_W + 0.06, DEV_H + 0.06, 0.025, galvMat(), 0, DEV_H / 2, -(DEV_D / 2 + 0.014), g, false, false);
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (c) {
        var b = W.cyl(0.011, 0.011, 0.034, M.steelDark,
          c[0] * (DEV_W / 2 - 0.005), DEV_H / 2 + c[1] * (DEV_H / 2 - 0.005),
          -(DEV_D / 2 + 0.014), g, 8, false);
        b.rotation.x = Math.PI / 2;
      });
    } else {
      W.box(0.46, PLINTH_H, 0.34, M.concrete, 0, -FLOOR_LIFT + PLINTH_H / 2, 0, g, false, true);
      W.box(0.4, FLANGE_H, 0.34, galvMat(), 0, -FLANGE_H / 2, 0, g, false, false);
      [[-0.16, -0.13], [0.16, -0.13], [0.16, 0.13], [-0.16, 0.13]].forEach(function (p) {
        W.cyl(0.012, 0.012, 0.028, M.steelDark, p[0], 0.004, p[1], g, 8, false);
      });
    }
    W.cyl(0.018, 0.018, 0.05, M.dark, DEV_W / 2 - 0.05, 0, 0, g, 10, false);
  }

  function hashStr(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) & 0x7fffffff;
    return h;
  }

  function localize(rec, pts) {
    var c = Math.cos(rec.ry || 0), s = Math.sin(rec.ry || 0);
    return pts.map(function (p) {
      var dx = p[0] - rec.x, dy = p[1] - rec.y, dz = p[2] - rec.z;
      return [dx * c - dz * s, dy, dx * s + dz * c];
    });
  }

  function cablePaths(rec) {
    var ry = rec.ry || 0;
    var nx = Math.sin(ry), nz = Math.cos(ry);
    var fy = floorYAt(rec.x, rec.z);
    var gx = rec.x + (DEV_W / 2 - 0.05) * Math.cos(ry);
    var gz = rec.z - (DEV_W / 2 - 0.05) * Math.sin(ry);
    var power, off;
    if (!rec.wall) {
      var L = 0.6 + (hashStr(rec.id) % 5) * 0.1;
      var cy = fy + 0.02;
      var bx = -nx, bz = -nz;
      power = [
        [gx, rec.y + 0.01, gz],
        [gx, cy + 0.05, gz],
        [gx, cy, gz],
        [gx + bx * L * 0.5, cy, gz + bz * L * 0.5],
        [gx + bx * L, cy, gz + bz * L]
      ];
      off = [-nz * 0.035, 0, nx * 0.035];
    } else {
      var trayY = Math.max(TRAY_Y, fy + 0.12);
      if (trayY > rec.y - 0.10) trayY = fy + 0.02;
      var wx = rec.x - nx * (DEV_D / 2 + 0.01), wz = rec.z - nz * (DEV_D / 2 + 0.01);
      var ox = wx + nx * 0.02, oz = wz + nz * 0.02;
      var tx = -nz, tz = nx;
      power = [
        [gx, rec.y + 0.01, gz],
        [ox, rec.y - 0.02, oz],
        [ox, trayY + 0.08, oz],
        [ox, trayY, oz],
        [ox + tx * 0.25, trayY, oz + tz * 0.25],
        [ox + tx * 0.5, trayY, oz + tz * 0.5]
      ];
      off = [tx * 0.03 + nx * 0.008, 0, tz * 0.03 + nz * 0.008];
    }
    var signal = power.map(function (p) { return [p[0] + off[0], p[1] + off[1], p[2] + off[2]]; });
    return [power, signal];
  }

  function buildCables(g, rec) {
    var paths = cablePaths(rec);
    var tube = W.tubeMesh([
      { pts: localize(rec, paths[0]), color: COL_POWER, r: 0.01 },
      { pts: localize(rec, paths[1]), color: COL_SIGNAL, r: 0.008 }
    ], { parent: g, name: '线缆·' + rec.name, step: 0.08, maxSeg: 22 });
    tube.castShadow = false;
    tube.receiveShadow = false;
  }

  /* ---------------- 安装动效 ---------------- */
  var fxList = [], fxBound = false;
  function addFx(fn) {
    fxList.push(fn);
    if (!fxBound) {
      fxBound = true;
      W.anim(function (t, dt) {
        for (var i = fxList.length - 1; i >= 0; i--) {
          if (fxList[i](dt) === false) fxList.splice(i, 1);
        }
      });
    }
  }
  function easeOutBack(k) {
    var c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
  }
  function playInstallFx(g, rec) {
    var DUR = 0.45;
    g.scale.setScalar(0.65);
    var ringGeo = new T.RingGeometry(0.42, 0.5, 48);
    var ringMat = new T.MeshBasicMaterial({
      color: 0x35c5f1, transparent: true, opacity: 0.85, side: T.DoubleSide, depthWrite: false
    });
    var ring = new T.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(rec.x, floorYAt(rec.x, rec.z) + 0.03, rec.z);
    scene.add(ring);
    var e = 0;
    addFx(function (dt) {
      e += dt;
      var k = Math.min(1, e / DUR);
      g.scale.setScalar(0.65 + 0.35 * easeOutBack(k));
      var kr = Math.min(1, e / 1.0);
      ring.scale.setScalar((0.4 + (1.6 - 0.4) * kr) / 0.5);
      ringMat.opacity = 0.85 * (1 - kr);
      if (kr >= 1) {
        scene.remove(ring);
        ringGeo.dispose(); ringMat.dispose();
        g.scale.setScalar(1);
        return false;
      }
      return true;
    });
  }

  /* ---------------- 选中高亮外框 ---------------- */
  function syncSelectionBox() {
    if (!selBox && scene) {
      selBox = new T.Mesh(
        new T.BoxGeometry(DEV_W + 0.14, DEV_H + 0.14, DEV_D + 0.14),
        new T.MeshBasicMaterial({ color: 0x35c5f1, wireframe: true, transparent: true, opacity: 0.85 })
      );
      selBox.visible = false;
      scene.add(selBox);
    }
    if (!selBox) return;
    if (!INSTALL.selectedId) {
      selBox.visible = false;
      return;
    }
    var rec = INSTALL.devices.find(function (d) { return d.id === INSTALL.selectedId; });
    if (!rec) {
      INSTALL.selectedId = null;
      selBox.visible = false;
      return;
    }
    selBox.visible = true;
    selBox.position.set(rec.x, rec.y + DEV_H / 2, rec.z);
    selBox.rotation.set(0, rec.ry || 0, 0);
  }

  function selectDevice(id) {
    INSTALL.selectedId = id || null;
    syncSelectionBox();
    var rec = id ? INSTALL.devices.find(function (d) { return d.id === id; }) : null;
    if (W.bus) W.bus.emit('device:selected', rec ? Object.assign({}, rec) : null);
  }

  /* ---------------- 撤销栈（最多 30 步） ---------------- */
  function pushUndo(entry) {
    undoStack.push(entry);
    if (undoStack.length > 30) undoStack.shift();
    syncCount();
  }

  function undo() {
    if (!undoStack.length) { toast('没有可撤销的操作'); return; }
    var act = undoStack.pop();
    if (act.type === 'place') {
      removeById(act.id, true);
      toast('已撤销安装 ' + act.rec.name);
    } else if (act.type === 'remove') {
      restoreRecord(act.rec);
      toast('已恢复拆除的 ' + act.rec.name);
    } else if (act.type === 'clear') {
      clearAll(true);
      act.list.forEach(function (r) { restoreRecord(r); });
      toast('已恢复清空的 ' + act.list.length + ' 台设备');
    } else if (act.type === 'update') {
      updateDevice(act.id, act.prev, true);
      toast('已撤销属性修改');
    }
    syncCount();
  }

  /* ---------------- 增 / 删 / 改 / 查 ---------------- */
  function rootForId(id) {
    return INSTALL.roots.find(function (r) { return r.userData.installId === id; }) || null;
  }

  function makeDevice(rec) {
    var g = W.DEV.create(rec.name, { w: DEV_W, h: DEV_H, d: DEV_D, noHalo: true });
    g.position.set(rec.x, rec.y, rec.z);
    g.rotation.y = rec.ry || 0;
    g.userData.installId = rec.id;
    W.DEV.setLedState(g, rec.online, rec.alarm);
    mountHardware(g, rec);
    buildCables(g, rec);
    scene.add(g);
    INSTALL.roots.push(g);
    return g;
  }

  function normalizeRec(d) {
    var z = d.zone || inferZone(Number(d.x), Number(d.z));
    return {
      id: d.id || ('d' + Date.now().toString(36) + Math.floor(Math.random() * 9999).toString(36)),
      name: d.name,
      module: d.module || moduleOf(d.name),
      x: Number(d.x), y: Number(d.y), z: Number(d.z),
      ry: Number(d.ry) || 0, wall: !!d.wall,
      zone: z,
      bindId: d.bindId || '',
      minVal: d.minVal !== undefined ? d.minVal : null,
      maxVal: d.maxVal !== undefined ? d.maxVal : null,
      value: d.value !== undefined ? d.value : '',
      unit: d.unit || '',
      online: d.online !== false,
      alarm: !!d.alarm,
      lastRealMs: 0
    };
  }

  function restoreRecord(rec) {
    var norm = normalizeRec(rec);
    INSTALL.devices.push(norm);
    var g = makeDevice(norm);
    save();
    syncCount();
    if (W.DASH) W.DASH.refresh();
    return g;
  }

  function addRecord(rec, noUndo) {
    var norm = normalizeRec(rec);
    var g = restoreRecord(norm);
    if (!noUndo) pushUndo({ type: 'place', id: norm.id, rec: Object.assign({}, norm) });
    return g;
  }

  function placeAt(hit) {
    if (!INSTALL.current) return;
    var pl = placementFor(hit);
    if (!pl) return;
    if (pl.conflict) { toast('安装位置与现有设备冲突'); return; }
    var zone = inferZone(pl.x, pl.z);
    var tm = telemetry(INSTALL.current, zone);
    var rec = normalizeRec({
      id: 'd' + Date.now().toString(36) + Math.floor(Math.random() * 999).toString(36),
      name: INSTALL.current,
      module: moduleOf(INSTALL.current),
      x: pl.x, y: pl.y, z: pl.z, ry: pl.ry, wall: pl.wall,
      zone: zone,
      value: tm.v, unit: tm.unit, online: true, alarm: false
    });

    var g = addRecord(rec, false);
    playInstallFx(g, rec);
    selectDevice(rec.id);
    toast('基座固定 → 管线接驳 → 校准完成：' + rec.name +
      ' @' + rec.zone + '区 X' + rec.x.toFixed(1) + ' Z' + rec.z.toFixed(1));
  }

  function removeById(id, noUndo) {
    var i = INSTALL.devices.findIndex(function (d) { return d.id === id; });
    if (i < 0) return;
    var rec = INSTALL.devices.splice(i, 1)[0];
    if (!noUndo) pushUndo({ type: 'remove', id: rec.id, rec: Object.assign({}, rec) });
    INSTALL.roots = INSTALL.roots.filter(function (root) {
      if (root.userData.installId === id) { scene.remove(root); return false; }
      return true;
    });
    if (INSTALL.selectedId === id) selectDevice(null);
    save(); syncCount();
    if (W.DASH) W.DASH.refresh();
    toast('已拆除 ' + rec.name);
  }

  function updateDevice(id, patch, noUndo) {
    var rec = INSTALL.devices.find(function (d) { return d.id === id; });
    if (!rec) return null;
    if (!noUndo) {
      pushUndo({
        type: 'update',
        id: id,
        prev: {
          bindId: rec.bindId, zone: rec.zone, online: rec.online,
          minVal: rec.minVal, maxVal: rec.maxVal, alarm: rec.alarm
        }
      });
    }
    Object.assign(rec, patch);
    var root = rootForId(id);
    if (root) W.DEV.setLedState(root, rec.online, rec.alarm);
    save();
    syncSelectionBox();
    if (INSTALL.selectedId === id && W.bus) W.bus.emit('device:selected', Object.assign({}, rec));
    if (W.DASH) W.DASH.refresh();
    return rec;
  }

  function focusDevice(id) {
    var rec = INSTALL.devices.find(function (d) { return d.id === id; });
    if (!rec) return;
    selectDevice(rec.id);
    if (W.IOT && W.IOT.focusTarget) {
      W.IOT.focusTarget(rec.bindId || rec.name, rec.zone, [rec.x, rec.y + 0.3, rec.z]);
    }
  }

  function pickInstalledAt(ndc) {
    if (!INSTALL.roots.length) return null;
    var rc = new T.Raycaster();
    rc.setFromCamera(ndc, camera);
    var hits = rc.intersectObjects(INSTALL.roots, true);
    if (!hits.length) return null;
    var obj = hits[0].object;
    while (obj && !obj.userData.installId) obj = obj.parent;
    return obj ? obj.userData.installId : null;
  }

  function removeUnderPointer(ndc) {
    var id = pickInstalledAt(ndc);
    if (id) removeById(id);
  }

  /* ---------------- 遥测联动已安装设备 ---------------- */
  function metricForDevice(d, metrics) {
    if (!metrics) return null;
    var n = d.name;
    if (d.zone === 'B' && typeof metrics.cold === 'number') return { v: metrics.cold.toFixed(1), u: '℃', num: metrics.cold };
    if (/温湿度|温度/.test(n) && typeof metrics.temp === 'number') return { v: metrics.temp.toFixed(1), u: '℃', num: metrics.temp };
    if (/湿度/.test(n) && typeof metrics.humidity === 'number') return { v: String(Math.round(metrics.humidity)), u: '%', num: metrics.humidity };
    if (/CO2|二氧化碳/.test(n) && typeof metrics.co2 === 'number') return { v: String(Math.round(metrics.co2)), u: 'ppm', num: metrics.co2 };
    if (/PM2\.5|PM10/.test(n) && typeof metrics.pm25 === 'number') return { v: String(Math.round(metrics.pm25)), u: 'μg/m³', num: metrics.pm25 };
    if (/液位/.test(n) && typeof metrics.level === 'number') return { v: String(Math.round(metrics.level)), u: '%', num: metrics.level };
    if (/烟雾/.test(n) && typeof metrics.smoke === 'number') return { v: metrics.smoke > 1 ? '报警' : '正常', u: '', num: metrics.smoke };
    return null;
  }

  function updateFromTelemetry(t) {
    if (!t || !INSTALL.devices.length) return;
    var devLower = (t.device || '').toLowerCase();
    var touched = false;
    var now = Date.now();
    INSTALL.devices.forEach(function (d) {
      var bindMatch = d.bindId && devLower && d.bindId.toLowerCase() === devLower;
      var nameMatch = devLower && d.name.toLowerCase() === devLower;
      var zoneMatch = t.zone && d.zone === t.zone;
      if (!bindMatch && !nameMatch && !zoneMatch) return;

      var mapped = metricForDevice(d, t.metrics);
      if (mapped) {
        d.value = mapped.v;
        if (mapped.u) d.unit = mapped.u;
        d.lastRealMs = now;
        var outOfRange = (d.minVal !== null && mapped.num < d.minVal) || (d.maxVal !== null && mapped.num > d.maxVal);
        if (bindMatch || nameMatch) {
          d.alarm = !!t.alarm || outOfRange || ['alarm', 'error', 'fault', 'critical'].includes(t.status);
        } else if (outOfRange) {
          d.alarm = true;
        }
        touched = true;
      } else if (bindMatch || nameMatch) {
        d.alarm = !!t.alarm || ['alarm', 'error', 'fault', 'critical'].includes(t.status);
        d.lastRealMs = now;
        touched = true;
      }
      var root = rootForId(d.id);
      if (root) W.DEV.setLedState(root, d.online, d.alarm);
      if (INSTALL.selectedId === d.id && touched && W.bus) {
        W.bus.emit('device:selected', Object.assign({}, d));
      }
    });

    if (touched && now - lastDashUpdate > 1500) {
      lastDashUpdate = now;
      if (W.DASH) W.DASH.refresh();
    }
  }

  /* ---------------- 幽灵预览 ---------------- */
  var ghostMat, ghostEdgeMat, ghostPlateMat, ghostFloorPlate, ghostWallPlate;

  function rectLoop(w, d, mat) {
    var hw = w / 2, hd = d / 2;
    var geo = new T.BufferGeometry().setFromPoints([
      new T.Vector3(-hw, 0, -hd), new T.Vector3(hw, 0, -hd),
      new T.Vector3(hw, 0, hd), new T.Vector3(-hw, 0, hd)
    ]);
    return new T.LineLoop(geo, mat);
  }

  function setGhostState(wall, bad) {
    ghostMat.color.setHex(bad ? COL_BAD : COL_OK);
    var edgeCol = bad ? COL_BAD_EDGE : COL_OK_EDGE;
    ghostEdgeMat.color.setHex(edgeCol);
    ghostPlateMat.color.setHex(edgeCol);
    ghostFloorPlate.visible = !wall;
    ghostWallPlate.visible = !!wall;
  }

  function updateGhost() {
    if (!INSTALL.active || !INSTALL.current || !INSTALL.ghost) {
      if (INSTALL.ghost) INSTALL.ghost.visible = false;
      return;
    }
    var ray = new T.Raycaster();
    ray.setFromCamera(pointerNdc(), camera);
    var hit = pickSurface(ray.ray);
    var gh = INSTALL.ghost;
    if (!hit) { gh.visible = false; return; }
    var pl = placementFor(hit);
    gh.visible = true;
    gh.position.set(pl.x, pl.y, pl.z);
    gh.rotation.set(0, pl.ry, 0);
    setGhostState(pl.wall, pl.conflict);
  }

  function buildGhost() {
    var g = new T.Group();
    ghostMat = new T.MeshBasicMaterial({ color: COL_OK, transparent: true, opacity: 0.22, depthWrite: false });
    ghostEdgeMat = new T.LineBasicMaterial({ color: COL_OK_EDGE, transparent: true, opacity: 0.9 });
    ghostPlateMat = new T.LineBasicMaterial({ color: COL_OK_EDGE, transparent: true, opacity: 0.95 });
    var edge = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(DEV_W, DEV_H, DEV_D)), ghostEdgeMat);
    edge.position.y = DEV_H / 2;
    var b = new T.Mesh(new T.BoxGeometry(DEV_W, DEV_H, DEV_D), ghostMat);
    b.position.y = DEV_H / 2;
    ghostFloorPlate = rectLoop(0.4, 0.34, ghostPlateMat);
    ghostFloorPlate.position.y = -FLOOR_LIFT + 0.005;
    ghostWallPlate = rectLoop(DEV_W + 0.06, DEV_H + 0.06, ghostPlateMat);
    ghostWallPlate.rotation.x = Math.PI / 2;
    ghostWallPlate.position.set(0, DEV_H / 2, -(DEV_D / 2 + 0.014));
    g.add(b); g.add(edge); g.add(ghostFloorPlate); g.add(ghostWallPlate);
    g.visible = false;
    scene.add(g);
    return g;
  }

  function isFp() { return document.body.classList.contains('fp-mode'); }
  function pointerNdc() {
    if (isFp()) return new T.Vector2(0, 0);
    return INSTALL.ndc.clone();
  }

  function bindPointer() {
    canvas.addEventListener('pointermove', function (e) {
      INSTALL.ndc.set((e.clientX / window.innerWidth) * 2 - 1,
        -(e.clientY / window.innerHeight) * 2 + 1);
    });
    canvas.addEventListener('click', function () {
      if (INSTALL.moved) return;
      if (INSTALL.active && INSTALL.current) {
        var rc = new T.Raycaster();
        rc.setFromCamera(pointerNdc(), camera);
        var hit = pickSurface(rc.ray);
        if (hit) placeAt(hit);
        return;
      }
      // 非安装模式：拾取已安装设备弹出属性检查器
      var hitId = pickInstalledAt(INSTALL.ndc);
      if (hitId) selectDevice(hitId);
      else if (INSTALL.selectedId) selectDevice(null);
    });
    var downX = 0, downY = 0;
    canvas.addEventListener('pointerdown', function (e) {
      downX = e.clientX; downY = e.clientY; INSTALL.moved = false;
    });
    canvas.addEventListener('pointerup', function (e) {
      INSTALL.moved = Math.abs(e.clientX - downX) + Math.abs(e.clientY - downY) > 6;
    });
    canvas.addEventListener('contextmenu', function (e) {
      if (!INSTALL.active) return;
      e.preventDefault();
      removeUnderPointer(INSTALL.ndc);
    });
    document.addEventListener('keydown', function (e) {
      var tag = (e.target && e.target.tagName) || '';
      if (/INPUT|SELECT|TEXTAREA/.test(tag)) return;
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        undo();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && INSTALL.selectedId) {
        e.preventDefault();
        removeById(INSTALL.selectedId);
        return;
      }
      if (!INSTALL.active) return;
      if (e.key === 'r' || e.key === 'R') { INSTALL.rot += Math.PI / 4; }
      if (e.key === 'Escape') { setActive(false); toast('已退出安装模式'); }
    });
  }

  /* ---------------- 设备库 UI ---------------- */
  var MODULE_TABS = [
    ['all', '全部'], ['env', '环境'], ['security', '安防'],
    ['personnel', '人员'], ['network', '网络'], ['zigbee', 'ZigBee'], ['lora', 'LoRa']
  ];
  var filterModule = 'all', filterText = '';

  function iconFor(name) {
    var src = W.DEV.SPRITES && W.DEV.SPRITES[name];
    if (src) return '<img class="lib-ico" src="' + src + '" alt="">';
    return '<span class="lib-ico lib-ico-none">' + W.DEV.iconSvg(name) + '</span>';
  }

  function renderPalette() {
    var tabBox = dom.tabs, grid = dom.grid;
    tabBox.innerHTML = MODULE_TABS.map(function (t) {
      return '<button type="button" class="lib-tab' + (filterModule === t[0] ? ' active' : '') +
        '" data-m="' + t[0] + '">' + t[1] + '</button>';
    }).join('');
    var names = W.DEV.all.filter(function (n) {
      if (filterText && n.toLowerCase().indexOf(filterText.toLowerCase()) < 0) return false;
      if (filterModule !== 'all' && moduleOf(n) !== filterModule) return false;
      return true;
    });
    grid.innerHTML = names.map(function (n) {
      var on = INSTALL.current === n ? ' active' : '';
      return '<button type="button" class="lib-item' + on + '" data-n="' + n + '" title="' + n + '">' +
        iconFor(n) + '<span>' + n + '</span></button>';
    }).join('') || '<p class="lib-empty">没有匹配的设备</p>';
    dom.count.textContent = names.length + ' 类';

    Array.prototype.forEach.call(tabBox.querySelectorAll('.lib-tab'), function (b) {
      b.addEventListener('click', function () {
        filterModule = b.dataset.m; renderPalette();
      });
    });
    Array.prototype.forEach.call(grid.querySelectorAll('.lib-item'), function (b) {
      b.addEventListener('click', function () {
        pickDevice(b.dataset.n);
      });
    });
  }

  function pickDevice(name) {
    INSTALL.current = name;
    INSTALL.rot = 0;
    setActive(true);
    dom.hint.innerHTML = '已选择 <b>' + name + '</b> · 点击场景安装 · <kbd>R</kbd> 旋转 · 右键拆除';
    renderPalette();
  }

  function setActive(on) {
    INSTALL.active = on;
    if (INSTALL.ghost) INSTALL.ghost.visible = false;
    document.body.classList.toggle('install-mode', on);
    if (!on) {
      INSTALL.current = null;
      dom.hint.innerHTML = '选择设备 → 点击场景安装 · 非安装模式点设备可绑定遥测/删除';
    }
    renderPalette();
  }

  function syncCount() {
    if (dom.total) dom.total.textContent = INSTALL.devices.length + ' 台';
    if (dom.clear) dom.clear.disabled = !INSTALL.devices.length;
    if (dom.undo) dom.undo.disabled = !undoStack.length;
  }

  function seed() {
    var demo = [
      ['温湿度传感器', 9, 2.6, -47.4, 0, 'TEMP-A01', 'A'],
      ['CO2浓度传感器(433MHz)', 1, 2.9, -47.4, 0, 'CO2-A01', 'A'],
      ['烟雾传感器', 79.4, 3.6, -2.0, -Math.PI / 2, 'SMOKE-F01', 'F'],
      ['温湿度传感器(WiFi)', 99.5, 2.4, 1.6, -Math.PI / 2, 'TEMP-M01', 'M'],
      ['网关(433MHz)', 99.5, 2.2, 9.5, -Math.PI / 2, 'GW-M01', 'M'],
      ['RFID 125K读写器', 66.0, 1.7, 47.4, Math.PI, 'RFID-D01', 'D'],
      ['LoRa温湿度传感器', 54.0, 2.6, -43.7, 0, 'COLD-B01', 'B'],
      ['震动传感器', -47.0, 2.0, -10.5, 0, 'VIB-P01', 'P']
    ];
    demo.forEach(function (d) {
      var tm = telemetry(d[0], d[6]);
      addRecord({
        id: 'd' + Date.now().toString(36) + Math.floor(Math.random() * 9999).toString(36),
        name: d[0], module: moduleOf(d[0]),
        x: d[1], y: d[2], z: d[3], ry: d[4], wall: true,
        bindId: d[5], zone: d[6],
        value: tm.v, unit: tm.unit, online: true, alarm: false
      }, false);
    });
    toast('已部署 8 台预绑定示教设备（支持选中绑定/Del删除）');
  }

  function save() {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(INSTALL.devices.map(function (d) {
        return {
          id: d.id, name: d.name, module: d.module,
          x: d.x, y: d.y, z: d.z, ry: d.ry, wall: d.wall,
          zone: d.zone, bindId: d.bindId || '',
          minVal: d.minVal, maxVal: d.maxVal,
          value: d.value, unit: d.unit, online: d.online !== false, alarm: d.alarm
        };
      })));
    } catch (e) {}
  }

  function load() {
    var raw = null;
    try { raw = window.localStorage.getItem(KEY); } catch (e) {}
    if (!raw) return;
    try {
      var arr = JSON.parse(raw);
      if (Array.isArray(arr)) arr.forEach(function (d) {
        if (!d || !d.name) return;
        var rec = normalizeRec(d);
        INSTALL.devices.push(rec);
        makeDevice(rec);
      });
    } catch (e) {}
  }

  function toast(msg) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  function clearAll(noUndo) {
    if (!noUndo && INSTALL.devices.length) {
      pushUndo({ type: 'clear', list: INSTALL.devices.map(function (d) { return Object.assign({}, d); }) });
    }
    INSTALL.roots.forEach(function (r) { scene.remove(r); });
    INSTALL.roots = [];
    INSTALL.devices = [];
    selectDevice(null);
    syncCount();
  }

  function exportJSON() {
    return JSON.stringify({
      schema: 'warehouse-twin/deployment',
      version: 2,
      exportedAt: new Date().toISOString(),
      count: INSTALL.devices.length,
      devices: INSTALL.devices
    }, null, 2);
  }

  function importJSON(text) {
    var data = JSON.parse(text);
    var list = Array.isArray(data) ? data : (data && data.devices);
    if (!Array.isArray(list)) throw new Error('文件格式不正确：缺少 devices 数组');
    if (list.length > 500) throw new Error('单次最多导入 500 台设备');
    var valid = list.filter(function (d) {
      return d && typeof d.name === 'string' && d.name && isFinite(d.x) && isFinite(d.y) && isFinite(d.z);
    });
    if (!valid.length) throw new Error('没有可导入的有效设备记录');

    clearAll(true);
    valid.forEach(function (d) { restoreRecord(d); });
    toast('已导入 ' + valid.length + ' 台设备');
  }

  function saveText(filename, text) {
    if (window.__TAURI_INTERNALS__) {
      import('@tauri-apps/plugin-dialog')
        .then(function (mod) {
          return mod.save({
            defaultPath: filename,
            filters: [{ name: '部署方案 JSON', extensions: ['json'] }]
          });
        })
        .then(function (path) {
          if (!path) return null;
          return import('@tauri-apps/api/core').then(function (core) {
            return core.invoke('save_text_file', { path: path, text: text });
          });
        })
        .then(function (done) {
          if (done !== null) toast('部署方案已导出');
        })
        .catch(function (e) { toast('导出失败：' + (e && e.message ? e.message : e)); });
      return;
    }
    var blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
    toast('部署方案已导出');
  }

  function exportDeployment() {
    var name = 'warehouse_deployment_' + new Date().toISOString().slice(0, 10) + '.json';
    saveText(name, exportJSON());
  }

  function pickImport() {
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = function () {
      var file = input.files && input.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try { importJSON(String(reader.result)); }
        catch (e) { toast('导入失败：' + (e && e.message ? e.message : e)); }
      };
      reader.readAsText(file);
    };
    input.click();
  }

  function init(sc) {
    scene = sc;
    camera = W.CAMERA;
    canvas = document.getElementById('scene');
    dom.tabs = document.getElementById('libTabs');
    dom.grid = document.getElementById('libGrid');
    dom.hint = document.getElementById('libHint');
    dom.count = document.getElementById('libCount');
    dom.total = document.getElementById('libTotal');
    dom.clear = document.getElementById('libClear');
    dom.undo = document.getElementById('libUndo');

    if (!dom.grid) return;
    INSTALL.ndc = new T.Vector2(0, 0);
    INSTALL.ghost = buildGhost();
    bindPointer();
    load();
    renderPalette();
    syncCount();

    var search = document.getElementById('libSearch');
    if (search) {
      search.addEventListener('input', function () {
        filterText = search.value.trim();
        renderPalette();
      });
    }
    if (dom.clear) {
      dom.clear.addEventListener('click', function () {
        if (!INSTALL.devices.length) return;
        clearAll(false);
        save(); syncCount();
        if (W.DASH) W.DASH.refresh();
        toast('已清空全部自定义设备（可 Ctrl+Z 撤销）');
      });
    }
    if (dom.undo) dom.undo.addEventListener('click', undo);
    var seedBtn = document.getElementById('libSeed');
    if (seedBtn) seedBtn.addEventListener('click', seed);
    var cancel = document.getElementById('libCancel');
    if (cancel) cancel.addEventListener('click', function () { setActive(false); });
    var expBtn = document.getElementById('libExport');
    if (expBtn) expBtn.addEventListener('click', exportDeployment);
    var impBtn = document.getElementById('libImport');
    if (impBtn) impBtn.addEventListener('click', pickImport);

    // 2s 模拟读数刷新（仅在非 live 且 10s 内无真实遥测覆盖时生效）
    setInterval(function () {
      var S = W.state || {};
      if (S.dataMode === 'live' || !INSTALL.devices.length) return;
      var now = Date.now();
      INSTALL.devices.forEach(function (d) {
        if (now - (d.lastRealMs || 0) < 10000) return;
        var tm = telemetry(d.name, d.zone);
        if (tm.u) { d.value = tm.v; d.unit = tm.u; }
      });
      if (INSTALL.selectedId && W.bus) {
        var cur = INSTALL.devices.find(function (d) { return d.id === INSTALL.selectedId; });
        if (cur) W.bus.emit('device:selected', Object.assign({}, cur));
      }
    }, 2200);

    W.anim(function () { updateGhost(); });
    if (W.DASH) W.DASH.refresh();
    if (window.location.search.indexOf('seed=1') >= 0 && !INSTALL.devices.length) seed();
  }

  INSTALL.init = init;
  INSTALL.setActive = setActive;
  INSTALL.pick = pickDevice;
  INSTALL.select = selectDevice;
  INSTALL.updateDevice = updateDevice;
  INSTALL.removeById = removeById;
  INSTALL.focusDevice = focusDevice;
  INSTALL.undo = undo;
  INSTALL.updateFromTelemetry = updateFromTelemetry;
  INSTALL.exportJSON = exportJSON;
  INSTALL.importJSON = importJSON;
  INSTALL.clearAll = function () { clearAll(true); save(); syncCount(); };
  W.INSTALL = INSTALL;
})(WH);
