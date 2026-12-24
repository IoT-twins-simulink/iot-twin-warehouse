/* ============================================================
 * main.js — V6.0 主渲染器、9 机位漫游、软件 WebGL 降档与 Vue 安全折叠
 * ============================================================ */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { WH } from './namespace.js';
import { createPost } from './post.js';

(function () {
  'use strict';
  var T = THREE, W = window.WH, S = W.state;
  var $ = function (id) { return document.getElementById(id); };
  S.dataMode = S.dataMode || 'demo';
  S.hasRealSpark = false;
  S.hasRealData = false;
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------- 9 大机位 + 隐式分区定位别名 ---------------- */
  var VIEWS = [
    { id: 'cut', key: '1', name: '入口总览', sub: 'CUTAWAY · 全景', fpSub: '传送 · RFID 门口',
      pos: [130, 95, 160], target: [0, 4, 4], roof: false, shell: false,
      fpPos: [67.6, 1.7, 55], fpYaw: 0, fpPitch: 0.04 },
    { id: 'aerial', key: '2', name: 'P 生产区', sub: '俯视 · 智能制造', fpSub: '传送 · 产线通道',
      pos: [-92, 50, 4], target: [-47, 2, -27], roof: true, shell: true,
      fpPos: [-47, 1.7, -8], fpYaw: 0, fpPitch: 0.02 },
    { id: 'dock', key: '3', name: 'A 仓储区', sub: '俯视 · 立体货架', fpSub: '传送 · 仓储主通道',
      pos: [52, 44, 16], target: [9, 2, -23], roof: true, shell: true,
      fpPos: [9, 1.7, -2], fpYaw: 0, fpPitch: -0.02 },
    { id: 'racks', key: '4', name: 'B 冷链区', sub: '俯视 · 冷链', fpSub: '传送 · 冷库门口',
      pos: [92, 42, -36], target: [54, 2, -30], roof: false, shell: false,
      fpPos: [32, 1.7, -30], fpYaw: -1.2, fpPitch: -0.02 },
    { id: 'access', key: '5', name: 'D 门禁办公', sub: '俯视 · 人员与办公', fpSub: '传送 · 闸机通道',
      pos: [86, 38, 62], target: [56, 2, 34], roof: false, shell: false,
      fpPos: [67.6, 1.7, 44], fpYaw: 0, fpPitch: -0.03 },
    { id: 'plan', key: '6', name: '空中俯瞰', sub: 'PLAN · 正投影', fpSub: '飞天 · 全景俯瞰',
      pos: [0, 270, 0.01], target: [0, 0, 0], roof: false, shell: false,
      fpPos: [0, 34, 84], fpYaw: 0, fpPitch: -0.52 },
    { id: 'mroom', key: '7', name: 'M 机房', sub: '扩建 · 机房大屏', fpSub: '传送 · 机房数据大屏',
      pos: [66, 28, 44], target: [92, 3, 8], roof: false, shell: false,
      fpPos: [83, 1.9, 12.5], fpYaw: -1.35, fpPitch: -0.02 },
    { id: 'sort', key: '8', name: 'C 分拣物流', sub: '俯视 · 出入库分拣', fpSub: '传送 · 分拣线旁',
      pos: [-58, 42, 68], target: [-24, 2, 38], roof: true, shell: true,
      fpPos: [-24, 1.7, 33], fpYaw: 0, fpPitch: -0.02 },
    { id: 'qc', key: '9', name: 'Q 质检区', sub: '俯视 · 视觉与包装', fpSub: '传送 · 质检工位',
      pos: [-84, 34, 38], target: [-47, 2, 12], roof: false, shell: false,
      fpPos: [-47, 1.7, 2], fpYaw: Math.PI, fpPitch: -0.04 }
  ];

  var VIEW_ALIASES = {
    security: {
      id: 'security', name: 'F 安防消防',
      pos: [76, 24, 20], target: [54, 2, -2], roof: false, shell: false,
      fpPos: [44, 1.7, 7], fpYaw: -0.75, fpPitch: -0.02
    }
  };

  var LAYERS = [
    { id: 'roof', name: '厂房屋顶', key: 'R' },
    { id: 'shell', name: '实体外墙', key: 'G' },
    { id: 'sensors', name: '感知节点', key: 'N' },
    { id: 'flow', name: '数据链路', key: 'K' },
    { id: 'traffic', name: '作业动态', key: 'T' },
    { id: 'labels', name: '热点标签', key: 'L' },
    { id: 'heatmap', name: '温度热力', key: 'V' }
  ];

  var HOTSPOTS = [
    { id: 'H01', pos: [67.6, 2.6, 49.4], tag: '入口 · RFID 125K', title: 'RFID 刷卡通行 / 自动门',
      body: '门口两侧 125K 读卡器持续发射射频场：员工刷卡 → 平台鉴权 → 自动平移门开启 → 闸机摆臂放行 → 考勤大屏登记；门楣灯带由红转绿。异常卡连续 3 次触发 R07 锁定与声光告警。',
      stats: [['读卡器', '2 台'], ['频段', '125K / 14443'], ['联动', '自动门·闸机·电磁锁'], ['规则', 'R07 · P1']] },
    { id: 'H02', pos: [53, 3.4, 41], tag: 'D 区 · 人员管理系统', title: '登记 / 打卡 / 自动开门',
      body: '登记台负责员工上下班与工牌发放，三通道摆臂闸机、人脸识别立柱、考勤屏与装在闸机、门禁位置的 RFID 读写器（132 台 / 33 类）构成完整闭环。',
      stats: [['设备', '132 台 / 33 类'], ['闸机', '3 通道'], ['考勤', '实时登记'], ['定位', '2.4G RTLS']] },
    { id: 'H03', pos: [9, 8.6, -23], tag: 'A 区 · 立体仓储', title: '立体货架 / 货物环境检测',
      body: '7 排 4 层横梁货架，每排端头布设温湿度、CO2、PM2.5、光照、震动、位移等传感节点，顶部排风扇、加湿、空调、照明执行器按规则联动，实时检测货物保存环境状态。',
      stats: [['货架', '7 排 / 4 层'], ['环境检测', '117 台 / 55 类'], ['协议', 'ZigBee · LoRa · NB-IoT'], ['规则', 'R01 · R03']] },
    { id: 'H04', pos: [54, 7.8, -30], tag: 'B 区 · 冷链仓储', title: '冷链 2~8℃ 与库内监测',
      body: '封闭冷库，传感器与执行器全部贴装在内墙：温湿度、热偶、多协议节点采集，空调、加热、加湿、水帘、排风闭环调节，LoRa 远端冗余监测；超温触发 R02 自动关门闭环。',
      stats: [['设定区间', '2 ~ 8 ℃'], ['冗余链路', 'LoRa'], ['闭环联动', '冷库门自动闭合'], ['规则', 'R02 · R11']] },
    { id: 'H05', pos: [54, 4, -2], tag: 'F 区 · 安防与消防', title: '安防联动区',
      body: '烟雾探测器沿室内墙体高位均布，人行门口设红外对射与 RFID 双重检测，货架端头装火焰探测器，配声光告警灯与喷淋。烟 / 火触发后联动声光爆闪、消防喷淋水雾与门禁应急全开。',
      stats: [['设备', '29 台 / 14 类'], ['红外对射', '2 组'], ['告警', '声光 / 喷淋水雾'], ['规则', 'R04 · R05 · R06']] },
    { id: 'H06', pos: [54, 3.4, 25], tag: 'E 区 · 综合办公', title: '办公区 / 调度与人工核验',
      body: '玻璃隔断综合办公区：调度工位、会议区与人工核验台。断网时边缘侧本地规则自治，恢复后补传数据；人员定位与考勤数据实时上屏。',
      stats: [['工位', '8 个'], ['会议区', '1 处'], ['网络平台', '14 台 / 7 类'], ['能力', '断网自治']] },
    { id: 'H07', pos: [-24, 4.2, 38], tag: 'C 区 · 出入库分拣', title: 'RFID 批量盘点通道',
      body: '输送线穿过超高频龙门架，整托货物在行进中完成一物一码复核；扫码枪、串口数码屏与人工辅助工位负责异常件补录。',
      stats: [['输送线', '92 m'], ['频段', 'UHF 18000'], ['辅助', '扫码枪 / 数码屏'], ['方式', '一物一码']] },
    { id: 'H08', pos: [-95, 22, -56], tag: '园区 · 五网融合', title: '园区通信塔',
      body: 'LoRa / NB-IoT / 5G 天线与网关覆盖园区外围及远端冷库。五类无线子网各自双网关冗余，NB-IoT 作为广域备份通道直连云端。',
      stats: [['无线子网', '5 类'], ['广域备份', 'NB-IoT'], ['网关', '主 / 备'], ['塔高', '25 m']] },
    { id: 'H09', pos: [-47, 6, -27], tag: 'P 区 · 智能制造', title: '自动化生产线',
      body: '两条自动化产线：输送带流转、加工工位机台配三色状态灯，6 轴伺服机械臂协同作业；支持检测大屏与规则引擎双向启停联锁。',
      stats: [['产线', '2 条'], ['工位机台', '8 台'], ['检测', '转速/扭矩/震动'], ['物流', 'AGV × 2']] },
    { id: 'H10', pos: [-47, 4, 12], tag: 'Q 区 · 质检包装', title: '质量检测与包装',
      body: '视觉检测龙门与质检台完成外观与尺寸检测，扫码复核一物一码；不良品自动分流，检测数据实时汇入全流程检测大屏，合格率趋势可追溯。',
      stats: [['质检台', '4 个'], ['视觉检测', '2 通道'], ['包装台', '2 个'], ['追溯', '一物一码']] }
  ];
  HOTSPOTS.forEach(function (hs, i) { hs.p = i < 6 ? 1 : 2; });

  var EVENTS = [
    { tag: 'R01', cls: 'ok', text: 'A 区温度 22.4℃，排风扇待机' },
    { tag: 'IN', cls: '', text: '皖A·3041 停靠 D2，开始卸货' },
    { tag: 'RFID', cls: '', text: 'UHF 通道识别托盘 24 件，SKU A-2041' },
    { tag: 'ACC', cls: 'ok', text: '张工 125K 刷卡通行，闸机开启' },
    { tag: 'R11', cls: 'ok', text: 'B 区 4.2℃，冷链闭环正常' },
    { tag: 'OUT', cls: '', text: '皖A·6281 完成出库复核，驶离园区' },
    { tag: 'NET', cls: '', text: '五网网关心跳正常，边缘规则在线' },
    { tag: 'R09', cls: 'warn', text: 'PM2.5 接近阈值，新风预启动' },
    { tag: 'PWR', cls: 'ok', text: '分区计量完成，负载优先级已刷新' },
    { tag: 'CAM', cls: '', text: '8 路视频巡检完成，无异常事件' }
  ];

  var renderer, scene, camera, controls, clock, canvas, sunLight, hemiLight, ambientLight, fillLight;
  var mode = 'fp';
  var fp = {
    yaw: 0, pitch: 0, keys: {}, dragging: false, locked: false,
    lastX: 0, lastY: 0, speed: 14, boost: 2.8,
    minY: 0.35, maxY: 150
  };
  var flight = null, autoOrbit = false;
  var frameCount = 0, lowSamples = 0, basePR = 1;
  var hotEls = [], hudHidden = false, toastTimer = null;
  var isSoftwareGL = false;

  function detectSoftwareWebGL() {
    try {
      var c = document.createElement('canvas');
      var gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (!gl) return false;
      var ext = gl.getExtension('WEBGL_debug_renderer_info');
      var info = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
      var lc = gl.getExtension('WEBGL_lose_context');
      if (lc) lc.loseContext();
      return /swiftshader|llvmpipe|software|mesa offscreen|microsoft basic render/i.test(info);
    } catch (e) {
      return false;
    }
  }

  var post = null;
  function draw() { if (post) post.render(0.016); else renderer.render(scene, camera); }

  function initRenderer() {
    canvas = $('scene');
    isSoftwareGL = detectSoftwareWebGL();
    renderer = new T.WebGLRenderer({ canvas: canvas, antialias: !isSoftwareGL, powerPreference: 'high-performance' });
    basePR = isSoftwareGL ? 0.65 : (window.innerWidth < 780 ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setPixelRatio(basePR);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = isSoftwareGL ? T.BasicShadowMap : T.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;

    scene = new T.Scene();
    W.SCENE = scene;
    scene.fog = new T.Fog(0xb6cad8, 360, 1180);

    camera = new T.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.12, 2400);
    camera.rotation.order = 'YXZ';
    W.CAMERA = camera;
    camera.position.set(0, 1.7, 27);

    controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.maxPolarAngle = Math.PI * 0.487;
    controls.minDistance = 10;
    controls.maxDistance = 760;
    controls.screenSpacePanning = false;
    controls.target.set(0, 4, 2);
    controls.enabled = false;
    controls.addEventListener('start', function () { flight = null; });

    ambientLight = new T.AmbientLight(0xb9d1e4, 0.22);
    scene.add(ambientLight);
    hemiLight = new T.HemisphereLight(0xc2ddf2, 0x4b544c, 0.56);
    scene.add(hemiLight);
    fillLight = new T.DirectionalLight(0xb8d7ef, 0.34);
    fillLight.position.set(120, 60, -90);
    scene.add(fillLight);

    sunLight = new T.DirectionalLight(0xfff3de, 1.55);
    sunLight.position.set(-110, 155, 95);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(isSoftwareGL ? 512 : 3072, isSoftwareGL ? 512 : 3072);
    var sc = sunLight.shadow.camera;
    sc.left = -195; sc.right = 195; sc.top = 195; sc.bottom = -195;
    sc.near = 1; sc.far = 720;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);
    scene.add(sunLight.target);

    if (W.LIGHT && W.LIGHT.init) {
      W.LIGHT.init(renderer, scene, sunLight, hemiLight, ambientLight, fillLight, isSoftwareGL);
    }

    try {
      post = createPost(renderer, scene, camera, { soft: isSoftwareGL });
      var _sp = W.LIGHT && W.LIGHT.setPreset;
      if (_sp) {
        W.LIGHT.setPreset = function (name) {
          var r = _sp.apply(this, arguments);
          post.setNight(name === 'night' ? 1 : name === 'dusk' ? 0.5 : 0);
          return r;
        };
      }
    } catch (e) { console.warn('post disabled', e); post = null; }

    clock = new T.Clock();
  }

  function applyRotation() {
    camera.rotation.order = 'YXZ';
    W.CAMERA = camera;
    camera.rotation.set(fp.pitch, fp.yaw, 0);
  }
  function look(dx, dy) {
    fp.yaw -= dx * 0.0023;
    fp.pitch = Math.max(-1.45, Math.min(1.45, fp.pitch - dy * 0.0023));
  }
  function updateFP(dt) {
    var k = fp.keys;
    var f = (k.w ? 1 : 0) - (k.s ? 1 : 0);
    var r = (k.d ? 1 : 0) - (k.a ? 1 : 0);
    var v = ((k.e || k[' ']) ? 1 : 0) - ((k.q || k.c || k.shift) ? 1 : 0);
    if (f || r || v) {
      var inv = 1 / Math.sqrt(f * f + r * r + v * v);
      var sp = fp.speed * (k.control ? fp.boost : 1) * dt * inv;
      var sy = Math.sin(fp.yaw), cy = Math.cos(fp.yaw);
      camera.position.x += (-sy * f + cy * r) * sp;
      camera.position.z += (-cy * f - sy * r) * sp;
      camera.position.y += v * sp;
      camera.position.y = Math.max(fp.minY, Math.min(fp.maxY, camera.position.y));
      camera.position.x = Math.max(-255, Math.min(255, camera.position.x));
      camera.position.z = Math.max(-210, Math.min(210, camera.position.z));
    }
    applyRotation();
  }

  function setMode(next, force) {
    if (next === mode && !force) return;
    mode = next;
    $('modeFp').classList.toggle('active', mode === 'fp');
    $('modeGod').classList.toggle('active', mode === 'god');
    $('modeFp').setAttribute('aria-pressed', mode === 'fp' ? 'true' : 'false');
    $('modeGod').setAttribute('aria-pressed', mode === 'god' ? 'true' : 'false');
    document.body.classList.toggle('fp-mode', mode === 'fp');
    $('brandMode').textContent = mode === 'fp' ? '· 第一人称' : '· 上帝视角';

    if (mode === 'god') {
      controls.enabled = true;
      if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
      var dir = new T.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      controls.target.copy(camera.position).addScaledVector(dir, 22);
      controls.update();
      flight = null;
    } else {
      controls.enabled = false;
      var eu = new T.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
      fp.yaw = eu.y; fp.pitch = eu.x;
      applyRotation();
      autoOrbit = false;
      $('btnOrbit').setAttribute('aria-pressed', 'false');
      flight = null;
    }
    camera.fov = mode === 'fp' ? 65 : 45;
    camera.updateProjectionMatrix();
    updateViewButtons();
    updateControlHint();
  }

  function applyLayers() {
    var L = S.layers;
    if (S.roofGroup) S.roofGroup.visible = L.roof;
    S.shellMats.forEach(function (m) {
      m.transparent = !L.shell;
      m.opacity = L.shell ? 1 : 0.26;
      m.depthWrite = !!L.shell;
      m.needsUpdate = true;
    });
    if (S.sensorGroup) S.sensorGroup.visible = L.sensors;
    if (S.flowGroup) S.flowGroup.visible = L.flow;
    if (S.trafficGroup) S.trafficGroup.visible = L.traffic;
    if (S.heatmapGroup) S.heatmapGroup.visible = !!L.heatmap;
    hotEls.forEach(function (e) { e.classList.toggle('hidden', !L.labels || e.dataset.projHidden === '1'); });
    if (renderer) renderer.shadowMap.needsUpdate = true;
  }

  function selectView(v, instant) {
    if (typeof v === 'string') {
      v = VIEWS.find(function (x) { return x.id === v; }) || VIEW_ALIASES[v];
    }
    if (!v) return;
    document.querySelectorAll('.view-btn').forEach(function (b) {
      var on = b.dataset.id === v.id;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    S.layers.roof = v.roof;
    S.layers.shell = v.shell;
    syncLayerButtons();
    applyLayers();
    autoOrbit = false;
    $('btnOrbit').setAttribute('aria-pressed', 'false');

    if (mode === 'fp') {
      camera.position.set(v.fpPos[0], v.fpPos[1], v.fpPos[2]);
      fp.yaw = v.fpYaw || 0; fp.pitch = v.fpPitch || 0;
      applyRotation();
      flight = null;
    } else {
      var to = new T.Vector3(v.pos[0], v.pos[1], v.pos[2]);
      var toT = new T.Vector3(v.target[0], v.target[1], v.target[2]);
      if (instant || reduceMotion) {
        camera.position.copy(to); controls.target.copy(toT); controls.update(); flight = null;
      } else {
        flight = {
          from: camera.position.clone(), to: to,
          fromT: controls.target.clone(), toT: toT,
          start: performance.now(), dur: 1200
        };
      }
    }
  }

  /* 精确飞向并聚焦任意 3D 目标点 */
  function focusPoint(x, y, z) {
    if (S.layers.roof) {
      S.layers.roof = false;
      S.layers.shell = false;
      syncLayerButtons();
      applyLayers();
    }
    if (mode === 'god') {
      var to = new T.Vector3(x + 14, Math.max(y + 11, 12), z + 16);
      var toT = new T.Vector3(x, y, z);
      flight = {
        from: camera.position.clone(), to: to,
        fromT: controls.target.clone(), toT: toT,
        start: performance.now(), dur: 950
      };
    } else {
      var ex = x + 4.5, ey = Math.max(y + 1.0, 2.2), ez = z + 4.5;
      camera.position.set(ex, ey, ez);
      var dx = x - ex, dy = y - ey, dz = z - ez;
      fp.pitch = Math.atan2(dy, Math.hypot(dx, dz));
      fp.yaw = Math.atan2(-dx, -dz);
      applyRotation();
    }
  }

  function buildViewList() {
    var box = $('viewlist');
    VIEWS.forEach(function (v) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'view-btn'; b.dataset.id = v.id;
      b.setAttribute('aria-pressed', 'false');
      b.innerHTML = '<span class="vk">' + v.key + '</span>' +
        '<span><span class="vn">' + v.name + '</span><span class="vs">' + v.fpSub + '</span></span>' +
        '<span class="arrow">›</span>';
      b.title = v.name + ' · ' + v.fpSub + ' / ' + v.sub;
      b.addEventListener('click', function () { selectView(v); });
      box.appendChild(b);
    });
  }
  function updateViewButtons() {
    document.querySelectorAll('.view-btn').forEach(function (b) {
      var v = VIEWS.filter(function (x) { return x.id === b.dataset.id; })[0];
      if (v) b.querySelector('.vs').textContent = mode === 'fp' ? v.fpSub : v.sub;
    });
  }
  function buildLayerList() {
    var box = $('layerlist');
    LAYERS.forEach(function (l) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'layer-btn'; b.dataset.id = l.id;
      b.innerHTML = '<span class="box"></span><span>' + l.name + '</span>';
      b.title = '快捷键 ' + l.key;
      b.addEventListener('click', function () {
        S.layers[l.id] = !S.layers[l.id];
        if (l.id === 'roof' || l.id === 'shell') {
          document.querySelectorAll('.view-btn').forEach(function (x) { x.classList.remove('active'); });
        }
        if (l.id === 'heatmap' && S.layers.heatmap && W.refreshHeatmap) W.refreshHeatmap();
        syncLayerButtons(); applyLayers();
      });
      box.appendChild(b);
    });
  }
  function syncLayerButtons() {
    document.querySelectorAll('.layer-btn').forEach(function (b) {
      var on = !!S.layers[b.dataset.id];
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function updateControlHint() {
    $('controlHint').textContent = mode === 'fp'
      ? 'WASD 移动 · E/空格上升 · Q/C/Shift 下降 · Ctrl 加速 · 拖拽转头 · 滚轮调速 ' + fp.speed.toFixed(0) + ' m/s'
      : '左键旋转 · 右键平移 · 滚轮缩放 · 点击热点标签查看详情';
  }

  function buildHotspots() {
    var box = $('hotspots');
    HOTSPOTS.forEach(function (h) {
      h.pos3 = new T.Vector3(h.pos[0], h.pos[1], h.pos[2]);
      var el = document.createElement('button');
      el.type = 'button'; el.className = 'hotspot';
      el.innerHTML = '<span class="hs-id">' + h.id + '</span><span class="hs-name">' + h.title + '</span>';
      el.setAttribute('aria-label', '查看 ' + h.title + ' 详情');
      el.addEventListener('click', function () { showInfo(h); });
      box.appendChild(el);
      hotEls.push(el); h.el = el;
    });
    $('infoClose').addEventListener('click', function () { $('infocard').hidden = true; });
  }
  function showInfo(h) {
    $('infoTag').textContent = h.tag;
    $('infoTitle').textContent = h.title;
    $('infoBody').textContent = h.body;
    $('infoStats').innerHTML = h.stats.map(function (s) {
      return '<div><span>' + s[0] + '</span><b>' + s[1] + '</b></div>';
    }).join('');
    $('infocard').hidden = false;
  }
  function projectHotspots() {
    if (!HOTSPOTS[0].pos3) return;
    var w = window.innerWidth, h = window.innerHeight, placed = [];
    HOTSPOTS.slice().sort(function (a, b) { return a.p - b.p; }).forEach(function (hs) {
      var v = hs.pos3.clone().project(camera);
      var d = camera.position.distanceTo(hs.pos3);
      var x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
      var visible = S.layers.labels && v.z > -1 && v.z < 1 &&
        Math.abs(v.x) < 1.02 && Math.abs(v.y) < 1.02 && d < (hs.p === 1 ? 380 : 125) &&
        x > 12 && x < w - 205 && y > 56 && y < h - 70;
      if (visible) {
        var clash = placed.some(function (p) { return Math.abs(p.x - x) < 148 && Math.abs(p.y - y) < 26; });
        if (clash) visible = false; else placed.push({ x: x, y: y });
      }
      hs.el.dataset.projHidden = visible ? '0' : '1';
      hs.el.classList.toggle('hidden', !visible);
      if (visible) hs.el.style.transform = 'translate3d(' + (x + 21).toFixed(1) + 'px,' + (y - 15).toFixed(1) + 'px,0)';
    });
  }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function tickClock() {
    var d = new Date();
    var el = $('clock');
    if (el) el.textContent = pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }
  function drawSpark(shift) {
    if (S.hasRealSpark) return;
    var a = [], b = [];
    for (var i = 0; i <= 28; i++) {
      var t = (i + shift) * 0.34;
      a.push(30 + Math.sin(t) * 9 + Math.sin(t * 0.41) * 6 + Math.sin(t * 2.1) * 2.2);
      b.push(46 + Math.cos(t * 0.8) * 7 + Math.sin(t * 1.7) * 2.4);
    }
    function dPath(arr) {
      return arr.map(function (v, i) {
        return (i ? 'L' : 'M') + (i / 28 * 252).toFixed(1) + ' ' + (72 - v).toFixed(1);
      }).join(' ');
    }
    if ($('sparkLine')) $('sparkLine').setAttribute('d', dPath(a));
    if ($('sparkLine2')) $('sparkLine2').setAttribute('d', dPath(b));
    if ($('sparkFill')) $('sparkFill').setAttribute('d', dPath(a) + ' L252 72 L0 72 Z');
  }

  var evIndex = 0;
  function pushEvent(tag, text, cls) {
    if (tag === undefined) {
      if (S.dataMode === 'live' || S.hasRealData) return;
      var e = EVENTS[evIndex % EVENTS.length]; evIndex++;
      tag = e.tag; text = e.text; cls = e.cls;
    }
    var box = $('events');
    if (!box) return;
    var d = new Date();
    var li = document.createElement('li');
    li.className = cls || '';
    li.innerHTML = '<time>' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) +
      '</time><span><span class="ev-tag">[' + tag + ']</span>' + text + '</span>';
    box.insertBefore(li, box.firstChild);
    while (box.children.length > 5) box.removeChild(box.lastChild);
  }
  function updateTelemetry() {
    if (S.dataMode === 'live' || S.hasRealData) return;
    if ($('kpiOnline')) $('kpiOnline').textContent = 303 + (Math.random() > 0.18 ? 1 : 0);
    if ($('kpiJobs')) $('kpiJobs').textContent = (1284 + Math.floor((Date.now() / 1000 / 7) % 90)).toLocaleString('en-US');
    if ($('envA')) $('envA').textContent = (22.1 + Math.random() * 0.7).toFixed(1) + ' ℃';
    if ($('envB')) $('envB').textContent = (3.9 + Math.random() * 0.6).toFixed(1) + ' ℃';
    if ($('envH')) $('envH').textContent = (52 + Math.floor(Math.random() * 6)) + ' %';
    if ($('envP')) $('envP').textContent = (24 + Math.floor(Math.random() * 12)) + ' μg/m³';
    if (W.refreshDynamicScreens) W.refreshDynamicScreens();
  }

  function setDataMode(m) {
    S.dataMode = (m === 'live' || m === 'mixed') ? m : 'demo';
    S.hasRealSpark = false;
    S.hasRealData = false;
    document.body.dataset.dataMode = S.dataMode;
    toast(S.dataMode === 'live' ? '实时数据模式：模拟数据已静默'
      : S.dataMode === 'mixed' ? '混合模式：模拟 + 真实数据'
      : '演示模式：使用内置模拟数据');
  }

  function setSparkSeries(points) {
    if (!points || points.length < 2) return;
    var vals = [];
    points.forEach(function (p) {
      var v = typeof p === 'number' ? p : (p && typeof p.value === 'number' ? p.value : NaN);
      if (isFinite(v)) vals.push(v);
    });
    if (vals.length < 2) return;
    S.hasRealSpark = true;
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    if (max - min < 1e-6) max = min + 1;
    var padY = 6, W2 = 252, H2 = 72;
    var d = vals.map(function (v, i) {
      var x = i / (vals.length - 1) * W2;
      var y = H2 - padY - (v - min) / (max - min) * (H2 - padY * 2);
      return (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
    }).join(' ');
    var line = $('sparkLine'), fill = $('sparkFill'), line2 = $('sparkLine2');
    if (line) line.setAttribute('d', d);
    if (fill) fill.setAttribute('d', d + ' L252 72 L0 72 Z');
    if (line2) line2.setAttribute('d', '');
  }

  function toast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  function requestShot() {
    toast('正在生成截图…');
    draw();
    var src = renderer.domElement;
    var c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    var d = new Date();
    var stamp = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '_' +
      pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
    try {
      var a = document.createElement('a');
      a.href = c.toDataURL('image/png');
      a.download = '智慧数字工厂_' + stamp + '.png';
      document.body.appendChild(a); a.click(); a.remove();
      toast('截图已保存（无水印）');
    } catch (err) {
      toast('截图失败：' + err.message);
    }
  }

  function toggleFullscreen() {
    var el = document.documentElement;
    if (!document.fullscreenElement) {
      var req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (req) req.call(el);
      if (mode === 'fp' && canvas.requestPointerLock) {
        try { canvas.requestPointerLock(); } catch (e) {}
      }
    } else {
      var exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) exit.call(document);
      if (document.exitPointerLock) document.exitPointerLock();
    }
  }
  function onFullscreenChange() {
    var on = !!document.fullscreenElement;
    document.body.classList.toggle('immersive', on);
    hudHidden = on;
    document.body.classList.toggle('hud-hidden', on);
    updateHudButton();
    if (on) {
      var tip = $('immersiveTip');
      tip.classList.add('show');
      setTimeout(function () { tip.classList.remove('show'); }, 4200);
    }
  }
  function toggleHud() {
    hudHidden = !hudHidden;
    document.body.classList.toggle('hud-hidden', hudHidden);
    updateHudButton();
    toast(hudHidden ? '界面已隐藏 · 按 H 恢复' : '界面已恢复');
  }
  function updateHudButton() {
    $('btnHud').textContent = hudHidden ? '显示界面' : '隐藏界面';
    $('btnHud').setAttribute('aria-pressed', hudHidden ? 'true' : 'false');
  }
  function toggleLock() {
    if (mode !== 'fp') setMode('fp');
    if (document.pointerLockElement) {
      if (document.exitPointerLock) document.exitPointerLock();
    } else if (canvas.requestPointerLock) {
      canvas.requestPointerLock();
    }
  }

  var QUALITY = {
    high:     { pr: 1.75, shadow: 3072, label: '高' },
    balanced: { pr: 1.30, shadow: 2048, label: '均衡' },
    eco:      { pr: 1.00, shadow: 512, label: '省电' }
  };
  var quality = 'high';
  function applyQuality(q, silent) {
    if (!QUALITY[q]) return;
    quality = q;
    var cfg = QUALITY[q];
    basePR = (isSoftwareGL && q === 'eco') ? 0.65 : Math.min(window.devicePixelRatio || 1, cfg.pr);
    renderer.setPixelRatio(basePR);
    sunLight.shadow.mapSize.set(cfg.shadow, cfg.shadow);
    if (sunLight.shadow.map) { sunLight.shadow.map.dispose(); sunLight.shadow.map = null; }
    renderer.shadowMap.needsUpdate = true;
    onResize();
    document.querySelectorAll('.q-btn').forEach(function (b) {
      var on = b.dataset.q === q;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (!silent) toast('画质已切换：' + cfg.label + ' · ' + cfg.shadow + '² 阴影 / ' + basePR.toFixed(2) + '× 像素');
  }

  function bindAccessEvents() {
    W.bus.on('access:scan', function (p) {
      pushEvent('RFID', '读取 125K 工牌 ' + p.name + ' · 平台鉴权中', '');
    });
    W.bus.on('access:granted', function (p) {
      pushEvent('ACC', p.name + ' 刷卡通行 · 自动门开启 / 闸机放行 / 考勤登记', 'ok');
      var kpiJobs = $('kpiJobs');
      if (kpiJobs) {
        var n = parseInt((kpiJobs.textContent || '0').replace(/,/g, ''), 10) || 0;
        kpiJobs.textContent = (n + 1).toLocaleString('en-US');
      }
      toast('门禁联动：' + p.name + ' 已通行');
    });
    W.bus.on('access:closed', function () {
      pushEvent('DOOR', '门禁复位 · 电磁锁闭合、灯带转红', '');
    });
  }

  /* Vue 安全折叠：若模板内已显式提供 .pbody，不再移动 DOM 节点以免破坏 Vue VDOM patch */
  function initPanelToggles() {
    var blocks = document.querySelectorAll('.pblock');
    Array.prototype.forEach.call(blocks, function (block, i) {
      var h2 = block.querySelector('h2');
      if (!h2 || h2.querySelector('.p-toggle')) return;
      var existingBody = block.querySelector(':scope > .pbody');
      if (!existingBody) {
        var nodes = [];
        for (var n = h2.nextSibling; n; n = n.nextSibling) nodes.push(n);
        if (!nodes.length) return;
        var body = document.createElement('div');
        body.className = 'pbody';
        nodes.forEach(function (node) { body.appendChild(node); });
        block.appendChild(body);
      }

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'p-toggle';
      btn.title = '收起 / 展开本面板';
      btn.innerHTML = '<svg viewBox="0 0 10 6" fill="none" aria-hidden="true">' +
        '<path d="M1 1l4 4 4-4" stroke="currentColor" stroke-width="1.4" ' +
        'stroke-linecap="round" stroke-linejoin="round"/></svg>';
      h2.appendChild(btn);

      var key = 'wb.panel.' + i;
      var saved = null;
      try { saved = window.localStorage.getItem(key); } catch (e) {}
      setCollapsed(saved === '0');

      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        setCollapsed(!block.classList.contains('collapsed'));
      });
      h2.addEventListener('dblclick', function () {
        setCollapsed(!block.classList.contains('collapsed'));
      });
      h2.addEventListener('click', function () {
        if (block.classList.contains('collapsed')) setCollapsed(false);
      });

      function setCollapsed(collapsed) {
        block.classList.toggle('collapsed', collapsed);
        btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        btn.setAttribute('aria-label', (h2.textContent || '面板').trim() + (collapsed ? ' 展开' : ' 收起'));
        try { window.localStorage.setItem(key, collapsed ? '0' : '1'); } catch (e) {}
      }
    });
  }

  var MOVE_KEYS = { w: 1, a: 1, s: 1, d: 1, q: 1, e: 1, c: 1, ' ': 1, shift: 1, control: 1 };
  function bindUI() {
    $('modeFp').addEventListener('click', function () { setMode('fp'); });
    $('modeGod').addEventListener('click', function () { setMode('god'); });

    $('btnShot').addEventListener('click', requestShot);
    $('topShot').addEventListener('click', requestShot);
    $('btnFull').addEventListener('click', toggleFullscreen);
    $('topFull').addEventListener('click', toggleFullscreen);
    $('btnHud').addEventListener('click', toggleHud);
    $('btnLock').addEventListener('click', toggleLock);

    $('btnPause').addEventListener('click', function () {
      S.paused = !S.paused;
      this.setAttribute('aria-pressed', S.paused ? 'true' : 'false');
      this.innerHTML = (S.paused ? '恢复作业' : '暂停作业') + ' <kbd>X</kbd>';
    });
    $('btnOrbit').addEventListener('click', function () {
      if (mode !== 'god') setMode('god');
      autoOrbit = !autoOrbit;
      this.setAttribute('aria-pressed', autoOrbit ? 'true' : 'false');
    });
    document.querySelectorAll('.q-btn').forEach(function (b) {
      b.addEventListener('click', function () { applyQuality(b.dataset.q); });
    });

    canvas.addEventListener('mousedown', function (e) {
      if (mode !== 'fp' || e.button !== 0 || fp.locked) return;
      fp.dragging = true; fp.lastX = e.clientX; fp.lastY = e.clientY;
    });
    window.addEventListener('mousemove', function (e) {
      if (mode !== 'fp') return;
      if (fp.locked) look(e.movementX || 0, e.movementY || 0);
      else if (fp.dragging) {
        look(e.clientX - fp.lastX, e.clientY - fp.lastY);
        fp.lastX = e.clientX; fp.lastY = e.clientY;
      }
    });
    window.addEventListener('mouseup', function () { fp.dragging = false; });
    document.addEventListener('pointerlockchange', function () {
      fp.locked = document.pointerLockElement === canvas;
      $('btnLock').textContent = fp.locked ? '释放鼠标' : '锁定鼠标';
      $('btnLock').setAttribute('aria-pressed', fp.locked ? 'true' : 'false');
    });
    canvas.addEventListener('wheel', function (e) {
      if (mode !== 'fp') return;
      e.preventDefault();
      fp.speed = Math.max(4, Math.min(48, fp.speed * (e.deltaY > 0 ? 0.88 : 1.14)));
      updateControlHint();
    }, { passive: false });

    document.querySelectorAll('.dpad button').forEach(function (b) {
      var k = b.dataset.k;
      b.addEventListener('pointerdown', function (e) {
        e.preventDefault(); fp.keys[k] = true; b.classList.add('on');
      });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) {
        b.addEventListener(ev, function () { fp.keys[k] = false; b.classList.remove('on'); });
      });
    });

    document.addEventListener('keydown', function (e) {
      if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      var k = e.key.toLowerCase();
      if (MOVE_KEYS[k]) {
        fp.keys[k] = true;
        if (k === ' ') e.preventDefault();
        return;
      }
      var v = VIEWS.filter(function (x) { return x.key === k; })[0];
      if (v) { selectView(v); return; }
      if (k === 'p') { requestShot(); return; }
      if (k === 'f') { toggleFullscreen(); return; }
      if (k === 'h') { toggleHud(); return; }
      if (k === 'm') { setMode(mode === 'fp' ? 'god' : 'fp'); return; }
      if (k === 'x') { $('btnPause').click(); return; }
      if (k === 'escape') {
        $('infocard').hidden = true;
        if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen();
        return;
      }
      var layer = LAYERS.filter(function (x) { return x.key.toLowerCase() === k; })[0];
      if (layer) {
        document.querySelectorAll('.layer-btn').forEach(function (b) {
          if (b.dataset.id === layer.id) b.click();
        });
      }
    });
    document.addEventListener('keyup', function (e) { fp.keys[e.key.toLowerCase()] = false; });
    window.addEventListener('blur', function () { fp.keys = {}; fp.dragging = false; });
    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('resize', onResize);
  }
  function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    if (post) post.setSize(window.innerWidth, window.innerHeight);
  }

  var fpsMark = 0, animStarted = false;
  function scheduleNextFrame() {
    if (isSoftwareGL) {
      setTimeout(function () { requestAnimationFrame(animate); }, 120);
    } else {
      requestAnimationFrame(animate);
    }
  }
  function animate() {
    var dt = Math.min(clock.getDelta(), 0.06);
    var now = performance.now();
    if (!fpsMark) fpsMark = now;

    if (mode === 'fp') {
      updateFP(dt);
    } else {
      if (flight) {
        var u = Math.min(1, (now - flight.start) / flight.dur), e = 1 - Math.pow(1 - u, 3);
        camera.position.lerpVectors(flight.from, flight.to, e);
        controls.target.lerpVectors(flight.fromT, flight.toT, e);
        if (u >= 1) flight = null;
      } else if (autoOrbit && !reduceMotion) {
        var off = camera.position.clone().sub(controls.target);
        off.applyAxisAngle(new T.Vector3(0, 1, 0), dt * 0.055);
        camera.position.copy(controls.target).add(off);
      }
      controls.update();
    }

    if (!S.paused) {
      S.time += dt;
      for (var i = 0; i < S.animators.length; i++) S.animators[i](S.time, dt);
    }

    projectHotspots();
    draw();

    frameCount++;
    var elapsed = now - fpsMark;
    if (elapsed > 1000) {
      var fps = frameCount * 1000 / elapsed;
      if ($('fps')) $('fps').textContent = Math.round(fps) + ' FPS';
      if ($('draw')) $('draw').textContent = renderer.info.render.calls + ' DRAW';
      if (frameCount >= 30 && fps < 26) lowSamples++;
      else lowSamples = 0;
      if (lowSamples >= 3 && quality !== 'eco') {
        applyQuality(quality === 'high' ? 'balanced' : 'eco', true);
        toast('帧率偏低 · 已自动切换到「' + QUALITY[quality].label + '」画质');
        lowSamples = 0;
      }
      frameCount = 0; fpsMark = now;
    }
    scheduleNextFrame();
  }

  function boot() {
    try { initRenderer(); }
    catch (err) {
      $('loadingStep').textContent = 'WebGL 初始化失败：' + err.message;
      console.error(err); return;
    }
    buildViewList();
    buildLayerList();
    bindUI();
    initPanelToggles();
    bindAccessEvents();
    syncLayerButtons();

    var steps = [
      ['正在搭建厂区道路与厂房外壳…', function () { W.buildEnvironment(scene); }],
      ['正在布置货架、产线与库内分区…', function () { W.buildInterior(scene); }],
      ['正在部署货运车辆与作业人员…', function () { W.buildEntities(scene); }],
      ['正在接入感知节点与数据链路…', function () {
        buildHotspots();
        applyLayers();
        renderer.shadowMap.needsUpdate = true;
        drawSpark(0);
        for (var i = 0; i < 5; i++) pushEvent();
        updateTelemetry(); tickClock();
      }],
      ['正在贴附设备实景图标…', function () {
        W.DEV.applySprites(null, function (n) {
          W.state.spritesApplied = n;
          pushEvent('IMG', '设备实景贴图加载完成 · ' + n + ' 台', 'ok');
        });
      }],
      ['正在扩建机房并点亮数据大屏…', function () {
        W.buildMachineRoom(scene);
        W.DASH.init(scene);
      }],
      ['正在载入自定义部署…', function () {
        W.INSTALL.init(scene);
        pushEvent('DC', '机房数据大屏上线 · 自定义设备安装与联动就绪', 'ok');
      }]
    ];
    var idx = 0;
    function next() {
      if (idx >= steps.length) { finish(); return; }
      var s = steps[idx++];
      $('loadingStep').textContent = s[0];
      setTimeout(function () {
        try { s[1](); } catch (err) {
          console.error('场景构建失败：', err);
          $('loadingStep').textContent = '构建出错：' + err.message;
          return;
        }
        next();
      }, 20);
    }
    function finish() {
      $('loadingStep').textContent = '场景就绪 · 正在校准视角';
      setTimeout(function () {
        var q = new URLSearchParams(location.search);
        var reqQ = q.get('quality');
        var initQuality = (reqQ && QUALITY[reqQ]) ? reqQ : (isSoftwareGL ? 'eco' : 'high');
        applyQuality(initQuality, true);
        if (W.REAL) W.REAL.load(renderer, scene);

        var startView = VIEWS.filter(function (v) { return v.id === q.get('view'); })[0] || VIEWS[0];
        setMode(q.get('mode') === 'god' ? 'god' : 'fp', true);
        selectView(startView, true);

        var lightParam = q.get('light');
        if (W.LIGHT) W.LIGHT.setPreset(lightParam || 'day');

        if (q.get('eye')) {
          var ev = q.get('eye').split(',').map(Number);
          var av = (q.get('at') || '').split(',').map(Number);
          if (ev.length === 3 && ev.every(isFinite)) {
            camera.position.set(ev[0], ev[1], ev[2]);
            if (av.length === 3 && av.every(isFinite)) {
              var ddx = av[0] - ev[0], ddy = av[1] - ev[1], ddz = av[2] - ev[2];
              if (mode === 'god') {
                controls.target.set(av[0], av[1], av[2]); controls.update(); flight = null;
              } else {
                fp.pitch = Math.atan2(ddy, Math.hypot(ddx, ddz));
                fp.yaw = Math.atan2(-ddx, -ddz);
                applyRotation();
              }
            }
          }
        }

        draw();
        $('loading').classList.add('done');
        document.querySelectorAll('.reveal').forEach(function (el, i) {
          setTimeout(function () { el.classList.add('in'); }, 40 + i * 60);
        });
        setTimeout(function () {
          $('loading').style.display = 'none';
          document.querySelectorAll('.reveal').forEach(function (el) { el.style.opacity = '1'; });
        }, 650);

        if (reduceMotion) {
          S.paused = true;
          $('btnPause').setAttribute('aria-pressed', 'true');
          $('btnPause').textContent = '恢复作业';
          $('motionHint').textContent = '已按系统「减少动效」偏好暂停作业动画，可手动恢复。';
        }
        setInterval(tickClock, 1000);
        setInterval(function () { pushEvent(); updateTelemetry(); }, 3400);
        setInterval(function () { drawSpark(Math.floor(Date.now() / 3400) % 28); }, 4200);

        if (!animStarted) {
          animStarted = true;
          animate();
        }
      }, 120);
    }
    next();
  }

  W.VIEWS = VIEWS;
  W.VIEW_ALIASES = VIEW_ALIASES;
  W.selectView = selectView;
  W.focusPoint = focusPoint;
  W.setMode = setMode;
  W.toast = toast;
  W.applyQuality = applyQuality;
  W.setDataMode = setDataMode;
  W.setSparkSeries = setSparkSeries;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 50); });
  } else {
    setTimeout(boot, 50);
  }
})();
