/* ============================================================
 * ES Module 化改造：保留原 IIFE 结构，THREE / WH 命名空间改为显式 import。
 * 依赖顺序由 src/engine/start.js 统一保证。
 * ============================================================ */
import * as THREE from 'three';
import { WH } from './namespace.js';
/* ============================================================
 * common.js — 共享材质库、几何工具、场景状态与注册表
 * 所有模块挂到同一个 WH 命名空间，避免 ES module 在 file:// 下的 CORS 限制。
 * ============================================================ */
(function (W) {
  'use strict';
  var T = THREE;
  var tex = W.tex;

  /* ---------------- 材质库 ---------------- */
  function std(map, color, rough, metal, extra) {
    var p = {
      color: color === undefined ? 0xffffff : color,
      roughness: rough === undefined ? 0.8 : rough,
      metalness: metal === undefined ? 0.05 : metal
    };
    if (map) p.map = map;
    if (extra) for (var k in extra) p[k] = extra[k];
    return new T.MeshStandardMaterial(p);
  }
  function emit(color, strength) {
    return new T.MeshStandardMaterial({
      color: color, emissive: color,
      emissiveIntensity: strength === undefined ? 1.2 : strength,
      roughness: 0.4, metalness: 0
    });
  }

  var tConcrete = tex.get('concrete');
  var tBump = tex.get('bump');
  var tCorr = tex.get('corrugated');
  var tRoof = tex.get('roof');
  var tCarton = tex.get('carton');
  var tWood = tex.get('wood');
  var tContainer = tex.get('container');

  W.mat = {
    ground:      std(tex.get('grass'), 0xffffff, 1, 0),
    yard:        std(tex.get('yardMap'), 0xffffff, 0.98, 0),
    floor:       std(tConcrete, 0xffffff, 0.93, 0.02,
                     { bumpMap: tBump, bumpScale: 0.032 }),
    floorMark:   std(tex.get('floorMarkings'), 0xffffff, 0.9, 0,
                     { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    wallOuter:   std(tCorr, 0xc2d0da, 0.72, 0.28),
    wallInner:   std(tCorr, 0xdfe7eb, 0.78, 0.18),
    wallCold:    std(null, 0xd7e7ef, 0.62, 0.08),
    roof:        std(tRoof, 0xa9bac6, 0.6, 0.42, { side: T.DoubleSide }),
    skylight:    std(null, 0xbfe3f2, 0.16, 0.05,
                     { transparent: true, opacity: 0.42, side: T.DoubleSide }),
    steel:       std(null, 0x74838e, 0.45, 0.72),
    steelDark:   std(null, 0x3c4c58, 0.5, 0.7),
    beam:        std(null, 0x546b7c, 0.55, 0.62),
    column:      std(null, 0x8b9aa5, 0.5, 0.6),
    orange:      std(null, 0xe0701c, 0.55, 0.28),
    rackBlue:    std(null, 0x2b5f9e, 0.55, 0.35),
    carton:      std(tCarton, 0xffffff, 0.92, 0),
    cartonAlt:   std(tCarton, 0xc9d8df, 0.92, 0),
    wood:        std(tWood, 0xffffff, 0.88, 0),
    // 缠绕膜改为不透明：几百个实例的透明层是最大的 overdraw 来源
    wrap:        std(null, 0xbac9d2, 0.58, 0.04),
    container:   std(tContainer, 0xffffff, 0.68, 0.3),
    container2:  std(tContainer, 0xddb0a0, 0.68, 0.3),
    container3:  std(tContainer, 0xb7d3c0, 0.68, 0.3),
    white:       std(null, 0xe6ecef, 0.72, 0.05),
    offWhite:    std(null, 0xcfd7da, 0.8, 0.05),
    glass:       std(null, 0x8ec9e6, 0.12, 0.12,
                     { transparent: true, opacity: 0.26, side: T.DoubleSide, depthWrite: false }),
    // 高窗/车窗用实色深蓝：避免整圈窗带参与透明排序
    glassDark:   std(null, 0x1b3a52, 0.24, 0.28),
    rubber:      std(null, 0x20252a, 0.95, 0.02),
    dark:        std(null, 0x2a3238, 0.7, 0.3),
    yellow:      std(null, 0xf0bb27, 0.7, 0.1),
    yellowDark:  std(null, 0x31322c, 0.9, 0.05),
    red:         std(null, 0xc23b2f, 0.62, 0.15),
    pipeRed:     std(null, 0x8f322a, 0.74, 0.14),
    green:       std(null, 0x2f9e6a, 0.65, 0.12),
    blue:        std(null, 0x2b6fae, 0.6, 0.2),
    concrete:    std(null, 0xb4b9bb, 0.95, 0.02),
    curb:        std(null, 0xc3c7c8, 0.95, 0.02),
    skin:        std(null, 0xd9a986, 0.9, 0),
    vest:        std(null, 0xf2c132, 0.85, 0),
    helmet:      std(null, 0xf5f2e9, 0.6, 0.05),
    cyan:        emit(0x35c5f1, 1.5),
    cyanDim:     emit(0x1d7fa8, 0.7),
    amber:       emit(0xffab2e, 1.5),
    greenLed:    emit(0x45d6a0, 1.6),
    redLed:      emit(0xff5345, 1.6),
    lamp:        emit(0xfff2d6, 1.8),
    headlight:   emit(0xfff6dd, 2.2),
    taillight:   emit(0xe2402f, 1.6)
  };

  /* 接触阴影：动态车辆/人员不进 shadow map，改用柔和贴片代替。
     这样整张阴影图完全静态，可冻结，每帧省掉一整趟阴影渲染。 */
  (function () {
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g = c.getContext('2d');
    var rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    rg.addColorStop(0, 'rgba(0,0,0,0.62)');
    rg.addColorStop(0.55, 'rgba(0,0,0,0.30)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
    W.mat.contactShadow = new T.MeshBasicMaterial({
      map: new T.CanvasTexture(c), transparent: true, opacity: 0.55,
      depthWrite: false, side: T.DoubleSide, color: 0x1a2a38
    });
  })();
  W.contactShadow = function (w, d, x, z, parent) {
    var m = W.plane(w, d, W.mat.contactShadow, x, 0.035, z, parent);
    m.castShadow = false; m.receiveShadow = false;
    return m;
  };

  /* ---------------- 几何工具 ---------------- */
  var GEO = {};
  function cached(key, make) { if (!GEO[key]) GEO[key] = make(); return GEO[key]; }
  W.geo = {
    box: function (w, h, d) { return cached('b' + w + '_' + h + '_' + d, function () { return new T.BoxGeometry(w, h, d); }); },
    cyl: function (r1, r2, h, seg) { return cached('c' + r1 + '_' + r2 + '_' + h + '_' + seg, function () { return new T.CylinderGeometry(r1, r2, h, seg || 12); }); },
    sphere: function (r, seg) { return cached('s' + r + '_' + seg, function () { return new T.SphereGeometry(r, seg || 12, (seg || 12) * 0.6); }); },
    plane: function (w, h) { return cached('p' + w + '_' + h, function () { return new T.PlaneGeometry(w, h); }); }
  };

  W.box = function (w, h, d, mat, x, y, z, parent, cast, receive) {
    var m = new T.Mesh(W.geo.box(w, h, d), mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = cast !== false;
    m.receiveShadow = receive !== false;
    if (parent) parent.add(m);
    return m;
  };
  W.cyl = function (r1, r2, h, mat, x, y, z, parent, seg, cast) {
    var m = new T.Mesh(new T.CylinderGeometry(r1, r2, h, seg || 12), mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = cast !== false; m.receiveShadow = true;
    if (parent) parent.add(m);
    return m;
  };
  W.sphere = function (r, mat, x, y, z, parent, seg) {
    var m = new T.Mesh(W.geo.sphere(r, seg || 12), mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true; m.receiveShadow = true;
    if (parent) parent.add(m);
    return m;
  };
  W.plane = function (w, h, mat, x, y, z, parent, rotX) {
    var m = new T.Mesh(W.geo.plane(w, h), mat);
    m.rotation.x = rotX === undefined ? -Math.PI / 2 : rotX;
    m.position.set(x || 0, y || 0, z || 0);
    m.receiveShadow = true;
    if (parent) parent.add(m);
    return m;
  };
  W.group = function (name, parent) {
    var g = new T.Group(); g.name = name || '';
    if (parent) parent.add(g);
    return g;
  };
  // 标牌：一块双面可读的板
  W.sign = function (title, sub, w, h, x, y, z, parent, rotY, opt) {
    var mat = new T.MeshStandardMaterial({ map: tex.sign(title, sub, opt), roughness: 0.7, metalness: 0.1, side: T.DoubleSide });
    var m = new T.Mesh(W.geo.plane(w, h), mat);
    m.position.set(x, y, z); m.rotation.y = rotY || 0;
    if (parent) parent.add(m);
    return m;
  };
  W.screen = function (kind, w, h, x, y, z, parent, rotY) {
    var panelTex = tex.screen(kind);
    var mat = new T.MeshStandardMaterial({
      map: panelTex, emissiveMap: panelTex,
      emissive: 0x2a5f80, emissiveIntensity: 0.65, roughness: 0.35, side: T.DoubleSide
    });
    var m = new T.Mesh(W.geo.plane(w, h), mat);
    m.position.set(x, y, z); m.rotation.y = rotY || 0;
    if (parent) parent.add(m);
    return m;
  };
  W.line = function (points, color, opacity, parent) {
    var g = new T.BufferGeometry().setFromPoints(points);
    var m = new T.LineBasicMaterial({ color: color, transparent: true, opacity: opacity === undefined ? 0.5 : opacity });
    var l = new T.Line(g, m);
    if (parent) parent.add(l);
    return l;
  };

  /* ---------------- 柔性线缆：多条管道合并为一个网格 ----------------
   * paths: [{ pts: [[x,y,z], ...], color: 0x.., r: 0.012 }]
   * 全部线缆只产生 1 个 draw call；顶点色区分电源（红）/ 信号（青）。 */
  W.tubeMesh = function (paths, opt) {
    opt = opt || {};
    var radial = opt.radial || 4;
    var pos = [], nor = [], col = [], idx = [];
    var C = new T.Color();
    paths.forEach(function (p) {
      var ctrl = p.pts.map(function (q) { return new T.Vector3(q[0], q[1], q[2]); });
      if (ctrl.length < 2) return;
      var curve = new T.CatmullRomCurve3(ctrl, false, 'catmullrom', 0.2);
      var len = curve.getLength();
      var seg = Math.max(6, Math.min(opt.maxSeg || 18, Math.round(len / (opt.step || 0.1))));
      var pts = curve.getPoints(seg);
      var r = p.r || 0.012;
      C.setHex(p.color === undefined ? 0x333333 : p.color);
      var prevN = null, base = pos.length / 3;
      for (var i = 0; i < pts.length; i++) {
        var t = new T.Vector3();
        if (i === 0) t.subVectors(pts[1], pts[0]);
        else if (i === pts.length - 1) t.subVectors(pts[i], pts[i - 1]);
        else t.subVectors(pts[i + 1], pts[i - 1]);
        if (t.lengthSq() < 1e-9) t.set(0, 1, 0);
        t.normalize();
        var nn;
        if (!prevN) {
          var up = Math.abs(t.y) > 0.9 ? new T.Vector3(0, 0, 1) : new T.Vector3(0, 1, 0);
          nn = new T.Vector3().crossVectors(t, up).normalize();
        } else {
          nn = prevN.clone().addScaledVector(t, -prevN.dot(t));
          if (nn.lengthSq() < 1e-9) nn = new T.Vector3(1, 0, 0);
          nn.normalize();
        }
        prevN = nn;
        var bn = new T.Vector3().crossVectors(t, nn).normalize();
        for (var j = 0; j < radial; j++) {
          var a = j / radial * Math.PI * 2;
          var dx = Math.cos(a) * r, dy = Math.sin(a) * r;
          var nx = nn.x * dx + bn.x * dy, ny = nn.y * dx + bn.y * dy, nz = nn.z * dx + bn.z * dy;
          pos.push(pts[i].x + nx, pts[i].y + ny, pts[i].z + nz);
          nor.push(nx / r, ny / r, nz / r);
          col.push(C.r, C.g, C.b);
        }
        if (i > 0) {
          for (var k = 0; k < radial; k++) {
            var a0 = base + (i - 1) * radial + k;
            var a1 = base + (i - 1) * radial + ((k + 1) % radial);
            var b0 = base + i * radial + k;
            var b1 = base + i * radial + ((k + 1) % radial);
            idx.push(a0, b0, a1, a1, b0, b1);
          }
        }
      }
    });
    var geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    var mat = opt.material || new T.MeshStandardMaterial({
      vertexColors: true, roughness: 0.62, metalness: 0.12
    });
    var mesh = new T.Mesh(geo, mat);
    mesh.name = opt.name || '线缆';
    if (opt.parent) opt.parent.add(mesh);
    return mesh;
  };

  /* ---------------- 径向光晕贴图（设备强调用） ---------------- */
  W.glowTexture = (function () {
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g = c.getContext('2d');
    var rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    rg.addColorStop(0, 'rgba(255,255,255,0.95)');
    rg.addColorStop(0.32, 'rgba(255,255,255,0.45)');
    rg.addColorStop(0.66, 'rgba(255,255,255,0.12)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
    var t = new T.CanvasTexture(c);
    t.minFilter = T.LinearFilter;
    return t;
  })();

  /* ---------------- 全局状态与注册表 ---------------- */
  W.state = {
    layers: { roof: false, shell: true, sensors: true, flow: true, traffic: true, labels: true },
    animators: [],       // function(t, dt)
    hotspots: [],        // { id, pos:Vector3, title, tag, body, stats }
    roofGroup: null,
    shellMats: [],
    sensorGroup: null,
    flowGroup: null,
    trafficGroup: null,
    paused: false,
    time: 0
  };
  W.anim = function (fn) { W.state.animators.push(fn); };
  W.hotspot = function (id, pos, title, tag, body, stats) {
    W.state.hotspots.push({ id: id, pos: pos, title: title, tag: tag, body: body, stats: stats || [] });
  };
  W.rnd = tex.rnd;
  // 区间随机
  W.rr = function (a, b) { return a + tex.rnd() * (b - a); };
  W.pick = function (arr) { return arr[Math.floor(tex.rnd() * arr.length) % arr.length]; };

  /* 事件总线：3D 场景里的联动动作（刷卡、开门、告警）通知 HUD 更新 */
  W.bus = {
    map: {},
    on: function (evt, fn) { (this.map[evt] = this.map[evt] || []).push(fn); },
    emit: function (evt, payload) {
      (this.map[evt] || []).forEach(function (fn) {
        try { fn(payload); } catch (e) { console.error('bus:' + evt, e); }
      });
    }
  };
})(WH);
