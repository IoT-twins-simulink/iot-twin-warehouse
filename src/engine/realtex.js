/* realtex.js — 真实素材接入（Poly Haven，CC0 许可）
 * 1) PBR 贴图（漫反射/法线/粗糙度）异步替换程序化贴图，保留原有重复次数与材质绑定；
 * 2) 1k HDRI 天空 → PMREM，作为晴昼的真实环境光与反射；
 * 3) glTF 实物模型（纸箱、油桶、塑料周转箱、灭火器、配电箱）实例化摆放。 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { WH } from './namespace.js';

(function (W) {
  'use strict';
  var T = THREE;
  var BASE = (import.meta.env && import.meta.env.BASE_URL) || './';
  var A = BASE + 'assets/';

  function loadImg(url) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = url;
    });
  }

  /* 把真实图片灌进已有贴图（保持 repeat / wrap / encoding） */
  function swap(texName, file, renderer) {
    return loadImg(A + 'pbr/' + file).then(function (img) {
      if (!img) return;
      var t = W.tex.get(texName);
      t.image = img;
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      t.needsUpdate = true;
    });
  }

  function loadPBR(renderer) {
    var jobs = [
      ['grass', 'grass_diff.jpg'], ['concrete', 'concrete_diff.jpg'], ['concreteNormal', 'concrete_nor.jpg'],
      ['concreteRough', 'concrete_rough.jpg'], ['asphalt', 'asphalt_diff.jpg'], ['asphaltNormal', 'asphalt_nor.jpg'],
      ['asphaltRough', 'asphalt_rough.jpg'], ['corrugated', 'corrugated_diff.jpg'],
      ['corrugatedNormal', 'corrugated_nor.jpg'], ['corrugatedRough', 'corrugated_rough.jpg']
    ];
    return Promise.all(jobs.map(function (j) { return swap(j[0], j[1], renderer); }));
  }

  function loadHDRI(renderer) {
    return new Promise(function (resolve) {
      new RGBELoader().load(A + 'hdri/sky_day.hdr', function (hdr) {
        hdr.mapping = T.EquirectangularReflectionMapping;
        var gen = new T.PMREMGenerator(renderer);
        var rt = gen.fromEquirectangular(hdr);
        hdr.dispose(); gen.dispose();
        if (W.LIGHT && W.LIGHT.setRealEnv) W.LIGHT.setRealEnv(rt.texture);
        /* HDRI 比旧程序化环境亮得多：整体压低反射强度，避免画面发灰发蓝 */
        var seen = new Set();
        W.SCENE.traverse(function (o) {
          var ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
          ms.forEach(function (m) {
            if (m && m.isMeshStandardMaterial && !seen.has(m)) { seen.add(m); m.envMapIntensity = (m.envMapIntensity || 1) * 0.4; }
          });
        });
        resolve(true);
      }, undefined, function () { resolve(false); });
    });
  }

  function loadModel(name) {
    return new Promise(function (resolve) {
      new GLTFLoader().load(A + 'models/' + name + '/' + name + '.gltf', function (g) { resolve(g.scene); },
        undefined, function () { resolve(null); });
    });
  }

  /* 取模型中全部 mesh，按给定尺度/位置克隆摆放 */
  function place(group, src, list, scale) {
    if (!src) return;
    list.forEach(function (p) {
      var o = src.clone(true);
      o.scale.setScalar(scale * (p.s || 1));
      o.position.set(p.x, p.y || 0, p.z);
      o.rotation.y = p.r || 0;
      o.traverse(function (m) { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      group.add(o);
    });
  }

  function loadProps(scene) {
    var rr = W.rr;
    return Promise.all(['cardboard_box_01', 'Barrel_01', 'plastic_crate_01', 'korean_fire_extinguisher_01', 'utility_box_01'].map(loadModel))
      .then(function (m) {
        var g = new T.Group();
        g.name = '真实实物模型';
        var boxes = [], barrels = [], crates = [], i;

        /* 厂房北侧货场：纸箱堆、油桶组、周转箱堆 */
        for (i = 0; i < 14; i++) boxes.push({ x: -95 + (i % 7) * 1.6 + rr(-0.2, 0.2), y: Math.floor(i / 7) * 0.62, z: -58 - (i % 3) * 0.1, r: rr(-0.3, 0.3) });
        for (i = 0; i < 9; i++) barrels.push({ x: -40 + (i % 3) * 1.1, z: -60 - Math.floor(i / 3) * 1.1, r: rr(0, 6) });
        for (i = 0; i < 12; i++) crates.push({ x: 30 + (i % 4) * 0.9, y: Math.floor(i / 4) * 0.42, z: -60 + rr(-0.1, 0.1), r: rr(-0.1, 0.1) });
        /* 厂房内北墙边：补充实物细节 */
        for (i = 0; i < 6; i++) boxes.push({ x: -70 + i * 1.4, y: 0, z: -43.5, r: rr(-0.2, 0.2) });
        for (i = 0; i < 4; i++) barrels.push({ x: -55 + i * 1.2, z: -43.2, r: rr(0, 6) });
        for (i = 0; i < 6; i++) crates.push({ x: -30 + (i % 3) * 0.9, y: Math.floor(i / 3) * 0.42, z: -43.4, r: 0 });

        place(g, m[0], boxes, 1.0);
        place(g, m[1], barrels, 1.0);
        place(g, m[2], crates, 1.0);
        place(g, m[3], [{ x: -80, y: 1.2, z: 47.4, r: Math.PI }, { x: 80, y: 1.2, z: 47.4, r: Math.PI }, { x: 0, y: 1.2, z: -47.4, r: 0 }], 1.0);
        place(g, m[4], [{ x: -100, z: -56, r: 0 }, { x: 100, z: -56, r: 0 }], 1.0);
        scene.add(g);
      });
  }

  W.REAL = {
    load: function (renderer, scene) {
      var tasks = [loadPBR(renderer), loadHDRI(renderer), loadProps(scene)];
      return Promise.all(tasks.map(function (p) { return p.catch(function (e) { console.warn('real assets', e); }); }))
        .then(function () { renderer.shadowMap.needsUpdate = true; });
    }
  };
})(WH);
