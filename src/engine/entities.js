/* ============================================================
 * ES Module 化改造：保留原 IIFE 结构，THREE / WH 命名空间改为显式 import。
 * 依赖顺序由 src/engine/start.js 统一保证。
 * ============================================================ */
import * as THREE from 'three';
import { WH } from './namespace.js';
/* ============================================================
 * entities.js — 动态作业实体：货车、叉车、人员
 * 目标：让"厂房外正常的货运工作有序进行"是可看见的，而不是静态摆件。
 * 所有运动都注册到 W.anim，由主循环统一驱动（可暂停）。
 * ============================================================ */
(function (W) {
  'use strict';
  var T = THREE, M = W.mat, S = W.state;

  /* ---------------- 集装箱货车（局部 +X 为车头方向） ---------------- */
  function makeTruck(bodyColor, boxMat, plate) {
    var g = W.group('货车');
    var body = new T.MeshStandardMaterial({ color: bodyColor, roughness: 0.42, metalness: 0.4 });
    // 底盘与车架
    W.box(12.6, 0.42, 2.5, M.steelDark, -0.4, 1.05, 0, g);
    W.box(4.2, 0.2, 2.5, M.rubber, 3.4, 1.3, 0, g);
    // 驾驶室
    W.box(2.9, 2.5, 2.48, body, 3.6, 2.35, 0, g);
    W.box(0.08, 1.35, 2.2, M.glassDark, 5.07, 2.75, 0, g, false, false);
    W.box(2.9, 0.16, 2.56, M.steelDark, 3.6, 3.62, 0, g, false, false);
    W.box(0.12, 1.9, 2.3, body, 2.1, 2.35, 0, g);
    // 保险杠 / 格栅 / 灯
    W.box(0.3, 0.5, 2.6, M.steel, 5.15, 1.25, 0, g);
    W.box(0.06, 0.7, 1.5, M.dark, 5.32, 1.9, 0, g, false, false);
    for (var i = 0; i < 4; i++) W.box(0.04, 0.06, 1.3, M.steel, 5.36, 1.62 + i * 0.18, 0, g, false, false);
    [-0.9, 0.9].forEach(function (z) {
      W.box(0.08, 0.3, 0.5, M.headlight, 5.33, 1.5, z, g, false, false);
      W.box(0.1, 0.22, 0.5, M.taillight, -6.7, 1.6, z, g, false, false);
      W.box(0.05, 0.05, 0.5, M.steelDark, 4.85, 3.05, z > 0 ? 1.35 : -1.35, g, false, false);
      W.box(0.22, 0.22, 0.22, M.dark, 4.85, 2.95, z > 0 ? 1.35 : -1.35, g, false, false);
    });
    // 货厢
    W.box(9.4, 2.9, 2.56, boxMat, -2.3, 2.75, 0, g);
    W.box(9.5, 0.14, 2.62, M.steelDark, -2.3, 4.24, 0, g, false, false);
    W.box(9.5, 0.14, 2.62, M.steelDark, -2.3, 1.3, 0, g, false, false);
    // 厢门（车尾 -X）
    W.box(0.1, 2.7, 1.18, M.steel, -7.02, 2.75, -0.62, g, false, false);
    W.box(0.1, 2.7, 1.18, M.steel, -7.02, 2.75, 0.62, g, false, false);
    [-0.95, 0.95].forEach(function (z) {
      W.cyl(0.045, 0.045, 2.5, M.steelDark, -7.1, 2.75, z, g, 6, false);
    });
    W.box(0.04, 0.3, 0.7, M.white, -7.1, 1.7, 0, g, false, false);
    // 侧防护栏与挡泥板
    W.box(9.0, 0.1, 0.08, M.steel, -2.3, 0.9, 1.3, g, false, false);
    W.box(9.0, 0.1, 0.08, M.steel, -2.3, 0.9, -1.3, g, false, false);
    // 车轮（6 组）
    [[4.1, 1], [-2.4, 1], [-4.3, 1], [4.1, -1], [-2.4, -1], [-4.3, -1]].forEach(function (w) {
      var wheel = W.cyl(0.62, 0.62, 0.34, M.rubber, w[0], 0.62, w[1] * 1.28, g, 14);
      wheel.rotation.x = Math.PI / 2;
      var hub = W.cyl(0.26, 0.26, 0.36, M.steel, w[0], 0.62, w[1] * 1.28, g, 12, false);
      hub.rotation.x = Math.PI / 2;
    });
    // 排气管
    W.cyl(0.09, 0.09, 2.2, M.steel, 2.0, 3.4, -1.15, g, 8);
    // 车牌
    W.sign(plate, 'WHS · V3.0', 1.1, 0.34, 5.36, 1.05, 0, g, Math.PI / 2,
      { bg: '#12324a', bar: '#35c5f1' });
    W.contactShadow(14.5, 3.8, -0.4, 0, g);
    return g;
  }

  /* ---------------- 叉车（局部 +X 为前进方向） ---------------- */
  function makeForklift() {
    var g = W.group('叉车');
    var body = new T.MeshStandardMaterial({ color: 0xe08a1e, roughness: 0.6, metalness: 0.25 });
    W.box(2.3, 0.95, 1.35, body, -0.3, 0.75, 0, g);
    W.box(1.2, 0.5, 1.2, M.dark, -0.7, 1.45, 0, g);
    W.box(0.9, 0.12, 0.9, M.dark, -0.7, 1.75, 0, g, false, false);   // 座椅
    // 护顶架
    [[-1.3, 0.62], [-1.3, -0.62], [0.55, 0.62], [0.55, -0.62]].forEach(function (p) {
      W.box(0.1, 1.5, 0.1, M.steelDark, p[0], 2.25, p[1], g, false, false);
    });
    W.box(2.3, 0.1, 1.4, M.steelDark, -0.4, 3.0, 0, g, false, false);
    // 门架与货叉
    var mast = W.group('门架', g);
    W.box(0.14, 3.0, 0.14, M.steelDark, 1.15, 1.5, -0.5, mast, false, false);
    W.box(0.14, 3.0, 0.14, M.steelDark, 1.15, 1.5, 0.5, mast, false, false);
    W.box(0.16, 0.16, 1.2, M.steelDark, 1.15, 2.9, 0, mast, false, false);
    W.box(0.12, 0.12, 1.2, M.steelDark, 1.15, 0.6, 0, mast, false, false);
    var fork = W.group('货叉', g);
    [-0.42, 0.42].forEach(function (z) {
      W.box(1.9, 0.1, 0.16, M.steel, 2.25, 0.28 + 0, z, fork, false, false);
      W.box(0.1, 0.7, 0.16, M.steel, 1.32, 0.6, z, fork, false, false);
    });
    W.box(0.12, 0.9, 1.1, M.steel, 1.25, 0.75, 0, fork, false, false);
    // 叉上托盘 + 货物（随门架升降）
    var load = W.group('载荷', fork);
    W.box(1.2, 0.13, 1.0, M.wood, 2.3, 0.42, 0, load);
    W.box(1.0, 0.9, 0.9, M.carton, 2.3, 0.94, 0, load);
    // 轮子
    [[-0.9, 1], [-0.9, -1], [0.9, 1], [0.9, -1]].forEach(function (w, i) {
      var r = i < 2 ? 0.46 : 0.4;
      var wheel = W.cyl(r, r, 0.22, M.rubber, w[0], r, w[1] * 0.68, g, 12);
      wheel.rotation.x = Math.PI / 2;
    });
    // 警示灯
    var beacon = W.sphere(0.16, M.amber, -1.0, 3.15, 0, g, 8);
    W.cyl(0.1, 0.1, 0.1, M.dark, -1.0, 3.02, 0, g, 8, false);
    W.box(0.1, 0.25, 1.2, M.taillight, -1.45, 1.0, 0, g, false, false);
    W.contactShadow(4.4, 2.6, -0.2, 0, g);
    g.userData = { fork: fork, load: load, beacon: beacon };
    return g;
  }

  /* ---------------- AGV 智能搬运车（低矮平台 + 顶升托盘，局部 +X 为前进方向） ---------------- */
  function makeAGV() {
    var g = W.group('AGV');
    W.box(1.6, 0.25, 1.2, M.dark, 0, 0.32, 0, g);                        // 低矮底盘
    W.box(1.5, 0.08, 1.1, M.steelDark, 0, 0.5, 0, g, false, false);      // 顶升平台
    W.box(1.2, 0.13, 1.0, M.wood, 0, 0.61, 0, g);                        // 托盘
    W.box(1.0, 0.8, 0.9, M.carton, 0, 1.07, 0, g);                       // 纸箱
    // 前后青色示廓灯
    W.box(0.06, 0.08, 0.9, M.cyan, 0.82, 0.34, 0, g, false, false);
    W.box(0.06, 0.08, 0.9, M.cyan, -0.82, 0.34, 0, g, false, false);
    // 顶部旋转警示灯（amber 闪烁）
    W.cyl(0.05, 0.05, 0.24, M.steelDark, 0, 1.58, 0, g, 8, false);
    var beacon = W.sphere(0.11, M.amber, 0, 1.76, 0, g, 8);
    W.contactShadow(2.0, 1.6, 0, 0, g);
    g.userData = { beacon: beacon };
    return g;
  }

  /* ---------------- 人员（安全帽 + 反光背心，可步行） ---------------- */
  function makePerson(vestHex, skinHex) {
    var g = W.group('人员');
    var vest = new T.MeshStandardMaterial({ color: vestHex, roughness: 0.88 });
    var trouser = new T.MeshStandardMaterial({ color: 0x2d3b48, roughness: 0.95 });
    var skin = new T.MeshStandardMaterial({ color: skinHex || 0xd9a986, roughness: 0.9 });
    // 腿（带枢轴，方便摆动）
    var legs = [];
    [-0.13, 0.13].forEach(function (x) {
      var pivot = W.group('腿', g); pivot.position.set(x, 0.9, 0);
      W.box(0.19, 0.86, 0.21, trouser, 0, -0.43, 0, pivot);
      W.box(0.22, 0.1, 0.32, M.dark, 0, -0.86, 0.05, pivot, false, false);
      legs.push(pivot);
    });
    // 躯干 + 反光背心条
    W.box(0.5, 0.78, 0.3, vest, 0, 1.35, 0, g);
    W.box(0.52, 0.08, 0.32, M.white, 0, 1.48, 0, g, false, false);
    W.box(0.52, 0.08, 0.32, M.white, 0, 1.22, 0, g, false, false);
    // 手臂
    var arms = [];
    [-0.32, 0.32].forEach(function (x) {
      var pivot = W.group('臂', g); pivot.position.set(x, 1.62, 0);
      W.box(0.15, 0.68, 0.17, skin, 0, -0.34, 0, pivot);
      arms.push(pivot);
    });
    // 头 + 安全帽
    W.sphere(0.2, skin, 0, 1.92, 0, g, 10);
    W.sphere(0.23, M.helmet, 0, 2.0, 0, g, 10).scale.set(1, 0.62, 1);
    W.box(0.5, 0.05, 0.16, M.helmet, 0, 1.98, 0.18, g, false, false);
    W.contactShadow(1.0, 0.9, 0, 0, g);
    g.userData = { legs: legs, arms: arms, phase: W.rr(0, 6.28) };
    return g;
  }

  /* ---------------- 路径工具 ---------------- */
  function path(points, closed) {
    return new T.CatmullRomCurve3(points.map(function (p) { return new T.Vector3(p[0], 0, p[1]); }), !!closed, 'catmullrom', 0.4);
  }
  function follow(curve, obj, u, speed) {
    var p = curve.getPointAt(u), tan = curve.getTangentAt(u);
    obj.position.set(p.x, 0, p.z);
    obj.rotation.y = Math.atan2(-tan.z, tan.x);
  }

  /* ---------------- 组装动态作业 ---------------- */
  W.buildEntities = function (scene) {
    var g = W.group('动态作业'); S.trafficGroup = g;

    /* 1) 环道行驶的货车（双向各一辆，错相半圈） */
    var ring = path([
      [140, 74], [80, 74], [0, 74], [-80, 74], [-140, 72], [-145, 20],
      [-145, -80], [-80, -86], [0, -86], [80, -86], [145, -80], [145, 20]
    ], true);
    var truckA = makeTruck(0x2f5f8e, M.container, '皖A·6281'); g.add(truckA);
    W.anim(function (t) { follow(ring, truckA, (t * 0.0125) % 1); });
    var truckB = makeTruck(0x7a5230, M.container3, '皖B·7735'); g.add(truckB);
    W.anim(function (t) { follow(ring, truckB, (1.5 - (t * 0.0125) % 1) % 1); });

    /* 2) 停靠月台装卸的货车（D2 / D4，车尾朝月台 z=56.5；D6 静态占位） */
    var docked = [
      { x: -36, color: 0xb8453a, mat: M.container2, plate: '皖A·3041' },
      { x: 12, color: 0x2f6b52, mat: M.container3, plate: '皖A·1178' }
    ];
    docked.forEach(function (d, i) {
      var tr = makeTruck(d.color, d.mat, d.plate);
      tr.position.set(d.x, 0, 63.5); tr.rotation.y = -Math.PI / 2;
      g.add(tr);
      // 车尾与月台之间搭一块登车桥（视觉上"正在作业"）
      var ramp = W.box(2.6, 0.1, 2.8, M.steel, d.x, 1.15, 50.4, g, true, true);
      ramp.rotation.x = -0.18;
      // 叉车在车尾与库内之间穿梭
      var fl = makeForklift(); g.add(fl);
      W.anim(function (t) {
        var u = (t * 0.10 + i * 0.5) % 2;
        var zz = u < 1 ? 44 + u * 8 : 52 - (u - 1) * 8;
        fl.position.set(d.x, 0, zz);
        fl.rotation.y = u < 1 ? Math.PI / 2 : -Math.PI / 2;
        fl.userData.fork.position.y = Math.sin(t * 1.3 + i) * 0.14;
        fl.userData.beacon.visible = Math.sin(t * 7 + i) > 0;
      });
    });
    var dockedC = makeTruck(0x54606c, M.container2, '皖C·4407');
    dockedC.position.set(60, 0, 63.5); dockedC.rotation.y = -Math.PI / 2;
    g.add(dockedC);

    /* 3) 缓慢倒车入位的货车（D5）——有序进场的节奏 */
    var reversing = makeTruck(0x3c4c66, M.container, '皖A·9026');
    g.add(reversing);
    W.anim(function (t) {
      var u = (t * 0.035) % 1;
      var z = 82 - Math.min(u, 0.72) / 0.72 * 23.5;
      reversing.position.set(36, 0, z);
      reversing.rotation.y = -Math.PI / 2;
      reversing.visible = u < 0.86;
    });

    /* 4) 待泊区静止货车 */
    var waiting = makeTruck(0x8a9096, M.container2, '皖A·5512');
    waiting.position.set(-110, 0, 60); waiting.rotation.y = Math.PI;
    g.add(waiting);

    /* 5) 库内巡检叉车（沿 A 区东侧南北通道往返） */
    var patrol = path([[33, -38], [33, -6], [33, 26], [31, 26], [31, -38]], false);
    var forklift = makeForklift(); g.add(forklift);
    W.anim(function (t) {
      var u = (t * 0.017) % 2;
      var uu = u < 1 ? u : 2 - u;
      follow(patrol, forklift, uu);
      forklift.userData.fork.position.y = Math.sin(t * 1.1) * 0.18;
      forklift.userData.beacon.visible = Math.sin(t * 7) > 0;
    });

    /* 5b) AGV 智能搬运车（沿物流通道闭环，两辆错相半圈） */
    var agvLoop = path([[-14, -40], [33, -40], [33, 30.5], [-14, 30.5]], true);
    for (var ai = 0; ai < 2; ai++) {
      (function (idx) {
        var agv = makeAGV(); g.add(agv);
        W.anim(function (t) {
          follow(agvLoop, agv, (t * 0.022 + idx * 0.5) % 1);
          agv.userData.beacon.visible = Math.sin(t * 7 + idx * 2.1) > 0;
        });
      })(ai);
    }

    /* 6) 人员：门禁通行、月台作业、库内巡检 */
    var walkers = [];
    function spawnWalker(curve, vest, speed, offset) {
      var p = makePerson(vest); g.add(p);
      walkers.push({ obj: p, curve: curve, speed: speed, offset: offset });
      return p;
    }
    /* 6) 人员管理联动演示：刷卡 → 鉴权 → 自动开门 → 闸机放行 → 考勤登记 → 复位 */
    (function buildAccessDemo() {
      var worker = makePerson(0xf2c132);
      g.add(worker);
      var card = W.box(0.16, 0.22, 0.02, M.white, 0.34, 1.35, -0.32, worker, false, false);
      var names = ['张工 · A-1024', '李工 · A-0871', '王工 · A-2310'];
      var cycle = 0;
      var STAGES = [
        { n: 'APPROACH', d: 2.8 }, { n: 'SCAN', d: 1.4 }, { n: 'VERIFY', d: 0.9 },
        { n: 'OPEN', d: 1.4 }, { n: 'WALK', d: 3.6 }, { n: 'CLOSE', d: 1.3 }, { n: 'RESET', d: 1.4 }
      ];
      var stage = 0, local = 0;
      function legs(sw) {
        worker.userData.legs[0].rotation.x = sw * 0.5;
        worker.userData.legs[1].rotation.x = -sw * 0.5;
        worker.userData.arms[0].rotation.x = -sw * 0.36;
        worker.userData.arms[1].rotation.x = sw * 0.36;
      }
      function enter(st) {
        if (st === 0) {
          cycle++;
          worker.visible = true;
          worker.position.set(67.6, 0, 54);
          worker.rotation.y = Math.PI;         // 面向 -Z（朝厂房）
          S.rfidActive = false;
          if (S.updateAccessScreen) S.updateAccessScreen('IDLE', '等待员工刷卡…');
        }
        if (st === 1) {
          S.rfidActive = true;
          W.bus.emit('access:scan', { name: names[cycle % names.length] });
        }
        if (st === 3) {
          var nm = names[cycle % names.length];
          if (S.updateAccessScreen) S.updateAccessScreen('GRANTED', nm + '  125K 通行');
          W.bus.emit('access:granted', { name: nm });
        }
        if (st === 5) {
          S.rfidActive = false;
          if (S.updateAccessScreen) S.updateAccessScreen('IDLE', '等待员工刷卡…');
          W.bus.emit('access:closed', {});
        }
        if (st === 6) worker.visible = false;
      }
      enter(0);
      W.anim(function (t, dt) {
        local += dt;
        var dur = STAGES[stage].d;
        if (local >= dur) { local = 0; stage = (stage + 1) % STAGES.length; enter(stage); }
        var u = Math.min(1, local / dur);
        var ease = 1 - Math.pow(1 - u, 3);
        var open = 0;

        if (stage === 0) {                        // 走向读卡器
          worker.position.z = 54 - ease * 3.8;
          legs(Math.sin(t * 8) * 0.9);
          worker.userData.arms[1].rotation.x = 0;
        } else if (stage === 1 || stage === 2) { // 抬手刷卡
          worker.position.z = 50.2;
          worker.userData.arms[1].rotation.x = -1.15 * Math.min(1, u * 2);
          worker.userData.legs[0].rotation.x = worker.userData.legs[1].rotation.x = 0;
          card.position.set(0.34, 1.55, -0.42);
        } else if (stage === 3) {                // 门 / 闸机打开
          open = ease;
          worker.position.z = 50.2;
          worker.userData.arms[1].rotation.x = 0;
        } else if (stage === 4) {                // 穿门过闸机
          open = 1;
          worker.position.z = 50.2 - ease * 11.2;
          legs(Math.sin(t * 8) * 0.9);
          card.position.set(0.34, 1.35, -0.32);
        } else {                                // 关门复位
          open = stage === 5 ? 1 - ease : 0;
          worker.visible = false;
        }

        // —— 设备联动：自动门、门楣灯、闸机摆臂与指示灯 ——
        if (S.autoDoors) {
          S.autoDoors.left.position.x = S.autoDoors.lx - open * 1.25;
          S.autoDoors.right.position.x = S.autoDoors.rx + open * 1.25;
        }
        (S.gateArms || []).forEach(function (a) { a.obj.rotation.y = open * a.side * 1.15; });
        var lit = open > 0.55;
        if (S.doorLight) S.doorLight.material = lit ? M.greenLed : M.redLed;
        (S.gateLeds || []).forEach(function (l) { l.material = lit ? M.greenLed : M.redLed; });
      });
    })();
    // 月台装卸工（月台内侧）
    var dockPath = path([[-30, 44], [-24, 46.5], [-16, 46], [-10, 44.5], [-18, 47], [-30, 44]], true);
    spawnWalker(dockPath, 0xef7d3a, 0.02, 0.1);
    spawnWalker(dockPath, 0xf2c132, 0.02, 0.6);
    // 库内巡检员（A 区通道）
    var aisles = path([[-8, -6], [-8, -40], [4, -40], [4, -6]], true);
    spawnWalker(aisles, 0x62b6e8, 0.012, 0.0);
    var aisle2 = path([[12, -6], [12, -40], [26, -40], [26, -6]], true);
    spawnWalker(aisle2, 0xf2c132, 0.014, 0.35);
    // 园区安保（南门卫/环路一线）
    var yardPath = path([[50, 96], [0, 96], [-50, 96], [-50, 93], [0, 93], [50, 93]], true);
    spawnWalker(yardPath, 0x3d6b9e, 0.011, 0.2);
    // 产线操作工（P 区两产线之间 z=-27 通道往复）
    var linePath = path([[-66, -27], [-28, -27]], false);
    spawnWalker(linePath, 0x8fd14f, 0.016, 0.0);
    spawnWalker(linePath, 0x8fd14f, 0.016, 0.9);
    // 质检员（Q 区内小圈）
    var qcPath = path([[-60, 8], [-30, 8], [-30, 20], [-60, 20]], true);
    spawnWalker(qcPath, 0x35c5f1, 0.013, 0.2);
    // 包装工（Q 区南侧 z=24 往复）
    var packPath = path([[-66, 24], [-24, 24]], false);
    spawnWalker(packPath, 0xd98bd4, 0.015, 0.5);
    // 办公职员（E 区各一条小路径）
    var office1 = path([[42, 16], [66, 16], [66, 24], [42, 24]], true);
    spawnWalker(office1, 0xe6ecef, 0.012, 0.1);
    var office2 = path([[44, 34], [68, 34], [68, 27], [44, 27]], true);
    spawnWalker(office2, 0xcfd7da, 0.01, 0.55);
    // 分拣工（C 区输送线南侧 z=40 往复）
    var sortPath = path([[-30, 40], [10, 40]], false);
    spawnWalker(sortPath, 0xff8c42, 0.017, 0.15);
    spawnWalker(sortPath, 0xff8c42, 0.017, 1.1);
    // 叉车指挥员（月台 z=50 附近小范围）
    var marshalPath = path([[8, 50], [16, 50], [16, 52], [8, 52]], true);
    spawnWalker(marshalPath, 0xff5345, 0.008, 0.3);

    W.anim(function (t) {
      walkers.forEach(function (wk) {
        // 往返行走：开放路径不会在终点瞬移回起点，闭合路径呈巡逻节奏
        var raw = (t * wk.speed + wk.offset) % 2;
        var u = raw < 1 ? raw : 2 - raw;
        var p = wk.curve.getPointAt(u), tan = wk.curve.getTangentAt(u);
        wk.obj.position.set(p.x, 0, p.z);
        wk.obj.rotation.y = Math.atan2(-tan.z, tan.x) + (raw > 1 ? Math.PI : 0);
        var sw = Math.sin(t * 8 + wk.obj.userData.phase);
        wk.obj.userData.legs[0].rotation.x = sw * 0.5;
        wk.obj.userData.legs[1].rotation.x = -sw * 0.5;
        wk.obj.userData.arms[0].rotation.x = -sw * 0.36;
        wk.obj.userData.arms[1].rotation.x = sw * 0.36;
      });
    });

    /* 7) 月台上的托盘搬运（人工液压车 + 托盘） */
    var jacks = [];
    [-20, 24].forEach(function (jx) {
      var j = W.group('液压搬运车', g); j.position.set(jx, 0, 45);
      W.box(1.3, 0.12, 1.0, M.wood, 0, 0.22, 0, j);
      W.box(1.1, 0.85, 0.9, M.carton, 0, 0.7, 0, j);
      W.box(0.5, 0.1, 0.14, M.steelDark, 0.9, 0.12, 0, j, false, false);
      W.cyl(0.05, 0.05, 1.2, M.steelDark, 1.5, 0.9, 0, j, 8, false);
      W.box(0.3, 0.06, 0.3, M.red, 1.5, 1.48, 0, j, false, false);
      jacks.push(j);
    });
    W.anim(function (t) {
      jacks.forEach(function (j, i) {
        j.position.x = (i === 0 ? -20 : 24) + Math.sin(t * 0.35 + i * 2) * 4;
      });
    });

    // 动态实体全部退出投影（已有接触阴影贴片），阴影图因此可以完全静态冻结
    g.traverse(function (o) { if (o.isMesh) o.castShadow = false; });
    scene.add(g);
  };
})(WH);
