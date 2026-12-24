/* ============================================================
 * entities.js — V6.0 写实工业作业实体：重卡 / 叉车 / 激光 AGV / 比例工装人员
 * ============================================================ */
import * as THREE from 'three';
import { WH } from './namespace.js';

(function (W) {
  'use strict';
  var T = THREE, M = W.mat, S = W.state;

  /* ---------------- 集装箱重卡（局部 +X 为车头方向） ---------------- */
  function makeTruck(bodyColor, boxMat, plate) {
    var g = W.group('货车');
    var body = new T.MeshStandardMaterial({ color: bodyColor, roughness: 0.32, metalness: 0.48, envMapIntensity: 1.1 });
    // 主车架纵梁 & 鞍座
    W.box(12.6, 0.40, 2.46, M.steelDark, -0.4, 1.04, 0, g);
    W.box(4.0, 0.22, 2.46, M.rubber, 3.4, 1.28, 0, g);
    // 驾驶室主舱 + 高顶导流罩
    W.box(2.75, 2.38, 2.46, body, 3.6, 2.38, 0, g);
    W.box(2.2, 0.48, 2.40, body, 3.35, 3.76, 0, g);
    // 挡风玻璃（略倾角嵌装）+ 遮阳眉板
    var windshield = W.box(0.08, 1.18, 2.20, M.glassDark, 4.98, 2.74, 0, g, false, false);
    windshield.rotation.z = -0.10;
    W.box(0.28, 0.14, 2.48, M.steelDark, 5.04, 3.42, 0, g, false, false);
    // 侧窗
    [-1.24, 1.24].forEach(function (wz) {
      W.box(1.1, 0.85, 0.04, M.glassDark, 3.9, 2.76, wz, g, false, false);
    });
    // 重型保险杠 / 蜂窝进气格栅 / 前照灯 / 尾灯 / 后视镜支架
    W.box(0.32, 0.52, 2.58, M.steelDark, 5.14, 1.22, 0, g);
    W.box(0.08, 0.78, 1.56, M.dark, 5.02, 1.88, 0, g, false, false);
    for (var i = 0; i < 4; i++) W.box(0.05, 0.06, 1.38, M.steel, 5.07, 1.58 + i * 0.19, 0, g, false, false);
    [-0.92, 0.92].forEach(function (z) {
      W.box(0.10, 0.28, 0.48, M.headlight, 5.26, 1.48, z, g, false, false);
      W.box(0.10, 0.22, 0.48, M.taillight, -6.72, 1.56, z, g, false, false);
      var side = z > 0 ? 1 : -1;
      W.box(0.05, 0.05, 0.48, M.steelDark, 4.78, 2.98, side * 1.36, g, false, false);
      W.box(0.12, 0.36, 0.18, M.dark, 4.82, 2.84, side * 1.48, g, false, false);
      // 侧油箱
      var tank = W.cyl(0.34, 0.34, 1.4, M.steel, 1.35, 0.96, side * 1.04, g, 12);
      tank.rotation.z = Math.PI / 2;
    });
    // 集装箱体 + 上下角件框 + 锁杆门
    W.box(9.4, 2.9, 2.56, boxMat, -2.3, 2.75, 0, g);
    W.box(9.5, 0.14, 2.62, M.steelDark, -2.3, 4.24, 0, g, false, false);
    W.box(9.5, 0.14, 2.62, M.steelDark, -2.3, 1.3, 0, g, false, false);
    W.box(0.1, 2.7, 1.18, M.steel, -7.02, 2.75, -0.62, g, false, false);
    W.box(0.1, 2.7, 1.18, M.steel, -7.02, 2.75, 0.62, g, false, false);
    [-0.95, -0.35, 0.35, 0.95].forEach(function (z) {
      W.cyl(0.04, 0.04, 2.5, M.steelDark, -7.1, 2.75, z, g, 6, false);
    });
    W.box(0.04, 0.3, 0.7, M.offWhite, -7.1, 1.7, 0, g, false, false);
    W.box(9.0, 0.08, 0.08, M.steel, -2.3, 0.9, 1.3, g, false, false);
    W.box(9.0, 0.08, 0.08, M.steel, -2.3, 0.9, -1.3, g, false, false);
    // 6 组车轮 + 金属轮毂
    [[4.0, 1], [-2.4, 1], [-4.3, 1], [4.0, -1], [-2.4, -1], [-4.3, -1]].forEach(function (w) {
      var wheel = W.cyl(0.60, 0.60, 0.36, M.rubber, w[0], 0.60, w[1] * 1.26, g, 16);
      wheel.rotation.x = Math.PI / 2;
      var hub = W.cyl(0.28, 0.28, 0.38, M.steel, w[0], 0.60, w[1] * 1.26, g, 12, false);
      hub.rotation.x = Math.PI / 2;
    });
    W.cyl(0.08, 0.08, 2.2, M.steel, 2.0, 3.4, -1.15, g, 8);
    W.sign(plate, 'WHS · V6.0', 1.1, 0.34, 5.32, 1.04, 0, g, Math.PI / 2,
      { bg: '#12324a', bar: '#35c5f1' });
    W.contactShadow(14.5, 3.8, -0.4, 0, g);
    return g;
  }

  /* ---------------- 工业平衡重叉车（局部 +X 为前进方向） ---------------- */
  function makeForklift() {
    var g = W.group('叉车');
    var body = new T.MeshStandardMaterial({ color: 0xd17c1b, roughness: 0.44, metalness: 0.38, envMapIntensity: 1.0 });
    W.box(2.2, 0.88, 1.32, body, -0.25, 0.72, 0, g);
    // 后配重弧块 + 散热格栅
    var cw = W.cyl(0.65, 0.68, 0.82, M.steelDark, -1.25, 0.72, 0, g, 12);
    cw.scale.set(0.75, 1, 1);
    W.box(1.1, 0.45, 1.16, M.dark, -0.65, 1.38, 0, g);
    W.box(0.65, 0.14, 0.65, M.dark, -0.5, 1.66, 0, g, false, false);
    W.cyl(0.04, 0.04, 0.45, M.steelDark, 0.25, 1.62, 0, g, 8, false).rotation.z = 0.35;
    // 护顶架
    [[-1.25, 0.58], [-1.25, -0.58], [0.55, 0.58], [0.55, -0.58]].forEach(function (p) {
      W.box(0.09, 1.5, 0.09, M.steelDark, p[0], 2.22, p[1], g, false, false);
    });
    W.box(2.25, 0.09, 1.36, M.steelDark, -0.38, 2.98, 0, g, false, false);
    // 双级门架 + 液压升降油缸
    var mast = W.group('门架', g);
    W.box(0.14, 3.0, 0.14, M.steelDark, 1.15, 1.5, -0.5, mast, false, false);
    W.box(0.14, 3.0, 0.14, M.steelDark, 1.15, 1.5, 0.5, mast, false, false);
    W.cyl(0.06, 0.06, 2.6, M.steel, 1.12, 1.35, 0, mast, 10, false);
    W.box(0.16, 0.16, 1.2, M.steelDark, 1.15, 2.9, 0, mast, false, false);
    W.box(0.12, 0.12, 1.2, M.steelDark, 1.15, 0.6, 0, mast, false, false);
    var fork = W.group('货叉', g);
    [-0.42, 0.42].forEach(function (z) {
      W.box(1.9, 0.09, 0.16, M.steel, 2.25, 0.28, z, fork, false, false);
      W.box(0.1, 0.7, 0.16, M.steel, 1.32, 0.6, z, fork, false, false);
    });
    W.box(0.12, 0.9, 1.1, M.steel, 1.25, 0.75, 0, fork, false, false);
    var load = W.group('载荷', fork);
    W.box(1.2, 0.13, 1.0, M.wood, 2.3, 0.42, 0, load);
    W.box(1.0, 0.9, 0.9, M.carton, 2.3, 0.94, 0, load);
    [[-0.9, 1], [-0.9, -1], [0.9, 1], [0.9, -1]].forEach(function (w, i) {
      var r = i < 2 ? 0.44 : 0.38;
      var wheel = W.cyl(r, r, 0.22, M.rubber, w[0], r, w[1] * 0.68, g, 14);
      wheel.rotation.x = Math.PI / 2;
      W.cyl(r * 0.48, r * 0.48, 0.24, M.steel, w[0], r, w[1] * 0.68, g, 10, false).rotation.x = Math.PI / 2;
    });
    var beacon = W.sphere(0.14, M.amber, -1.0, 3.12, 0, g, 8);
    W.cyl(0.09, 0.09, 0.1, M.dark, -1.0, 3.0, 0, g, 8, false);
    W.box(0.1, 0.22, 1.1, M.taillight, -1.42, 0.98, 0, g, false, false);
    W.contactShadow(4.4, 2.6, -0.2, 0, g);
    g.userData = { fork: fork, load: load, beacon: beacon };
    return g;
  }

  /* ---------------- 激光导航潜伏顶升 AGV ---------------- */
  function makeAGV() {
    var g = W.group('AGV');
    var agvBody = new T.MeshStandardMaterial({ color: 0x2c3640, roughness: 0.42, metalness: 0.58, envMapIntensity: 1.0 });
    // 防撞橡胶底裙 + 主壳体 + 激光雷达窗口
    W.box(1.68, 0.10, 1.28, M.rubber, 0, 0.12, 0, g);
    W.box(1.56, 0.24, 1.18, agvBody, 0, 0.29, 0, g);
    W.box(1.42, 0.08, 1.06, M.steel, 0, 0.45, 0, g, false, false);
    // 前置安全激光扫描头
    W.cyl(0.10, 0.10, 0.14, M.glassDark, 0.72, 0.24, 0, g, 12, false);
    W.box(0.04, 0.05, 0.78, M.cyan, 0.80, 0.28, 0, g, false, false);
    W.box(0.04, 0.05, 0.78, M.cyan, -0.80, 0.28, 0, g, false, false);
    // 驱动轮（左右可见）
    [-0.56, 0.56].forEach(function (wz) {
      W.cyl(0.14, 0.14, 0.08, M.rubber, 0, 0.14, wz, g, 12, false).rotation.x = Math.PI / 2;
    });
    // 托盘与货箱
    W.box(1.2, 0.13, 1.0, M.wood, 0, 0.56, 0, g);
    W.box(1.0, 0.8, 0.9, M.carton, 0, 1.02, 0, g);
    W.cyl(0.04, 0.04, 0.22, M.steelDark, 0, 1.54, 0, g, 8, false);
    var beacon = W.sphere(0.09, M.amber, 0, 1.70, 0, g, 8);
    W.contactShadow(2.0, 1.6, 0, 0, g);
    g.userData = { beacon: beacon };
    return g;
  }

  /* ---------------- 写实比例工装人员（安全帽 + 反光背心） ---------------- */
  function makePerson(vestHex, skinHex) {
    var g = W.group('人员');
    var vest = new T.MeshStandardMaterial({ color: vestHex, roughness: 0.82 });
    var trouser = new T.MeshStandardMaterial({ color: 0x26313c, roughness: 0.9 });
    var skin = new T.MeshStandardMaterial({ color: skinHex || 0xd2a282, roughness: 0.82 });
    var legs = [];
    [-0.11, 0.11].forEach(function (x) {
      var pivot = W.group('腿', g);
      pivot.position.set(x, 0.86, 0);
      W.cyl(0.082, 0.068, 0.82, trouser, 0, -0.41, 0, pivot, 10);
      W.box(0.14, 0.09, 0.26, M.dark, 0, -0.82, 0.04, pivot, false, false);
      legs.push(pivot);
    });
    // 躯干与肩部 + 双道银色反光条
    W.cyl(0.19, 0.17, 0.68, vest, 0, 1.22, 0, g, 12).scale.set(1.18, 1, 0.72);
    W.cyl(0.22, 0.21, 0.06, M.offWhite, 0, 1.32, 0, g, 12, false).scale.set(1.1, 1, 0.68);
    W.cyl(0.21, 0.20, 0.06, M.offWhite, 0, 1.10, 0, g, 12, false).scale.set(1.1, 1, 0.68);
    var arms = [];
    [-0.26, 0.26].forEach(function (x) {
      var pivot = W.group('臂', g);
      pivot.position.set(x, 1.48, 0);
      W.cyl(0.056, 0.048, 0.54, vest, 0, -0.24, 0, pivot, 8);
      W.sphere(0.05, skin, 0, -0.54, 0, pivot, 8);
      arms.push(pivot);
    });
    // 颈部 + 头 + 带帽檐安全帽
    W.cyl(0.055, 0.06, 0.1, skin, 0, 1.60, 0, g, 8, false);
    W.sphere(0.135, skin, 0, 1.72, 0, g, 12);
    W.sphere(0.155, M.helmet, 0, 1.78, 0, g, 12).scale.set(1, 0.65, 1.05);
    W.box(0.28, 0.03, 0.12, M.helmet, 0, 1.76, 0.13, g, false, false);
    W.contactShadow(0.95, 0.85, 0, 0, g);
    g.userData = { legs: legs, arms: arms, phase: W.rr(0, 6.28) };
    return g;
  }

  function path(points, closed) {
    return new T.CatmullRomCurve3(points.map(function (p) { return new T.Vector3(p[0], 0, p[1]); }), !!closed, 'catmullrom', 0.4);
  }
  function follow(curve, obj, u) {
    var p = curve.getPointAt(u), tan = curve.getTangentAt(u);
    obj.position.set(p.x, 0, p.z);
    obj.rotation.y = Math.atan2(-tan.z, tan.x);
  }

  W.buildEntities = function (scene) {
    var g = W.group('动态作业');
    S.trafficGroup = g;

    var ring = path([
      [140, 74], [80, 74], [0, 74], [-80, 74], [-140, 72], [-145, 20],
      [-145, -80], [-80, -86], [0, -86], [80, -86], [145, -80], [145, 20]
    ], true);
    var truckA = makeTruck(0x284e74, M.container, '皖A·6281'); g.add(truckA);
    W.anim(function (t) { follow(ring, truckA, (t * 0.0125) % 1); });
    var truckB = makeTruck(0x6c482b, M.container3, '皖B·7735'); g.add(truckB);
    W.anim(function (t) { follow(ring, truckB, (1.5 - (t * 0.0125) % 1) % 1); });

    var docked = [
      { x: -36, color: 0x9c3b32, mat: M.container2, plate: '皖A·3041' },
      { x: 12, color: 0x2b5d47, mat: M.container3, plate: '皖A·1178' }
    ];
    docked.forEach(function (d, i) {
      var tr = makeTruck(d.color, d.mat, d.plate);
      tr.position.set(d.x, 0, 63.5);
      tr.rotation.y = -Math.PI / 2;
      g.add(tr);
      var ramp = W.box(2.6, 0.1, 2.8, M.steel, d.x, 1.15, 50.4, g, true, true);
      ramp.rotation.x = -0.18;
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
    var dockedC = makeTruck(0x4b5661, M.container2, '皖C·4407');
    dockedC.position.set(60, 0, 63.5);
    dockedC.rotation.y = -Math.PI / 2;
    g.add(dockedC);

    var reversing = makeTruck(0x36455c, M.container, '皖A·9026');
    g.add(reversing);
    W.anim(function (t) {
      var u = (t * 0.035) % 1;
      var z = 82 - Math.min(u, 0.72) / 0.72 * 23.5;
      reversing.position.set(36, 0, z);
      reversing.rotation.y = -Math.PI / 2;
      reversing.visible = u < 0.86;
    });

    var waiting = makeTruck(0x7c8288, M.container2, '皖A·5512');
    waiting.position.set(-110, 0, 60);
    waiting.rotation.y = Math.PI;
    g.add(waiting);

    var patrol = path([[33, -38], [33, -6], [33, 26], [31, 26], [31, -38]], false);
    var forklift = makeForklift(); g.add(forklift);
    W.anim(function (t) {
      var u = (t * 0.017) % 2;
      var uu = u < 1 ? u : 2 - u;
      follow(patrol, forklift, uu);
      forklift.userData.fork.position.y = Math.sin(t * 1.1) * 0.18;
      forklift.userData.beacon.visible = Math.sin(t * 7) > 0;
    });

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

    var walkers = [];
    function spawnWalker(curve, vest, speed, offset) {
      var p = makePerson(vest); g.add(p);
      walkers.push({ obj: p, curve: curve, speed: speed, offset: offset });
      return p;
    }

    /* 人员管理联动演示：刷卡 → 鉴权 → 自动开门 → 闸机放行 → 考勤登记 → 复位 */
    (function buildAccessDemo() {
      var worker = makePerson(0xdca822);
      g.add(worker);
      var card = W.box(0.14, 0.19, 0.02, M.white, 0.28, 1.32, -0.28, worker, false, false);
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
          worker.rotation.y = Math.PI;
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

        if (stage === 0) {
          worker.position.z = 54 - ease * 3.8;
          legs(Math.sin(t * 8) * 0.9);
          worker.userData.arms[1].rotation.x = 0;
        } else if (stage === 1 || stage === 2) {
          worker.position.z = 50.2;
          worker.userData.arms[1].rotation.x = -1.15 * Math.min(1, u * 2);
          worker.userData.legs[0].rotation.x = worker.userData.legs[1].rotation.x = 0;
          card.position.set(0.28, 1.48, -0.36);
        } else if (stage === 3) {
          open = ease;
          worker.position.z = 50.2;
          worker.userData.arms[1].rotation.x = 0;
        } else if (stage === 4) {
          open = 1;
          worker.position.z = 50.2 - ease * 11.2;
          legs(Math.sin(t * 8) * 0.9);
          card.position.set(0.28, 1.32, -0.28);
        } else {
          open = stage === 5 ? 1 - ease : 0;
          worker.visible = false;
        }

        // 若触发 R08 疏散应急全开，强制门与闸机全开
        if (S.emergencyOpen) open = 1;
        else if (S.accessLocked) open = 0;

        if (S.autoDoors) {
          S.autoDoors.left.position.x = S.autoDoors.lx - open * 1.25;
          S.autoDoors.right.position.x = S.autoDoors.rx + open * 1.25;
        }
        (S.gateArms || []).forEach(function (a) { a.obj.rotation.y = open * a.side * 1.15; });
        var lit = open > 0.55;
        if (S.doorLight) S.doorLight.material = S.accessLocked ? M.redLed : (lit ? M.greenLed : M.redLed);
        (S.gateLeds || []).forEach(function (l) { l.material = S.accessLocked ? M.redLed : (lit ? M.greenLed : M.redLed); });
      });
    })();

    var dockPath = path([[-30, 44], [-24, 46.5], [-16, 46], [-10, 44.5], [-18, 47], [-30, 44]], true);
    spawnWalker(dockPath, 0xd87434, 0.02, 0.1);
    spawnWalker(dockPath, 0xdca822, 0.02, 0.6);
    var aisles = path([[-8, -6], [-8, -40], [4, -40], [4, -6]], true);
    spawnWalker(aisles, 0x569dc4, 0.012, 0.0);
    var aisle2 = path([[12, -6], [12, -40], [26, -40], [26, -6]], true);
    spawnWalker(aisle2, 0xdca822, 0.014, 0.35);
    var yardPath = path([[50, 96], [0, 96], [-50, 96], [-50, 93], [0, 93], [50, 93]], true);
    spawnWalker(yardPath, 0x355c87, 0.011, 0.2);
    var linePath = path([[-66, -27], [-28, -27]], false);
    spawnWalker(linePath, 0x6ea644, 0.016, 0.0);
    spawnWalker(linePath, 0x6ea644, 0.016, 0.9);
    var qcPath = path([[-60, 8], [-30, 8], [-30, 20], [-60, 20]], true);
    spawnWalker(qcPath, 0x35a4cc, 0.013, 0.2);
    var packPath = path([[-66, 24], [-24, 24]], false);
    spawnWalker(packPath, 0x9b709c, 0.015, 0.5);
    var office1 = path([[42, 16], [66, 16], [66, 24], [42, 24]], true);
    spawnWalker(office1, 0xcfd6dc, 0.012, 0.1);
    var office2 = path([[44, 34], [68, 34], [68, 27], [44, 27]], true);
    spawnWalker(office2, 0xb8c2c9, 0.01, 0.55);
    var sortPath = path([[-30, 40], [10, 40]], false);
    spawnWalker(sortPath, 0xd4763c, 0.017, 0.15);
    spawnWalker(sortPath, 0xd4763c, 0.017, 1.1);
    var marshalPath = path([[8, 50], [16, 50], [16, 52], [8, 52]], true);
    spawnWalker(marshalPath, 0xc9463c, 0.008, 0.3);

    W.anim(function (t) {
      walkers.forEach(function (wk) {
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

    var jacks = [];
    [-20, 24].forEach(function (jx) {
      var j = W.group('液压搬运车', g);
      j.position.set(jx, 0, 45);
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

    g.traverse(function (o) { if (o.isMesh) o.castShadow = false; });
    scene.add(g);
  };
})(WH);
