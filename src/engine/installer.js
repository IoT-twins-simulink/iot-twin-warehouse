/* ============================================================
 * ES Module 化改造：保留原 IIFE 结构，THREE / WH 命名空间改为显式 import。
 * 依赖顺序由 src/engine/start.js 统一保证。
 * ============================================================ */
import * as THREE from 'three';
import { WH } from './namespace.js';
/* ============================================================
 * installer.js — 自定义设备安装（工业安装规范拟真化）
 *  · 左侧「设备库」按模块/关键词挑设备
 *  · 点击场景（地面 / 墙面）安装，R 旋转，Esc 取消，右键拆除
 *  · 地面安装：混凝土基座 + 镀锌法兰板 + 地脚螺栓；墙面安装：镀锌背板 + 膨胀螺栓
 *  · 每台设备自动接驳电源线（红）/ 信号线（青），落地或沿墙垂落至线槽
 *  · 网格吸附（地面 0.5m / 墙面 0.25m）+ 与现有设备的碰撞检测
 *  · 安装动效：弹性落位 + 校准光环扩散
 *  · 安装结果写入 localStorage，并驱动机房数据大屏
 * ============================================================ */
(function (W) {
  'use strict';
  var T = THREE;
  var KEY = 'wb.install.v1';
  var DEV_W = 0.30, DEV_H = 0.36, DEV_D = 0.12;

  /* 安装工艺常量 */
  var PLINTH_H = 0.07;                 // 混凝土基座高
  var FLANGE_H = 0.02;                 // 镀锌法兰板厚
  var FLOOR_LIFT = PLINTH_H + FLANGE_H;      // 地面安装设备底面抬升量（基座+法兰正好落地）
  var SNAP_FLOOR = 0.5, SNAP_WALL = 0.25;
  var COLLIDE_R = 0.55;
  var TRAY_Y = 0.15;                   // 墙面线槽高度
  var COL_OK = 0x35c5f1, COL_OK_EDGE = 0x7fe3ff;
  var COL_BAD = 0xff6257, COL_BAD_EDGE = 0xff8f86;
  var COL_POWER = 0xa03b2c, COL_SIGNAL = 0x2f86ad;

  var INSTALL = {
    devices: [],       // {id,name,module,x,y,z,ry,value,unit,online,alarm}
    current: null,
    rot: 0,
    active: false,
    ghost: null,
    roots: [],
    raycaster: null,
    ndc: null
  };
  var scene, camera, canvas;
  var dom = {};
  var yawBase = 0;

  /* ---------------- 总平面契约（运行时读取，环境模块可整体改尺寸） ---------------- */
  function cfg() {
    var C = W.CFG || {};
    return { HW: C.HW || 80, HD: C.HD || 48, EAVE: C.EAVE || 16 };
  }
  function annex() {
    return W.ANNEX || { x0: 80, x1: 100, z0: -4, z1: 16, floorY: 0.37 };
  }
  /* 某点脚下的地坪标高（机房架空地板略高） */
  function floorYAt(x, z) {
    var A = annex();
    if (x >= A.x0 && x <= A.x1 && z >= A.z0 && z <= A.z1) return A.floorY + 0.03;
    return 0.03;
  }

  /* ---------------- 表面定义：地面 + 厂房/机房墙面 ---------------- */
  function surfaces() {
    var C = cfg(), A = annex();
    var fx = C.HW - 1, fz = C.HD - 1;        // 厂房内空
    var wx = C.HW - 0.4, wz = C.HD - 0.4;    // 墙面位置
    var top = C.EAVE - 2;                    // 可安装高度上限
    return [
      { kind: 'floor', y: 0.03, x0: -fx, x1: fx, z0: -fz, z1: fz },
      { kind: 'floor', y: A.floorY + 0.03, x0: A.x0 + 0.8, x1: A.x1 - 0.8, z0: A.z0 + 0.8, z1: A.z1 - 0.8 },
      { kind: 'wallX', x: -wx, nx: 1, z0: -fz, z1: fz, y0: 0.3, y1: top },
      { kind: 'wallZ', z: -wz, nz: 1, x0: -fx, x1: fx, y0: 0.3, y1: top },
      { kind: 'wallZ', z: wz, nz: -1, x0: -fx, x1: fx, y0: 0.3, y1: top },
      /* 东墙：z 4..9 为人行门洞，墙体断开两段 */
      { kind: 'wallX', x: wx, nx: -1, z0: -fz, z1: 4, y0: 0.3, y1: top },
      { kind: 'wallX', x: wx, nx: -1, z0: 9, z1: fz, y0: 0.3, y1: top },
      { kind: 'wallZ', z: A.z0 + 0.4, nz: 1, x0: A.x0, x1: A.x1, y0: 0.4, y1: 7.6 },
      { kind: 'wallZ', z: A.z1 - 0.4, nz: -1, x0: A.x0, x1: A.x1, y0: 0.4, y1: 7.6 },
      { kind: 'wallX', x: A.x1 - 0.4, nx: -1, z0: A.z0, z1: A.z1, y0: 0.4, y1: 7.6 }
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

  /* ---------------- 落点计算：ghost 预览与 placeAt 共用 ---------------- */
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
      /* 沿墙方向 / 高度分别吸附 0.25m，设备不越出墙面 */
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

  /* ---------------- 设备遥测（按名称推断量纲） ---------------- */
  function telemetry(name) {
    var n = name;
    if (/温湿度|温度/.test(n)) return { unit: '℃', v: W.rr(18, 27).toFixed(1) };
    if (/湿度/.test(n)) return { unit: '%', v: W.rr(40, 68).toFixed(0) };
    if (/CO2|二氧化碳/.test(n)) return { unit: 'ppm', v: W.rr(380, 860).toFixed(0) };
    if (/PM2\.5|PM10/.test(n)) return { unit: 'μg/m³', v: W.rr(12, 58).toFixed(0) };
    if (/烟雾|火焰|气体/.test(n)) return { unit: '', v: W.rnd() > 0.9 ? '有烟' : '正常' };
    if (/光照|光敏/.test(n)) return { unit: 'lux', v: W.rr(120, 620).toFixed(0) };
    if (/液位/.test(n)) return { unit: '%', v: W.rr(30, 85).toFixed(0) };
    if (/气压/.test(n)) return { unit: 'kPa', v: W.rr(99, 103).toFixed(1) };
    if (/位移|测距|角度|扭矩|压力/.test(n)) return { unit: 'mm', v: W.rr(0, 12).toFixed(2) };
    if (/电流|电表|电压/.test(n)) return { unit: 'A', v: W.rr(1.5, 7.8).toFixed(2) };
    if (/RFID|读卡|门禁|扫码/.test(n)) return { unit: '', v: '待机' };
    if (/门磁/.test(n)) return { unit: '', v: '闭合' };
    if (/继电器|开关|插座/.test(n)) return { unit: '', v: W.rnd() > 0.5 ? '通' : '断' };
    if (/风扇|空调|加湿|加热|净化/.test(n)) return { unit: '', v: W.rnd() > 0.5 ? '运行' : '待机' };
    if (/数码管|屏/.test(n)) return { unit: '', v: '显示中' };
    if (/网关|DTU|路由|协调器|服务器|PC|转发/.test(n)) return { unit: '', v: '在线' };
    return { unit: '', v: '在线' };
  }

  function moduleOf(name) {
    var cat = W.DEV.catalog;
    for (var k in cat) {
      if (cat[k].items.some(function (it) { return it[0] === name; })) return k;
    }
    return 'env';
  }

  /* ---------------- 安装件：基座 / 背板 / 螺栓 / 格兰头 ---------------- */
  var GALV = null;
  function galvMat() {
    if (!GALV) {
      GALV = new T.MeshStandardMaterial({ color: 0xa7b6c0, roughness: 0.34, metalness: 0.85 });
    }
    return GALV;
  }

  function mountHardware(g, rec) {
    var M = W.mat;
    if (rec.wall) {
      /* 镀锌安装背板（比设备大 0.06m）+ 4 颗膨胀螺栓 */
      W.box(DEV_W + 0.06, DEV_H + 0.06, 0.025, galvMat(), 0, DEV_H / 2, -(DEV_D / 2 + 0.014), g, false, false);
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (c) {
        var b = W.cyl(0.011, 0.011, 0.034, M.steelDark,
          c[0] * (DEV_W / 2 - 0.005), DEV_H / 2 + c[1] * (DEV_H / 2 - 0.005),
          -(DEV_D / 2 + 0.014), g, 8, false);
        b.rotation.x = Math.PI / 2;
      });
    } else {
      /* 混凝土基座 + 镀锌法兰板 + 四角地脚螺栓 */
      W.box(0.46, PLINTH_H, 0.34, M.concrete, 0, -FLOOR_LIFT + PLINTH_H / 2, 0, g, false, true);
      W.box(0.4, FLANGE_H, 0.34, galvMat(), 0, -FLANGE_H / 2, 0, g, false, false);
      [[-0.16, -0.13], [0.16, -0.13], [0.16, 0.13], [-0.16, 0.13]].forEach(function (p) {
        W.cyl(0.012, 0.012, 0.028, M.steelDark, p[0], 0.004, p[1], g, 8, false);
      });
    }
    /* 设备底部进线格兰头 */
    W.cyl(0.018, 0.018, 0.05, M.dark, DEV_W / 2 - 0.05, 0, 0, g, 10, false);
  }

  /* ---------------- 线缆接驳：电源（红）+ 信号（青） ---------------- */
  function hashStr(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) & 0x7fffffff;
    return h;
  }

  /* 世界坐标路径 → 设备组局部坐标（平移后绕 Y 反旋 -ry），随组一起增删 */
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
    /* 格兰头（设备底部进线口）的世界坐标 */
    var gx = rec.x + (DEV_W / 2 - 0.05) * Math.cos(ry);
    var gz = rec.z - (DEV_W / 2 - 0.05) * Math.sin(ry);
    var power, off;
    if (!rec.wall) {
      /* 格兰头 → 垂直落地 → 沿地面向设备背面爬 0.6~1.0m（长度按 id 稳定取） */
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
      /* 格兰头 → 贴墙（法线偏移 0.02）垂落到线槽高度 → 沿墙水平 0.5m */
      var trayY = Math.max(TRAY_Y, fy + 0.12);
      if (trayY > rec.y - 0.10) trayY = fy + 0.02;   // 装得太低：直接贴地坪走线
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

  /* ---------------- 安装动效（一次性 animator，完成自动移除） ---------------- */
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
    /* 脚下校准光环：0.4 → 1.6m 扩散并淡出 */
    var ringGeo = new T.RingGeometry(0.42, 0.5, 48);
    var ringMat = new T.MeshBasicMaterial({
      color: 0x35c5f1, transparent: true, opacity: 0.85,
      side: T.DoubleSide, depthWrite: false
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

  /* ---------------- 安装 / 拆除 ---------------- */
  function makeDevice(rec) {
    var g = W.DEV.create(rec.name, { w: DEV_W, h: DEV_H, d: DEV_D });
    g.position.set(rec.x, rec.y, rec.z);
    g.rotation.y = rec.ry || 0;
    g.userData.installId = rec.id;
    mountHardware(g, rec);
    buildCables(g, rec);
    scene.add(g);
    INSTALL.roots.push(g);
    return g;
  }

  function addRecord(rec) {
    INSTALL.devices.push(rec);
    var g = makeDevice(rec);
    save();
    syncCount();
    if (W.DASH) W.DASH.refresh();
    return g;
  }

  function placeAt(hit) {
    if (!INSTALL.current) return;
    var pl = placementFor(hit);
    if (!pl) return;
    if (pl.conflict) { toast('安装位置与现有设备冲突'); return; }
    var rec = {
      id: 'd' + Date.now().toString(36) + Math.floor(Math.random() * 999).toString(36),
      name: INSTALL.current,
      module: moduleOf(INSTALL.current),
      x: pl.x, y: pl.y, z: pl.z, ry: pl.ry, wall: pl.wall,
      value: '', unit: '', online: true, alarm: false
    };
    var tm = telemetry(INSTALL.current);
    rec.value = tm.v; rec.unit = tm.unit;
    rec.alarm = W.rnd() > 0.94;

    var g = addRecord(rec);
    playInstallFx(g, rec);
    toast('基座固定 → 管线接驳 → 校准完成：' + rec.name +
      ' @X' + rec.x.toFixed(1) + ' Z' + rec.z.toFixed(1));
  }

  function removeById(id) {
    var i = INSTALL.devices.findIndex(function (d) { return d.id === id; });
    if (i < 0) return;
    var rec = INSTALL.devices.splice(i, 1)[0];
    INSTALL.roots = INSTALL.roots.filter(function (root) {
      if (root.userData.installId === id) { scene.remove(root); return false; }
      return true;
    });
    save(); syncCount();
    if (W.DASH) W.DASH.refresh();
    toast('已拆除 ' + rec.name);
  }

  function removeUnderPointer(ndc) {
    var rc = new T.Raycaster();
    rc.setFromCamera(ndc, camera);
    var hits = rc.intersectObjects(INSTALL.roots, true);
    if (!hits.length) return;
    var obj = hits[0].object;
    while (obj && !obj.userData.installId) obj = obj.parent;
    if (obj) removeById(obj.userData.installId);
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
    ghostMat = new T.MeshBasicMaterial({
      color: COL_OK, transparent: true, opacity: 0.22, depthWrite: false
    });
    ghostEdgeMat = new T.LineBasicMaterial({ color: COL_OK_EDGE, transparent: true, opacity: 0.9 });
    ghostPlateMat = new T.LineBasicMaterial({ color: COL_OK_EDGE, transparent: true, opacity: 0.95 });
    var edge = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(DEV_W, DEV_H, DEV_D)), ghostEdgeMat);
    edge.position.y = DEV_H / 2;
    var b = new T.Mesh(new T.BoxGeometry(DEV_W, DEV_H, DEV_D), ghostMat);
    b.position.y = DEV_H / 2;
    /* 安装底板轮廓：地面 = 法兰板大小贴地线框；墙面 = 背板线框贴墙 */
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

  /* ---------------- 指针 ---------------- */
  function isFp() { return document.body.classList.contains('fp-mode'); }
  function pointerNdc() {
    if (isFp()) return new T.Vector2(0, 0);       // 第一人称用准星
    return INSTALL.ndc.clone();
  }

  function bindPointer() {
    canvas.addEventListener('pointermove', function (e) {
      INSTALL.ndc.set((e.clientX / window.innerWidth) * 2 - 1,
        -(e.clientY / window.innerHeight) * 2 + 1);
    });
    canvas.addEventListener('click', function (e) {
      if (!INSTALL.active || !INSTALL.current) return;
      if (INSTALL.moved) return;
      var rc = new T.Raycaster();
      rc.setFromCamera(pointerNdc(), camera);
      var hit = pickSurface(rc.ray);
      if (hit) placeAt(hit);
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
      if (!INSTALL.active) return;
      if (e.key === 'r' || e.key === 'R') { INSTALL.rot += Math.PI / 4; }
      if (e.key === 'Escape') { setActive(false); toast('已退出安装模式'); }
      if (e.key === 'Delete' || e.key === 'Backspace') { /* 预留 */ }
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
    /* 暂无贴图：画一个设备轮廓占位，避免只显示首字母 */
    return '<span class="lib-ico lib-ico-none">' +
      '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
      '<rect x="4.5" y="6" width="15" height="12" rx="2.5" stroke="currentColor" stroke-width="1.4"/>' +
      '<path d="M9 11.5h6M9 14.5h4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>' +
      '<path d="M12 6V3.4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>' +
      '</svg></span>';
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
      dom.hint.innerHTML = '选择设备 → 在场景中点击安装 · <kbd>R</kbd> 旋转 · 右键拆除';
    }
    renderPalette();
  }

  function syncCount() {
    if (dom.total) dom.total.textContent = INSTALL.devices.length + ' 台';
    if (dom.clear) dom.clear.disabled = !INSTALL.devices.length;
  }

  /* ---------------- 示例部署（一键铺几台，便于演示） ---------------- */
  function seed() {
    var demo = [
      ['温湿度传感器', -20, 2.6, -47.4, 0],
      ['CO2浓度传感器(433MHz)', -8, 2.9, -47.4, 0],
      ['烟雾传感器', 12, 4.4, -47.4, 0],
      ['温湿度传感器(WiFi)', 99.5, 2.4, 1.6, -Math.PI / 2],
      ['网关(433MHz)', 99.5, 2.2, 9.5, -Math.PI / 2],
      ['RFID 125K读写器', 66.0, 1.7, 47.4, Math.PI],
      ['二维码', -9, 1.3, -3.4, 0],
      ['火焰传感器', -30, 2.6, -3.4, 0]
    ];
    demo.forEach(function (d) {
      var tm = telemetry(d[0]);
      addRecord({
        id: 'd' + Date.now().toString(36) + Math.floor(Math.random() * 9999).toString(36),
        name: d[0], module: moduleOf(d[0]),
        x: d[1], y: d[2], z: d[3], ry: d[4], wall: true,
        value: tm.v, unit: tm.unit, online: true, alarm: false
      });
    });
    toast('已生成 8 台示例设备，可右键拆除或清空');
  }

  /* ---------------- 持久化 ---------------- */
  function save() {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(INSTALL.devices.map(function (d) {
        return { id: d.id, name: d.name, module: d.module, x: d.x, y: d.y, z: d.z, ry: d.ry, wall: d.wall, value: d.value, unit: d.unit, alarm: d.alarm };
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
        var rec = { id: d.id || ('d' + Math.random().toString(36).slice(2)), name: d.name, module: d.module || moduleOf(d.name), x: d.x, y: d.y, z: d.z, ry: d.ry || 0, wall: !!d.wall, value: d.value || '', unit: d.unit || '', online: true, alarm: !!d.alarm };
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

  /* ---------------- 部署方案导出 / 导入 ---------------- */
  function clearAll() {
    INSTALL.roots.forEach(function (r) { scene.remove(r); });
    INSTALL.roots = [];
    INSTALL.devices = [];
  }

  function exportJSON() {
    return JSON.stringify({
      schema: 'warehouse-twin/deployment',
      version: 1,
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

    clearAll();
    valid.forEach(function (d) {
      var rec = {
        id: d.id || ('d' + Math.random().toString(36).slice(2)),
        name: d.name,
        module: d.module || moduleOf(d.name),
        x: Number(d.x), y: Number(d.y), z: Number(d.z),
        ry: Number(d.ry) || 0, wall: !!d.wall,
        value: d.value || '', unit: d.unit || '',
        online: d.online !== false, alarm: !!d.alarm
      };
      INSTALL.devices.push(rec);
      makeDevice(rec);
    });
    save();
    syncCount();
    if (W.DASH) W.DASH.refresh();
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

  /* ---------------- 初始化 ---------------- */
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
        INSTALL.roots.forEach(function (r) { scene.remove(r); });
        INSTALL.roots = [];
        INSTALL.devices = [];
        save(); syncCount();
        if (W.DASH) W.DASH.refresh();
        toast('已清空全部自定义设备');
      });
    }
    var seedBtn = document.getElementById('libSeed');
    if (seedBtn) seedBtn.addEventListener('click', seed);
    var cancel = document.getElementById('libCancel');
    if (cancel) cancel.addEventListener('click', function () { setActive(false); });
    var expBtn = document.getElementById('libExport');
    if (expBtn) expBtn.addEventListener('click', exportDeployment);
    var impBtn = document.getElementById('libImport');
    if (impBtn) impBtn.addEventListener('click', pickImport);

    W.anim(function () { updateGhost(); });
    if (W.DASH) W.DASH.refresh();
    if (window.location.search.indexOf('seed=1') >= 0 && !INSTALL.devices.length) seed();
  }

  INSTALL.init = init;
  INSTALL.setActive = setActive;
  INSTALL.pick = pickDevice;
  INSTALL.exportJSON = exportJSON;
  INSTALL.importJSON = importJSON;
  INSTALL.clearAll = clearAll;
  W.INSTALL = INSTALL;
})(WH);
