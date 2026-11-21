/* ============================================================
 * ES Module 化改造：保留原 IIFE 结构，THREE / WH 命名空间改为显式 import。
 * 依赖顺序由 src/engine/start.js 统一保证。
 * ============================================================ */
import * as THREE from 'three';
import { WH } from './namespace.js';
/* ============================================================
 * installer.js — 自定义设备安装
 *  · 左侧「设备库」按模块/关键词挑设备
 *  · 点击场景（地面 / 墙面）安装，R 旋转，Esc 取消，右键拆除
 *  · 安装结果写入 localStorage，并驱动机房数据大屏
 * ============================================================ */
(function (W) {
  'use strict';
  var T = THREE;
  var KEY = 'wb.install.v1';
  var DEV_W = 0.30, DEV_H = 0.36, DEV_D = 0.12;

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

  /* ---------------- 表面定义：地面 + 厂房/机房墙面 ---------------- */
  function surfaces() {
    var A = W.ANNEX || { x0: 50, x1: 70, z0: -4, z1: 16, floorY: 0.37 };
    return [
      { kind: 'floor', y: 0.03, x0: -49, x1: 49, z0: -31, z1: 31 },
      { kind: 'floor', y: A.floorY + 0.03, x0: A.x0 + 0.8, x1: A.x1 - 0.8, z0: A.z0 + 0.8, z1: A.z1 - 0.8 },
      { kind: 'wallX', x: -49.6, nx: 1, z0: -31, z1: 31, y0: 0.3, y1: 12 },
      { kind: 'wallZ', z: -31.6, nz: 1, x0: -49, x1: 49, y0: 0.3, y1: 12 },
      { kind: 'wallZ', z: 31.6, nz: -1, x0: -49, x1: 49, y0: 0.3, y1: 12 },
      { kind: 'wallX', x: 49.6, nx: -1, z0: -31, z1: 3.6, y0: 0.3, y1: 12 },
      { kind: 'wallX', x: 49.6, nx: -1, z0: 9.4, z1: 31, y0: 0.3, y1: 12 },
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

  /* ---------------- 安装 / 拆除 ---------------- */
  function makeDevice(rec) {
    var g = W.DEV.create(rec.name, { w: DEV_W, h: DEV_H, d: DEV_D });
    g.position.set(rec.x, rec.y, rec.z);
    g.rotation.y = rec.ry || 0;
    g.userData.installId = rec.id;
    /* 墙面安装：加一块小底板 */
    if (rec.wall) {
      var nx = Math.sin(rec.ry || 0), nz = Math.cos(rec.ry || 0);
      var plate = W.box(DEV_W * 1.15, DEV_H * 1.08, 0.03,
        new T.MeshStandardMaterial({ color: 0x1a2632, roughness: 0.6, metalness: 0.35 }),
        -nx * (DEV_D / 2 + 0.015), DEV_H / 2, -nz * (DEV_D / 2 + 0.015), g, false, false);
      void plate;
    }
    scene.add(g);
    INSTALL.roots.push(g);
    return g;
  }

  function addRecord(rec) {
    INSTALL.devices.push(rec);
    makeDevice(rec);
    save();
    syncCount();
    if (W.DASH) W.DASH.refresh();
  }

  function placeAt(hit) {
    if (!INSTALL.current) return;
    var s = hit.s, p = hit.p;
    var rec = {
      id: 'd' + Date.now().toString(36) + Math.floor(Math.random() * 999).toString(36),
      name: INSTALL.current,
      module: moduleOf(INSTALL.current),
      x: 0, y: 0, z: 0, ry: 0, wall: s.kind !== 'floor',
      value: '', unit: '', online: true, alarm: false
    };
    var tm = telemetry(INSTALL.current);
    rec.value = tm.v; rec.unit = tm.unit;
    rec.alarm = W.rnd() > 0.94;

    if (s.kind === 'floor') {
      rec.x = Math.max(-48.6, Math.min(69.6, p.x));
      rec.z = Math.max(-30.6, Math.min(30.6, p.z));
      rec.y = p.y + 0.01;
      rec.ry = (INSTALL.rot || 0);
    } else {
      var nx = s.nx || 0, nz = s.nz || 0;
      rec.ry = Math.atan2(nx, nz) + (INSTALL.rot || 0);
      rec.x = p.x + nx * (DEV_D / 2 + 0.01);
      rec.z = p.z + nz * (DEV_D / 2 + 0.01);
      rec.y = p.y - DEV_H / 2;
    }
    addRecord(rec);
    toast('已安装 ' + INSTALL.current + '  ·  ' + (rec.wall ? '墙面' : '地面') + '  X' + rec.x.toFixed(1) + ' Z' + rec.z.toFixed(1));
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
    gh.visible = true;
    var s = hit.s, p = hit.p;
    if (s.kind === 'floor') {
      gh.position.set(p.x, p.y + 0.01, p.z);
      gh.rotation.set(0, INSTALL.rot || 0, 0);
    } else {
      var nx = s.nx || 0, nz = s.nz || 0;
      gh.position.set(p.x + nx * (DEV_D / 2 + 0.01), p.y - DEV_H / 2, p.z + nz * (DEV_D / 2 + 0.01));
      gh.rotation.set(0, Math.atan2(nx, nz) + (INSTALL.rot || 0), 0);
    }
  }

  function buildGhost() {
    var g = new T.Group();
    var boxMat = new T.MeshBasicMaterial({
      color: 0x35c5f1, transparent: true, opacity: 0.22, depthWrite: false
    });
    var edge = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(DEV_W, DEV_H, DEV_D)),
      new T.LineBasicMaterial({ color: 0x7fe3ff, transparent: true, opacity: 0.9 }));
    edge.position.y = DEV_H / 2;
    var b = new T.Mesh(new T.BoxGeometry(DEV_W, DEV_H, DEV_D), boxMat);
    b.position.y = DEV_H / 2;
    g.add(b); g.add(edge);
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
      ['温湿度传感器', -20, 2.6, -31.4, 0],
      ['CO2浓度传感器(433MHz)', -8, 2.9, -31.4, 0],
      ['烟雾传感器', 12, 4.4, -31.4, 0],
      ['温湿度传感器(WiFi)', 69.5, 2.4, 1.6, -Math.PI / 2],
      ['RFID 125K读写器', 50.6, 1.7, 6.5, -Math.PI / 2],
      ['网关(433MHz)', 58, 2.2, 3.2, 0],
      ['二维码', -36, 1.3, 12.3, 0],
      ['火焰传感器', -30, 2.6, 12.4, 0]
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
