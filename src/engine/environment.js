/* ============================================================
 * ES Module 化改造：保留原 IIFE 结构，THREE / WH 命名空间改为显式 import。
 * 依赖顺序由 src/engine/start.js 统一保证。
 * ============================================================ */
import * as THREE from 'three';
import { WH } from './namespace.js';
/* ============================================================
 * environment.js — 厂区外部与厂房外壳
 * 坐标系：X 东西 / Z 南北（+Z 为南侧装卸面）/ Y 高度，单位米。
 * 厂房 100 × 64，檐口 15m，屋脊 18.8m；南侧 4 个装卸口 + 1 个人行入口。
 * ============================================================ */
(function (W) {
  'use strict';
  var T = THREE, M = W.mat, S = W.state;

  // 层高提升：六大功能区抬高后更显厂房体量，内部设备墙也有足够净空
  W.CFG = { HW: 50, HD: 32, EAVE: 15, RIDGE: 18.8, DOORS: [-37.5, -12.5, 12.5, 37.5], DOOR_W: 8, DOOR_H: 5.8 };
  var WIN_LO = W.CFG.EAVE * 0.70, WIN_HI = W.CFG.EAVE * 0.86;
  var WIN_MID = (WIN_LO + WIN_HI) / 2;

  // 外壳材质单独 clone，便于"剖切 / 实体"一键切换
  var shellOuter = M.wallOuter.clone();
  var shellInner = M.wallInner.clone();
  S.shellMats = [shellOuter, shellInner];
  var D = W.DEV;

  /* 沿 X 方向的一段墙：自动在下/窗/上三段中切出高窗带 */
  function wallZ(parent, z, x0, x1, y0, y1) {
    if (x1 - x0 < 0.02 || y1 - y0 < 0.02) return;
    var bands = [[y0, Math.min(y1, WIN_LO), 'wall'], [Math.max(y0, WIN_LO), Math.min(y1, WIN_HI), 'win'], [Math.max(y0, WIN_HI), y1, 'wall']];
    bands.forEach(function (b) {
      if (b[1] - b[0] < 0.05) return;
      var isWin = b[2] === 'win';
      var mat = z > 0 ? (isWin ? M.glassDark : shellOuter) : (isWin ? M.glassDark : shellInner);
      var seg = W.box(x1 - x0, b[1] - b[0], 0.32, mat,
        (x0 + x1) / 2, (b[0] + b[1]) / 2, z, parent, true, true);
      if (isWin) {
        seg.castShadow = false;
        // 窗框竖梃
        for (var wx = x0 + 2.5; wx < x1; wx += 4) {
          W.box(0.14, WIN_HI - WIN_LO, 0.42, M.white, wx, WIN_MID, z, parent, false, false);
        }
        W.box(x1 - x0, 0.12, 0.42, M.white, (x0 + x1) / 2, WIN_LO, z, parent, false, false);
        W.box(x1 - x0, 0.12, 0.42, M.white, (x0 + x1) / 2, WIN_HI, z, parent, false, false);
      }
    });
  }
  /* 沿 Z 方向的墙 */
  function wallX(parent, x, z0, z1, y0, y1) {
    if (z1 - z0 < 0.02 || y1 - y0 < 0.02) return;
    var bands = [[y0, Math.min(y1, WIN_LO), 'wall'], [Math.max(y0, WIN_LO), Math.min(y1, WIN_HI), 'win'], [Math.max(y0, WIN_HI), y1, 'wall']];
    bands.forEach(function (b) {
      if (b[1] - b[0] < 0.05) return;
      var isWin = b[2] === 'win';
      var mat = isWin ? M.glassDark : (x > 0 ? shellOuter : shellInner);
      var seg = W.box(0.32, b[1] - b[0], z1 - z0, mat,
        x, (b[0] + b[1]) / 2, (z0 + z1) / 2, parent, true, true);
      if (isWin) {
        seg.castShadow = false;
        for (var wz = z0 + 2.5; wz < z1; wz += 4) {
          W.box(0.42, WIN_HI - WIN_LO, 0.14, M.white, x, WIN_MID, wz, parent, false, false);
        }
        W.box(0.42, 0.12, z1 - z0, M.white, x, WIN_LO, (z0 + z1) / 2, parent, false, false);
        W.box(0.42, 0.12, z1 - z0, M.white, x, WIN_HI, (z0 + z1) / 2, parent, false, false);
      }
    });
  }

  /* ---------------- 天空 / 太阳 ---------------- */
  function buildSky(scene) {
    var sky = new T.Mesh(
      new T.SphereGeometry(620, 32, 20),
      new T.ShaderMaterial({
        side: T.BackSide, depthWrite: false,
        uniforms: {
          topColor: { value: new T.Color(0x33719f) },
          midColor: { value: new T.Color(0x87b8d4) },
          bottomColor: { value: new T.Color(0xc2d4de) }
        },
        vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: [
          'uniform vec3 topColor; uniform vec3 midColor; uniform vec3 bottomColor; varying vec3 vP;',
          'void main(){ float h = normalize(vP).y;',
          ' vec3 c = mix(bottomColor, midColor, smoothstep(-0.12, 0.22, h));',
          ' c = mix(c, topColor, smoothstep(0.18, 0.92, h));',
          ' gl_FragColor = vec4(c, 1.0); }'
        ].join('\n')
      })
    );
    sky.frustumCulled = false;
    scene.add(sky);

    // 太阳光晕：用径向渐变 sprite，不做真实炫光，避免过曝
    var c = document.createElement('canvas'); c.width = c.height = 256;
    var g = c.getContext('2d');
    var rg = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    rg.addColorStop(0, 'rgba(255,248,222,0.95)');
    rg.addColorStop(.16, 'rgba(255,238,196,0.55)');
    rg.addColorStop(.48, 'rgba(255,226,176,0.14)');
    rg.addColorStop(1, 'rgba(255,226,176,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 256, 256);
    var spr = new T.Sprite(new T.SpriteMaterial({
      map: new T.CanvasTexture(c), transparent: true,
      blending: T.AdditiveBlending, depthWrite: false, fog: false
    }));
    spr.position.set(-190, 180, -300); spr.scale.set(190, 190, 1);
    scene.add(spr);
  }

  /* ---------------- 场地 ---------------- */
  function buildGround(scene) {
    var g = W.group('场地');
    // 无限延伸的草地底
    var base = W.plane(1200, 1200, M.ground, 0, -0.06, 0, g);
    base.receiveShadow = true; base.castShadow = false;
    // 硬化场地 + 全部道路标线（一张总平面贴图）
    var yard = W.plane(260, 200, M.yard, 0, 0, 0, g);
    yard.receiveShadow = true; yard.castShadow = false;
    // 场地边缘路缘石
    [[-119, 0, 1, 184], [119, 0, 1, 184], [0, -94, 238, 1], [0, 94, 238, 1]].forEach(function (b) {
      W.box(b[2], 0.28, b[3], M.curb, b[0], 0.12, b[1], g, false, true);
    });
    // 月台水泥作业平台：带混凝土纹理 + 泊位分隔线，避免近景出现大片纯白
    W.box(112, 0.16, 9, M.floor, 0, 0.06, 37.5, g, false, true);
    for (var mx = -52; mx <= 52; mx += 8) {
      W.box(0.1, 0.02, 8, M.yellow, mx, 0.15, 37.5, g, false, false);
    }
    // 黄黑警示带（贴地）
    for (var i = -56; i < 56; i += 3.2) {
      W.box(3.2, 0.03, 1.1, (Math.round((i + 56) / 3.2) % 2) ? M.yellow : M.yellowDark,
        i + 1.6, 0.16, 33.3, g, false, false);
    }
    scene.add(g);
  }

  /* ---------------- 厂房主体 ---------------- */
  function buildShell(scene) {
    var C = W.CFG, b = W.group('厂房外壳');
    var outer = W.group('墙体', b);
    // 混凝土矮墙基（整圈，门洞处断开）
    W.box(100.6, 0.6, 0.55, M.concrete, 0, 0.3, 32, outer, false, true);
    W.box(100.6, 0.6, 0.55, M.concrete, 0, 0.3, -32, outer, false, true);
    W.box(0.55, 0.6, 64.6, M.concrete, 50, 0.3, 0, outer, false, true);
    W.box(0.55, 0.6, 64.6, M.concrete, -50, 0.3, 0, outer, false, true);

    // 南墙：4 个卷帘门 + 1 个人行门
    var openings = C.DOORS.map(function (cx) {
      return { l: cx - C.DOOR_W / 2, r: cx + C.DOOR_W / 2, t: C.DOOR_H };
    });
    openings.push({ l: 44.2, r: 47.0, t: 2.9 });
    openings.sort(function (a, c) { return a.l - c.l; });
    var cursor = -C.HW;
    openings.forEach(function (o) {
      if (o.l > cursor) wallZ(outer, 32, cursor, o.l, 0.6, C.EAVE);
      wallZ(outer, 32, o.l, o.r, o.t, C.EAVE);
      cursor = o.r;
    });
    if (cursor < C.HW) wallZ(outer, 32, cursor, C.HW, 0.6, C.EAVE);
    // 北 / 西墙
    wallZ(outer, -32, -C.HW, C.HW, 0.6, C.EAVE);
    wallX(outer, -50, -32, 32, 0.6, C.EAVE);
    // 东墙：为扩建机房留出 5m 门洞（z 4..9）
    wallX(outer, 50, -32, 4, 0.6, C.EAVE);
    wallX(outer, 50, 9, 32, 0.6, C.EAVE);
    wallX(outer, 50, 4, 9, 4.8, C.EAVE);
    [4, 9].forEach(function (dz) {
      W.box(0.34, 4.8, 0.34, M.steelDark, 50, 2.4, dz, outer, false, false);
    });
    W.box(0.36, 0.34, 5.3, M.steelDark, 50, 4.8, 6.5, outer, false, false);

    // 卷帘门：门板（带横向纹路）+ 导轨 + 门楣箱 + 编号牌
    C.DOORS.forEach(function (cx, i) {
      var d = W.group('卷帘门D' + (i + 1), b);
      var leafGroup = W.group('门板', d);
      W.box(C.DOOR_W - 0.2, C.DOOR_H - 0.15, 0.14, M.steel, cx, (C.DOOR_H - 0.15) / 2 + 0.08, 32.04, leafGroup, false, true);
      // 横向卷帘片
      for (var y = 0.45; y < C.DOOR_H - 0.2; y += 0.42) {
        W.box(C.DOOR_W - 0.3, 0.05, 0.05, M.steelDark, cx, y, 32.14, leafGroup, false, false);
      }
      // 卷帘以门楣为轴向上收拢：1 = 全关，0 = 全开
      function setDoor(r) {
        leafGroup.scale.y = Math.max(0.035, r);
        leafGroup.position.y = C.DOOR_H * (1 - r);
      }
      setDoor([0.06, 0.55, 0.06, 1][i]);
      if (i === 1) {
        W.anim(function (t) { setDoor(0.12 + 0.82 * (0.5 - 0.5 * Math.cos(t * 0.16))); });
      }
      W.box(C.DOOR_W + 0.3, 0.7, 0.7, M.steelDark, cx, C.DOOR_H + 0.36, 32.2, d, true, false);
      W.box(0.22, C.DOOR_H, 0.3, M.steelDark, cx - C.DOOR_W / 2, C.DOOR_H / 2, 32.16, d, false, false);
      W.box(0.22, C.DOOR_H, 0.3, M.steelDark, cx + C.DOOR_W / 2, C.DOOR_H / 2, 32.16, d, false, false);
      W.sign('D' + (i + 1) + '  装卸口', 'DOCK  /  RFID 18000 GATE', 3.4, 1.05,
        cx, 7.0, 32.3, d, 0, { bg: '#123653' });
      // 月台登车桥 + 防撞胶块
      W.box(C.DOOR_W - 0.6, 0.12, 2.6, M.steel, cx, 0.62, 34.4, b, true, true)
        .rotation.x = -0.34;
      W.box(0.7, 0.7, 0.42, M.rubber, cx - 3.1, 0.75, 32.35, b, true, true);
      W.box(0.7, 0.7, 0.42, M.rubber, cx + 3.1, 0.75, 32.35, b, true, true);
      // 门口信号灯（三色告警灯）
      W.cyl(0.12, 0.12, 0.42, M.greenLed, cx + 3.7, 6.4, 32.35, b, 10, false);
      W.box(0.3, 0.12, 0.3, M.dark, cx + 3.7, 6.65, 32.35, b, false, false);
      // 门内 RFID 龙门架（物料追溯通道）
      var gate = W.group('RFID龙门' + (i + 1), b);
      W.box(0.28, 5.2, 0.28, M.steel, cx - 3.8, 2.6, 29.0, gate);
      W.box(0.28, 5.2, 0.28, M.steel, cx + 3.8, 2.6, 29.0, gate);
      W.box(7.9, 0.34, 0.34, M.steel, cx, 5.2, 29.0, gate);
      W.box(0.5, 0.2, 0.5, M.cyan, cx, 5.0, 29.0, gate, false, false);
    });

    /* 人行入口：RFID 读卡器 + 射频场波纹 + 自动平移门（由 D 区状态机联动） */
    var ped = W.group('人行入口', b);
    W.box(0.12, 2.9, 0.32, M.steelDark, 44.2, 1.45, 32.16, ped);
    W.box(0.12, 2.9, 0.32, M.steelDark, 47.0, 1.45, 32.16, ped);
    W.box(2.8, 0.14, 0.32, M.steelDark, 45.6, 2.9, 32.16, ped);
    // 两扇玻璃门，刷卡后向左右滑开
    var dl = W.box(1.3, 2.7, 0.1, M.glass, 44.95, 1.4, 32.1, ped, false, false);
    var dr = W.box(1.3, 2.7, 0.1, M.glass, 46.25, 1.4, 32.1, ped, false, false);
    W.box(0.05, 2.7, 0.14, M.steel, 44.95, 1.4, 32.1, ped, false, false);
    W.box(0.05, 2.7, 0.14, M.steel, 46.25, 1.4, 32.1, ped, false, false);
    S.autoDoors = { left: dl, right: dr, lx: 44.95, rx: 46.25 };
    // 门楣灯带：红 = 待刷卡，绿 = 已放行
    S.doorLight = W.box(2.6, 0.12, 0.12, M.redLed, 45.6, 3.02, 32.3, ped, false, false);
    W.box(4.4, 0.18, 2.6, M.steel, 45.6, 3.5, 33.4, ped, true, true);
    // 门外两根 RFID 读卡器立柱（绿色占位）+ 可见射频场
    S.rfidRings = [];
    [44.0, 47.2].forEach(function (rx, ri) {
      W.cyl(0.09, 0.12, 1.45, M.steelDark, rx, 0.72, 33.6, ped, 10);
      var dev = D.create(ri === 0 ? 'RFID 125K读写器' : 'RFID125K门禁');
      dev.position.set(rx - 0.17, 0.92, 33.6);
      dev.scale.setScalar(0.95);
      ped.add(dev);
      for (var k = 0; k < 3; k++) {
        var ring = new T.Mesh(
          new T.RingGeometry(0.3, 0.345, 40),
          new T.MeshBasicMaterial({
            color: 0x35c5f1, transparent: true, opacity: 0.5,
            side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending
          })
        );
        ring.position.set(rx, 1.3, 33.6);
        ring.userData.phase = k / 3;
        ped.add(ring);
        S.rfidRings.push(ring);
      }
      W.box(0.06, 0.06, 0.06, M.cyan, rx, 1.3, 33.6, ped, false, false);
    });
    /* 读卡器立柱走线：设备底部顺立柱落地（电源红 / 信号青） */
    (function readerCables() {
      var paths = [];
      [44.0, 47.2].forEach(function (rx) {
        paths.push({ color: 0xa03b2c, r: 0.012, pts: [
          [rx - 0.20, 0.94, 33.68], [rx - 0.22, 0.82, 33.64],
          [rx - 0.05, 0.66, 33.60], [rx - 0.05, 0.16, 33.60]] });
        paths.push({ color: 0x2f86ad, r: 0.010, pts: [
          [rx - 0.13, 0.94, 33.66], [rx - 0.10, 0.80, 33.62],
          [rx + 0.05, 0.62, 33.58], [rx + 0.05, 0.16, 33.58]] });
      });
      W.tubeMesh(paths, { parent: ped, name: '读卡器线缆', step: 0.14, maxSeg: 12 });
    })();
    // 刷卡区地贴
    W.box(1.6, 0.02, 1.4, M.yellow, 45.6, 0.17, 33.9, ped, false, false);
    var groundSign = W.sign('RFID 刷卡区', 'TAP CARD  ·  AUTO DOOR', 1.9, 0.6,
      45.6, 0.19, 33.9, ped, 0, { bg: '#0c2b21', bar: '#39d98a' });
    groundSign.rotation.x = -Math.PI / 2;
    W.sign('RFID 125K 门禁通道', '刷卡 → 鉴权 → 自动开门 → 闸机放行 → 考勤登记',
      5.4, 1.0, 45.6, 5.0, 32.3, ped, 0, { bg: '#0d2a44', bar: '#39d98a' });
    // 射频波纹持续扩散；刷卡瞬间由状态机置 S.rfidActive 增强
    W.anim(function (t) {
      (S.rfidRings || []).forEach(function (r) {
        var u = (t * 0.55 + r.userData.phase) % 1;
        var boost = S.rfidActive ? 1.6 : 1.0;
        r.scale.setScalar(0.6 + u * 2.6 * boost);
        r.material.opacity = (1 - u) * (S.rfidActive ? 0.85 : 0.42);
      });
    });

    /* ----- 钢结构：H 柱、桁架、檩条 ----- */
    var frame = W.group('钢结构', b);
    // 屋架与檩条归入屋顶图层：剖视时随屋顶一起隐藏，避免斜向结构遮挡库内视线
    var truss = W.group('屋架', b);
    for (var x = -50; x <= 50; x += 10) {
      [-32, 32].forEach(function (z) {
        W.box(0.5, C.EAVE, 0.22, M.column, x, C.EAVE / 2, z, frame);
        W.box(0.22, C.EAVE, 0.62, M.column, x - 0.2, C.EAVE / 2, z, frame);
        W.box(0.22, C.EAVE, 0.62, M.column, x + 0.2, C.EAVE / 2, z, frame);
        W.box(1.2, 0.3, 1.0, M.steelDark, x, 0.15, z, frame, false, true);
      });
    }
    var rise = C.RIDGE - C.EAVE, slope = Math.atan(rise / 32), span = Math.sqrt(32 * 32 + rise * rise);
    for (var tx = -50; tx <= 50; tx += 12.5) {
      [-1, 1].forEach(function (s) {
        var chord = W.box(0.24, 0.36, span, M.beam, tx, (C.EAVE + C.RIDGE) / 2, s * 16, truss);
        chord.rotation.x = -s * slope;
        // 下弦
        W.box(0.2, 0.2, 31.5, M.beam, tx, C.EAVE - 0.2, s * 16, truss, false, false);
        // 腹杆
        for (var k = 0; k < 7; k++) {
          var zz = s * (2 + k * 4.5);
          var hh = C.EAVE + rise * (1 - Math.abs(zz) / 32);
          W.box(0.13, hh - C.EAVE + 0.3, 0.13, M.beam, tx, (C.EAVE - 0.2 + hh) / 2, zz, truss, false, false);
        }
      });
      W.box(0.24, 0.3, 64, M.beam, tx, C.EAVE - 0.2, 0, truss, false, false);
    }
    // 檩条
    for (var p = -28; p <= 28; p += 4) {
      var yy = C.EAVE + rise * (1 - Math.abs(p) / 32);
      W.box(100, 0.16, 0.16, M.steel, 0, yy - 0.25, p, truss, false, false);
    }

    /* ----- 屋顶（可隐藏） ----- */
    var roof = W.group('屋顶'); S.roofGroup = roof; b.add(roof);
    roof.add(truss);
    [-1, 1].forEach(function (s) {
      var panel = W.box(101, 0.22, span + 0.4, M.roof, 0, (C.EAVE + C.RIDGE) / 2, s * 16, roof);
      panel.rotation.x = -s * slope;
      // 屋脊盖板
      W.box(101, 0.3, 1.1, M.steel, 0, C.RIDGE + 0.1, 0, roof);
      // 采光带（两条，半透明）
      [-19, -9].forEach(function (zz) {
        var yy = C.EAVE + rise * (1 - Math.abs(zz) / 32);
        var sky = W.box(94, 0.06, 2.2, M.skylight, 0, yy + 0.16, s * Math.abs(zz) * -s * -1, roof, false, false);
        sky.position.z = s * zz; sky.rotation.x = -s * slope;
      });
    });
    // 屋顶排风机 / 通风器
    for (var vx = -36; vx <= 36; vx += 18) {
      [-14, 14].forEach(function (vz) {
        var yy = C.EAVE + rise * (1 - Math.abs(vz) / 32) + 0.2;
        W.cyl(0.9, 0.9, 0.35, M.steel, vx, yy + 0.3, vz, roof, 16);
        W.cyl(1.05, 0.95, 0.42, M.steelDark, vx, yy + 0.6, vz, roof, 16);
        W.cyl(0.1, 0.1, 0.3, M.steel, vx, yy + 0.9, vz, roof, 8);
      });
    }
    // 屋顶太阳能板阵列（呼应能源管理子系统）
    for (var sx = -40; sx <= -4; sx += 6) {
      var panel = W.box(5.2, 0.08, 2.6, M.glassDark, sx, C.EAVE + rise * 0.55 + 0.4, -20, roof, false, false);
      panel.rotation.x = -slope;
      W.box(5.4, 0.06, 0.08, M.steel, sx, C.EAVE + rise * 0.55 + 0.44, -21.3, roof, false, false);
    }

    /* ----- 南立面雨棚 ----- */
    var canopy = W.group('装卸雨棚', b);
    var cp = W.box(102, 0.22, 7.2, M.steel, 0, 6.6, 35.6, canopy, true, true);
    cp.rotation.x = -0.06;
    for (var cx2 = -48; cx2 <= 48; cx2 += 12) {
      W.box(0.22, 6.4, 0.22, M.column, cx2, 3.2, 38.4, canopy);
      W.box(0.22, 0.22, 7, M.beam, cx2, 6.5, 35.4, canopy);
    }
    // 雨棚下灯具
    for (var lx = -44; lx <= 44; lx += 8) {
      W.box(1.4, 0.12, 0.4, M.lamp, lx, 6.42, 35.2, canopy, false, false);
    }
    // 立面招牌
    W.sign('智慧仓储中心', 'SMART WAREHOUSE  ·  IoT DIGITAL TWIN  ·  V3.0', 22, 3.0,
      0, C.EAVE * 0.82, 32.3, b, 0, { bg: '#0b2a45', bar: '#ff9a3c' });

    /* ----- 五网融合天线塔（NB-IoT / LoRa / 5G） ----- */
    var tower = W.group('通信塔', b); tower.position.set(-58, 0, -34);
    for (var ty = 1; ty < 21; ty += 4) {
      W.box(0.16, 4, 0.16, M.steel, 0, ty + 2, 0, tower, false, false);
      W.box(2.2, 0.1, 0.1, M.steel, 0, ty + 2, 0, tower, false, false);
      W.box(0.1, 0.1, 2.2, M.steel, 0, ty + 2, 0, tower, false, false);
    }
    W.box(0.6, 1.2, 0.6, M.white, 0, 20.6, 0, tower);
    W.cyl(0.05, 0.05, 4, M.steel, 0, 23.5, 0, tower, 8, false);
    W.sphere(0.22, M.redLed, 0, 25.6, 0, tower, 8);
    W.box(3.2, 1.6, 3.2, M.concrete, 0, 0.8, 0, tower, false, true);

    scene.add(b);
  }

  /* ---------------- 东侧扩建：机房（DATA CENTER） ---------------- */
  function buildAnnex(scene) {
    var g = W.group('机房扩建');
    var X0 = 50, X1 = 70, Z0 = -4, Z1 = 16, H = 8.4;
    var cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2;
    var WX = X1 - X0, WZ = Z1 - Z0;

    /* 基础与地坪：车间同标高，内部架空地板稍高一点 */
    W.box(WX + 0.8, 0.32, WZ + 0.8, M.concrete, cx, 0.16, cz, g, false, true);
    var tileCanvas = document.createElement('canvas');
    tileCanvas.width = tileCanvas.height = 128;
    var tx = tileCanvas.getContext('2d');
    tx.fillStyle = '#5d6d77'; tx.fillRect(0, 0, 128, 128);
    tx.strokeStyle = 'rgba(16,24,30,.55)'; tx.lineWidth = 3;
    tx.strokeRect(0, 0, 128, 128);
    tx.strokeStyle = 'rgba(190,214,226,.10)'; tx.lineWidth = 1;
    tx.beginPath(); tx.moveTo(64, 0); tx.lineTo(64, 128); tx.moveTo(0, 64); tx.lineTo(128, 64); tx.stroke();
    var tileTex = new T.CanvasTexture(tileCanvas);
    tileTex.wrapS = tileTex.wrapT = T.RepeatWrapping;
    tileTex.repeat.set(14, 14);
    var tileMat = new T.MeshStandardMaterial({ map: tileTex, roughness: 0.68, metalness: 0.18 });
    var floor = W.box(WX - 0.5, 0.34, WZ - 0.5, tileMat, cx, 0.2, cz, g, false, true);

    /* 墙体：北 / 南 / 东，东墙上部开高窗带 */
    W.box(WX + 0.5, H, 0.26, M.wallInner, cx, H / 2, Z0, g, true, true);
    W.box(WX + 0.5, H, 0.26, M.wallInner, cx, H / 2, Z1, g, true, true);
    W.box(0.26, 2.2, WZ, M.wallInner, X1, 1.1, cz, g, true, true);
    W.box(0.26, H - 6.6, WZ, M.wallInner, X1, 6.6 + (H - 6.6) / 2, cz, g, true, true);
    W.box(0.26, 4.4, WZ, M.glassDark, X1, 4.4, cz, g, false, true);
    for (var wz = Z0 + 2.4; wz < Z1; wz += 3.2) {
      W.box(0.36, 4.4, 0.16, M.steel, X1, 4.4, wz, g, false, false);
    }
    /* 屋面与女儿墙 */
    W.box(WX + 0.7, 0.3, WZ + 0.7, M.roof, cx, H + 0.15, cz, g, true, true);
    [[cx, Z0 - 0.2, WX + 0.8, 0.28], [cx, Z1 + 0.2, WX + 0.8, 0.28]].forEach(function (p) {
      W.box(p[2], 0.9, p[3], M.steel, p[0], H + 0.45, p[1], g, false, false);
    });
    [X0 - 0.2, X1 + 0.2].forEach(function (px) {
      W.box(0.28, 0.9, WZ + 0.8, M.steel, px, H + 0.45, cz, g, false, false);
    });
    /* 入口门套 + 标识 */
    W.box(0.4, 0.5, 5.6, M.steelDark, X0, 4.95, 6.5, g, false, false);
    W.sign('机房  DATA CENTER', 'M-01  ·  EDGE / CORE / UPS  ·  AUTHORIZED ONLY', 6.2, 0.9,
      50.2, 5.7, 6.5, g, -Math.PI / 2, { bg: '#0d2237', bar: '#35c5f1' });
    /* 室外侧墙：金属压型板外包，弱化"临时搭建"感 */
    W.box(0.16, H, WZ, M.wallOuter, X1 + 0.22, H / 2, cz, g, false, true);
    W.box(WX, H, 0.16, M.wallOuter, cx, H / 2, Z1 + 0.22, g, false, true);
    /* 屋顶空调外机 */
    [[56, 1.5], [60, 1.5], [64, 1.5]].forEach(function (p) {
      W.box(2.2, 1.2, 1.8, M.white, p[0], H + 0.9, p[1], g, false, false);
      W.cyl(1.2, 1.2, 0.1, M.steelDark, p[0], H + 1.55, p[1], g, 16, false);
    });
    scene.add(g);
    W.ANNEX = { x0: X0, x1: X1, z0: Z0, z1: Z1, h: H, floorY: 0.37 };
  }

  /* ---------------- 园区附属设施 ---------------- */
  function buildCampus(scene) {
    var g = W.group('园区');

    // 围栏：立柱 + 双横杆（用 InstancedMesh 控制 draw call）
    var posts = [], rails = [];
    function fence(x0, z0, x1, z1) {
      var len = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(len / 3);
      var ang = Math.atan2(x1 - x0, z1 - z0);
      for (var i = 0; i <= n; i++) {
        var px = x0 + (x1 - x0) * i / n, pz = z0 + (z1 - z0) * i / n;
        posts.push([px, pz]);
        if (i < n) rails.push([x0 + (x1 - x0) * (i + .5) / n, z0 + (z1 - z0) * (i + .5) / n, ang, len / n]);
      }
    }
    fence(-119, -93, -24, -93); fence(24, -93, 119, -93);
    fence(-119, -93, -119, 93); fence(119, -93, 119, 93);
    fence(-119, 93, -24, 93); fence(24, 93, 119, 93);
    var pm = new T.InstancedMesh(W.geo.box(0.16, 2.5, 0.16), M.steelDark, posts.length);
    var mtx = new T.Matrix4();
    posts.forEach(function (p, i) { mtx.makeTranslation(p[0], 1.25, p[1]); pm.setMatrixAt(i, mtx); });
    pm.castShadow = true; pm.frustumCulled = false; g.add(pm);
    var rm = new T.InstancedMesh(W.geo.box(0.08, 0.09, 3.05), M.steel, rails.length * 2);
    rails.forEach(function (r, i) {
      [-0.5, -1.9].forEach(function (yy, k) {
        mtx.compose(new T.Vector3(r[0], 1.25 + yy, r[1]),
          new T.Quaternion().setFromEuler(new T.Euler(0, r[2], 0)), new T.Vector3(1, 1, 1));
        rm.setMatrixAt(i * 2 + k, mtx);
      });
    });
    rm.frustumCulled = false; g.add(rm);

    // 门卫室 + 园区道闸
    var guard = W.group('门卫室', g); guard.position.set(19, 0, 86);
    W.box(9, 3.4, 6, M.white, 0, 1.7, 0, guard);
    W.box(9.4, 0.3, 6.4, M.steelDark, 0, 3.5, 0, guard);
    W.box(5.6, 1.8, 0.1, M.glassDark, 0, 1.9, 3.02, guard, false, false);
    W.box(1.2, 2.1, 0.12, M.dark, -3.2, 1.05, 3.06, guard, false, false);
    W.sign('门卫 / SECURITY', '24H  ·  ANPR  ·  ACCESS', 4.4, 1.0, 0, 3.0, 3.1, guard, 0, { bg: '#0b2a45' });
    var booth = W.box(0.8, 1.2, 0.8, M.offWhite, -12, 0.6, 87, g);
    W.cyl(0.16, 0.16, 1.3, M.steel, -12, 0.65, 87, g, 10);
    var arm = W.box(11, 0.16, 0.16, M.white, -6.7, 1.35, 87, g, false, false);
    arm.material = new T.MeshStandardMaterial({ color: 0xf2f2ee, roughness: .7 });
    W.box(0.16, 0.16, 0.16, M.red, -12.2, 1.35, 87, g, false, false);
    W.box(0.16, 0.16, 0.16, M.red, -1.2, 1.35, 87, g, false, false);
    W.anim(function (t) {
      // 车辆经过时抬杆，缓慢有序
      var phase = (t * 0.11) % 1;
      var up = (phase > 0.30 && phase < 0.68) ? 1 : 0;
      arm.rotation.z = THREE.MathUtils.lerp(arm.rotation.z, up ? -1.15 : 0, 0.06);
    });

    // 路灯 / 高杆灯
    function streetLight(x, z, h, rotate) {
      var L = W.group('路灯', g); L.position.set(x, 0, z); L.rotation.y = rotate || 0;
      W.cyl(0.13, 0.19, h, M.steelDark, 0, h / 2, 0, L, 10);
      W.box(2.2, 0.14, 0.18, M.steelDark, 1.05, h, 0, L, false, false);
      W.box(1.5, 0.16, 0.42, M.lamp, 1.9, h - 0.16, 0, L, false, false);
      W.box(1.7, 0.1, 0.55, M.steelDark, 1.9, h + 0.04, 0, L, false, false);
    }
    [-96, -64, -32, 0, 32, 64, 96].forEach(function (x) { streetLight(x, 80, 9, 0); });
    [-96, 96].forEach(function (x) { [-60, -20, 20].forEach(function (z) { streetLight(x, z, 9, x > 0 ? Math.PI / 2 : -Math.PI / 2); }); });
    // 高杆灯
    [[-88, 20], [88, 20], [-88, -40], [88, -40]].forEach(function (p) {
      var P = W.group('高杆灯', g); P.position.set(p[0], 0, p[1]);
      W.cyl(0.32, 0.5, 18, M.steel, 0, 9, 0, P, 12);
      W.box(4.2, 0.3, 1.2, M.steel, 0, 18.1, 0, P);
      [-1.5, 0, 1.5].forEach(function (dx) { W.box(1.1, 0.2, 0.8, M.lamp, dx, 17.9, 0, P, false, false); });
    });

    // 绿化：先收集位置，最后用 2 个 InstancedMesh 承载全部树
    // （原来 60 棵 × 5 个 mesh = 300 次 draw call，现在压缩到 2 次）
    var treeData = [];
    function tree(x, z, s) { treeData.push([x, z, s]); }
    function buildTrees() {
      var trunkMat = new T.MeshStandardMaterial({ color: 0x6b5137, roughness: 1 });
      var crownMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
      var tm = new T.InstancedMesh(new T.CylinderGeometry(0.22, 0.32, 3.4, 8), trunkMat, treeData.length);
      var cm = new T.InstancedMesh(new T.SphereGeometry(1, 10, 7), crownMat, treeData.length * 4);
      var mtx2 = new T.Matrix4(), q2 = new T.Quaternion(), v2 = new T.Vector3(), sv2 = new T.Vector3();
      var greens = [0x3f6834, 0x527c40, 0x3f6834, 0x527c40];
      var blobs = [[0, 4.1, 0, 1.9], [-1.0, 3.7, 0.7, 1.5], [1.0, 3.9, -0.6, 1.4], [0.2, 5.1, 0.2, 1.3]];
      treeData.forEach(function (d, i) {
        var s = d[2];
        v2.set(d[0], 1.7 * s, d[1]); sv2.set(s, s, s);
        mtx2.compose(v2, q2, sv2); tm.setMatrixAt(i, mtx2);
        blobs.forEach(function (b, k) {
          v2.set(d[0] + b[0] * s, b[1] * s, d[1] + b[2] * s);
          sv2.set(b[3] * s, b[3] * s, b[3] * s);
          mtx2.compose(v2, q2, sv2); cm.setMatrixAt(i * 4 + k, mtx2);
          cm.setColorAt(i * 4 + k, new T.Color(greens[k]));
        });
      });
      tm.instanceMatrix.needsUpdate = true; cm.instanceMatrix.needsUpdate = true;
      if (cm.instanceColor) cm.instanceColor.needsUpdate = true;
      tm.castShadow = true; cm.castShadow = true;
      tm.frustumCulled = false; cm.frustumCulled = false;
      g.add(tm); g.add(cm);
    }
    for (var i = 0; i < 34; i++) {
      var side = i % 4;
      var tx = side < 2 ? W.rr(-112, -86) : W.rr(86, 112);
      var tz = W.rr(-86, 30);
      if (side === 1 || side === 3) { tx = W.rr(-108, 108); tz = W.rr(-88, -80); }
      tree(tx, tz, W.rr(0.85, 1.5));
    }
    // 绿化带矮灌木
    var bushMat = new T.MeshStandardMaterial({ color: 0x4a7040, roughness: 1 });
    var bushes = new T.InstancedMesh(W.geo.sphere(1.1, 8), bushMat, 90);
    for (var bi = 0; bi < 90; bi++) {
      var bx = (bi < 45 ? W.rr(-88, -62) : W.rr(62, 88));
      var bz = (bi % 2 === 0) ? W.rr(28, 31) : W.rr(-51, -48);
      mtx.compose(new T.Vector3(bx, 0.55, bz), new T.Quaternion(), new T.Vector3(1, W.rr(.55, .9), 1));
      bushes.setMatrixAt(bi, mtx);
    }
    bushes.castShadow = true; bushes.frustumCulled = false; g.add(bushes);

    // 集装箱堆场
    var cy = W.group('集装箱堆场', g);
    var layouts = [
      [72, -30, 0, 0], [84, -30, 0, 1], [96, -30, 0, 2],
      [72, -16, 0, 1], [84, -16, 0, 2],
      [72, -30, 2.6, 1], [84, -30, 2.6, 0],
      [72, 6, 0, 2], [84, 6, 0, 0], [96, 6, 0, 1]
    ];
    layouts.forEach(function (L) {
      W.box(11.6, 2.6, 2.45, [M.container, M.container2, M.container3][L[3]], L[0], 1.3 + L[2], L[1], cy);
      // 略深的顶板：俯视时把箱体与地面区分开，避免看起来像贴在地上的板子
      W.box(11.6, 0.05, 2.45, M.steel, L[0], 2.62 + L[2], L[1], cy, false, false);
    });
    W.sign('集装箱堆场 / CONTAINER YARD', 'OUTBOUND BUFFER  ·  40HC', 8, 1.3, 84, 3.6, -34, cy, 0, { bg: '#123653' });

    // 员工停车场小汽车
    function car(x, z, color, rot) {
      var C = W.group('小汽车', g); C.position.set(x, 0, z); C.rotation.y = rot || 0;
      var body = new T.MeshStandardMaterial({ color: color, roughness: .45, metalness: .35 });
      W.box(4.2, 0.85, 1.85, body, 0, 0.75, 0, C);
      W.box(2.2, 0.72, 1.65, M.glassDark, -0.15, 1.45, 0, C);
      [[-1.4, -0.95], [1.4, -0.95], [-1.4, 0.95], [1.4, 0.95]].forEach(function (w) {
        var wheel = W.cyl(0.38, 0.38, 0.22, M.rubber, w[0], 0.38, w[1], C, 12);
        wheel.rotation.x = Math.PI / 2;
      });
      W.box(0.1, 0.2, 1.5, M.taillight, -2.12, 0.8, 0, C, false, false);
      W.box(0.1, 0.2, 1.5, M.headlight, 2.12, 0.8, 0, C, false, false);
    }
    [[-74, -38], [-67.5, -38], [-61, -38], [-74, -26], [-67.5, -26]].forEach(function (p, i) {
      car(p[0], p[1], [0x2b4c6b, 0xd8dde0, 0x8e969b, 0x334b3c, 0xa8453a][i], Math.PI / 2);
    });

    // 远景仓库轮廓，制造纵深
    // 远景用园区外防护林收住视线，不放大体块，避免俯视时出现"悬空白板"
    for (var ti = 0; ti < 26; ti++) {
      tree(-172 + ti * 13.6 + W.rr(-3, 3), -106 + W.rr(-7, 7), W.rr(1.05, 1.6));
    }
    buildTrees();

    // 旗杆
    [[-16, 88], [-11, 88], [-6, 88]].forEach(function (p, i) {
      W.cyl(0.07, 0.09, 12, M.steel, p[0], 6, p[1], g, 8);
      var fm = new T.MeshStandardMaterial({ color: [0xd8563f, 0x2b6fae, 0x35c5f1][i], side: T.DoubleSide, roughness: .8 });
      var flag = W.box(2.2, 1.3, 0.03, fm, p[0] + 1.15, 10.9, p[1], g, false, false);
      W.anim(function (t) { flag.rotation.y = Math.sin(t * 1.6 + i) * 0.22; });
    });

    // 主入口大型标识牌
    W.box(14, 5.4, 0.6, M.steelDark, 0, 2.7, 92, g);
    W.sign('智慧仓储中心  ·  IoT HUB', '111 TYPES / 304 DEVICES  ·  FIVE-NET FUSION  ·  V3.0',
      13.6, 3.4, 0, 4.2, 92.4, g, 0, { bg: '#0b2a45', bar: '#ff9a3c' });
    W.sign('WAREHOUSE DIGITAL TWIN', 'REAL-TIME MONITORING  /  EDGE AUTONOMY',
      13.6, 1.4, 0, 1.6, 92.4, g, 0, { bg: '#0d2237' });

    scene.add(g);
  }

  W.buildEnvironment = function (scene) {
    buildSky(scene);
    buildGround(scene);
    buildShell(scene);
    buildAnnex(scene);
    buildCampus(scene);
  };
})(WH);
