/* ============================================================
 * common.js — V6.0 工业级 PBR 共享材质库、几何工具、AO 阴影与动态屏幕
 * ============================================================ */
import * as THREE from 'three';
import { WH } from './namespace.js';

(function (W) {
  'use strict';
  var T = THREE;
  var tex = W.tex;

  /* ---------------- 材质库 ---------------- */
  function std(map, color, rough, metal, extra) {
    var p = {
      color: color === undefined ? 0xffffff : color,
      roughness: rough === undefined ? 0.76 : rough,
      metalness: metal === undefined ? 0.08 : metal
    };
    if (map) p.map = map;
    if (extra) for (var k in extra) p[k] = extra[k];
    return new T.MeshStandardMaterial(p);
  }
  function emit(color, strength) {
    return new T.MeshStandardMaterial({
      color: color,
      emissive: color,
      emissiveIntensity: strength === undefined ? 1.2 : strength,
      roughness: 0.38,
      metalness: 0.05
    });
  }

  var tConcrete = tex.get('concrete');
  var tConcreteN = tex.get('concreteNormal');
  var tConcreteR = tex.get('concreteRough');
  var tCorr = tex.get('corrugated');
  var tCorrN = tex.get('corrugatedNormal');
  var tCorrR = tex.get('corrugatedRough');
  var tRoof = tex.get('roof');
  var tRoofN = tex.get('roofNormal');
  var tCarton = tex.get('carton');
  var tCartonN = tex.get('cartonNormal');
  var tWood = tex.get('wood');
  var tWoodN = tex.get('woodNormal');
  var tContainer = tex.get('container');
  var tContainerN = tex.get('containerNormal');
  var tColdPanel = tex.get('coldPanel');
  var tColdPanelN = tex.get('coldPanelNormal');
  var tRaised = tex.get('raisedFloor');
  var tRaisedN = tex.get('raisedFloorNormal');

  W.mat = {
    ground:      std(tex.get('grass'), 0x9a9c88, 0.96, 0.0, { envMapIntensity: 0.45 }),
    yard:        std(tex.get('yardMap'), 0xffffff, 0.90, 0.04, { envMapIntensity: 0.55 }),
    floor:       std(tConcrete, 0xffffff, 0.78, 0.04, {
      normalMap: tConcreteN, normalScale: new T.Vector2(0.45, 0.45),
      roughnessMap: tConcreteR, envMapIntensity: 0.85
    }),
    floorMark:   std(tex.get('floorMarkings'), 0xffffff, 0.86, 0.0, {
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2
    }),
    wallOuter:   std(tCorr, 0xc3ccd2, 0.62, 0.35, {
      normalMap: tCorrN, normalScale: new T.Vector2(0.55, 0.55),
      roughnessMap: tCorrR, envMapIntensity: 0.9
    }),
    wallInner:   std(tCorr, 0xd8e0e5, 0.68, 0.24, {
      normalMap: tCorrN, normalScale: new T.Vector2(0.45, 0.45),
      roughnessMap: tCorrR, envMapIntensity: 0.85
    }),
    wallCold:    std(tColdPanel, 0xd2dce3, 0.55, 0.14, {
      normalMap: tColdPanelN, normalScale: new T.Vector2(0.4, 0.4),
      envMapIntensity: 0.8
    }),
    raisedFloor: std(tRaised, 0xffffff, 0.64, 0.20, {
      normalMap: tRaisedN, normalScale: new T.Vector2(0.45, 0.45),
      envMapIntensity: 1.0
    }),
    roof:        std(tRoof, 0x8e9aa2, 0.52, 0.48, {
      normalMap: tRoofN, normalScale: new T.Vector2(0.45, 0.45),
      side: T.DoubleSide, envMapIntensity: 0.95
    }),
    skylight:    new T.MeshPhysicalMaterial({
      color: 0xaed2e4, roughness: 0.14, metalness: 0.05, reflectivity: 0.8,
      transparent: true, opacity: 0.42, side: T.DoubleSide, envMapIntensity: 1.2
    }),
    steel:       std(null, 0x6c7983, 0.34, 0.82, { envMapIntensity: 1.15 }),
    steelDark:   std(null, 0x343f48, 0.42, 0.78, { envMapIntensity: 1.05 }),
    beam:        std(null, 0x475866, 0.44, 0.72, { envMapIntensity: 1.0 }),
    column:      std(null, 0x6f7c86, 0.42, 0.68, { envMapIntensity: 1.0 }),
    orange:      std(null, 0xc4571c, 0.48, 0.32, { envMapIntensity: 0.85 }),
    rackBlue:    std(null, 0x1f4470, 0.44, 0.42, { envMapIntensity: 0.9 }),
    carton:      std(tCarton, 0xffffff, 0.88, 0.0, {
      normalMap: tCartonN, normalScale: new T.Vector2(0.35, 0.35)
    }),
    cartonAlt:   std(tCarton, 0xd0dadf, 0.88, 0.0, {
      normalMap: tCartonN, normalScale: new T.Vector2(0.35, 0.35)
    }),
    wood:        std(tWood, 0xffffff, 0.86, 0.0, {
      normalMap: tWoodN, normalScale: new T.Vector2(0.45, 0.45)
    }),
    wrap:        std(null, 0xb7c5ce, 0.36, 0.08, { envMapIntensity: 1.1 }),
    container:   std(tContainer, 0xffffff, 0.56, 0.42, {
      normalMap: tContainerN, normalScale: new T.Vector2(0.55, 0.55), envMapIntensity: 0.95
    }),
    container2:  std(tContainer, 0xcfa596, 0.56, 0.42, {
      normalMap: tContainerN, normalScale: new T.Vector2(0.55, 0.55), envMapIntensity: 0.95
    }),
    container3:  std(tContainer, 0xa8c2b2, 0.56, 0.42, {
      normalMap: tContainerN, normalScale: new T.Vector2(0.55, 0.55), envMapIntensity: 0.95
    }),
    white:       std(null, 0xdbe2e6, 0.62, 0.08),
    offWhite:    std(null, 0xc3cbd0, 0.72, 0.06),
    glass:       new T.MeshPhysicalMaterial({
      color: 0x9ec5d8, roughness: 0.08, metalness: 0.08, reflectivity: 0.9,
      transparent: true, opacity: 0.30, side: T.DoubleSide, depthWrite: false, envMapIntensity: 1.45
    }),
    glassDark:   new T.MeshPhysicalMaterial({
      color: 0x162938, roughness: 0.08, metalness: 0.22,
      clearcoat: 1.0, clearcoatRoughness: 0.06, envMapIntensity: 1.6
    }),
    rubber:      std(null, 0x1d2125, 0.92, 0.02),
    dark:        std(null, 0x262d33, 0.62, 0.35),
    yellow:      std(null, 0xd49b1a, 0.56, 0.14),
    yellowDark:  std(null, 0x2a2c28, 0.88, 0.06),
    red:         std(null, 0x9e2d26, 0.54, 0.20),
    pipeRed:     std(null, 0x822822, 0.58, 0.22),
    green:       std(null, 0x2c754d, 0.62, 0.14),
    blue:        std(null, 0x275a82, 0.50, 0.28, { envMapIntensity: 0.95 }),
    concrete:    std(null, 0x949a9e, 0.92, 0.02),
    curb:        std(null, 0xa8aeb2, 0.90, 0.02),
    skin:        std(null, 0xd2a282, 0.82, 0.0),
    vest:        std(null, 0xdca822, 0.78, 0.04),
    helmet:      std(null, 0xeae6dc, 0.42, 0.08),
    cyan:        emit(0xf1ac35, 1.35),
    cyanDim:     emit(0x1d7fa8, 0.7),
    amber:       emit(0xf5a028, 1.4),
    greenLed:    emit(0x3cd196, 1.45),
    redLed:      emit(0xf24b3e, 1.5),
    lamp:        emit(0xfff0d2, 0.85),
    headlight:   emit(0xfff5db, 1.6),
    taillight:   emit(0xd83828, 1.4)
  };

  /* ---------------- 接触阴影 & 地面 AO 阴影带 ---------------- */
  (function () {
    var c = document.createElement('canvas');
    c.width = c.height = 128;
    var g = c.getContext('2d');
    var rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    rg.addColorStop(0, 'rgba(0,0,0,0.64)');
    rg.addColorStop(0.55, 'rgba(0,0,0,0.32)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, 128, 128);
    W.mat.contactShadow = new T.MeshBasicMaterial({
      map: new T.CanvasTexture(c), transparent: true, opacity: 0.56,
      depthWrite: false, side: T.DoubleSide, color: 0x101820
    });

    var ac = document.createElement('canvas');
    ac.width = 64; ac.height = 64;
    var ag = ac.getContext('2d');
    var lg = ag.createLinearGradient(0, 0, 0, 64);
    lg.addColorStop(0, 'rgba(0,0,0,0)');
    lg.addColorStop(0.5, 'rgba(0,0,0,0.42)');
    lg.addColorStop(1, 'rgba(0,0,0,0)');
    ag.fillStyle = lg;
    ag.fillRect(0, 0, 64, 64);
    W.mat.aoStrip = new T.MeshBasicMaterial({
      map: new T.CanvasTexture(ac), transparent: true, opacity: 0.45,
      depthWrite: false, side: T.DoubleSide
    });
  })();

  W.contactShadow = function (w, d, x, z, parent) {
    var m = W.plane(w, d, W.mat.contactShadow, x, 0.035, z, parent);
    m.castShadow = false;
    m.receiveShadow = false;
    return m;
  };

  W.aoStrip = function (w, d, x, y, z, parent, rotY) {
    var m = W.plane(w, d, W.mat.aoStrip, x, y, z, parent);
    if (rotY) m.rotation.z = rotY;
    m.castShadow = false;
    m.receiveShadow = false;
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
    var m = new T.Mesh(W.geo.cyl(r1, r2, h, seg || 12), mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = cast !== false;
    m.receiveShadow = true;
    if (parent) parent.add(m);
    return m;
  };
  W.sphere = function (r, mat, x, y, z, parent, seg) {
    var m = new T.Mesh(W.geo.sphere(r, seg || 12), mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true;
    m.receiveShadow = true;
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
    var g = new T.Group();
    g.name = name || '';
    if (parent) parent.add(g);
    return g;
  };
  W.sign = function (title, sub, w, h, x, y, z, parent, rotY, opt) {
    var mat = new T.MeshStandardMaterial({ map: tex.sign(title, sub, opt), roughness: 0.55, metalness: 0.16, side: T.DoubleSide });
    var m = new T.Mesh(W.geo.plane(w, h), mat);
    m.position.set(x, y, z);
    m.rotation.y = rotY || 0;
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
    m.position.set(x, y, z);
    m.rotation.y = rotY || 0;
    if (parent) parent.add(m);
    return m;
  };
  W.dynamicScreen = function (kind, w, h, x, y, z, parent, rotY, cw, ch) {
    var dyn = tex.dynamicScreen(kind, cw, ch);
    var mat = new T.MeshStandardMaterial({
      map: dyn.texture, emissiveMap: dyn.texture,
      emissive: 0xffffff, emissiveIntensity: 0.72, roughness: 0.32, metalness: 0.1, side: T.DoubleSide
    });
    var m = new T.Mesh(W.geo.plane(w, h), mat);
    m.position.set(x, y, z);
    m.rotation.y = rotY || 0;
    if (parent) parent.add(m);
    return { mesh: m, update: dyn.update };
  };
  W.line = function (points, color, opacity, parent) {
    var g = new T.BufferGeometry().setFromPoints(points);
    var m = new T.LineBasicMaterial({ color: color, transparent: true, opacity: opacity === undefined ? 0.5 : opacity });
    var l = new T.Line(g, m);
    if (parent) parent.add(l);
    return l;
  };

  /* ---------------- 柔性线缆：多条管道合并为一个网格 ---------------- */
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

  /* ---------------- 径向光晕贴图 ---------------- */
  W.glowTexture = (function () {
    var c = document.createElement('canvas');
    c.width = c.height = 128;
    var g = c.getContext('2d');
    var rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    rg.addColorStop(0, 'rgba(255,255,255,0.95)');
    rg.addColorStop(0.32, 'rgba(255,255,255,0.45)');
    rg.addColorStop(0.66, 'rgba(255,255,255,0.12)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, 128, 128);
    var t = new T.CanvasTexture(c);
    t.minFilter = T.LinearFilter;
    return t;
  })();

  /* ---------------- 全局状态与注册表 ---------------- */
  W.state = {
    layers: { roof: false, shell: true, sensors: true, flow: true, traffic: true, labels: true, heatmap: false },
    animators: [],
    hotspots: [],
    roofGroup: null,
    shellMats: [],
    sensorGroup: null,
    flowGroup: null,
    trafficGroup: null,
    heatmapGroup: null,
    nightLights: [],
    coldScreens: [],
    opsScreen: null,
    envSignA: null,
    fireSprinklers: null,
    fireAlarmActive: false,
    intrusionAlarmActive: false,
    coldDoorTarget: null,
    lineState: {
      P1: { running: true, alarm: false, lamps: [] },
      P2: { running: true, alarm: false, lamps: [] }
    },
    paused: false,
    time: 0
  };
  W.anim = function (fn) { W.state.animators.push(fn); };
  W.hotspot = function (id, pos, title, tag, body, stats) {
    W.state.hotspots.push({ id: id, pos: pos, title: title, tag: tag, body: body, stats: stats || [] });
  };
  W.rnd = tex.rnd;
  W.rr = function (a, b) { return a + tex.rnd() * (b - a); };
  W.pick = function (arr) { return arr[Math.floor(tex.rnd() * arr.length) % arr.length]; };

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
