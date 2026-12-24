/* ============================================================
 * lighting.js — V6.0 物理天空、PMREM IBL 环境反射与昼/昏/夜三时态照明
 * ============================================================ */
import * as THREE from 'three';
import { WH } from './namespace.js';

(function (W) {
  'use strict';
  var T = THREE;

  var PRESETS = {
    day: {
      label: '晴昼',
      sunPos: [-110, 155, 95],
      sunColor: 0xfff3de,
      sunInt: 2.1,
      hemiSky: 0xc2ddf2,
      hemiGround: 0x3a3f38,
      hemiInt: 0.2,
      ambColor: 0xb9d1e4,
      ambInt: 0.06,
      fillColor: 0xb8d7ef,
      fillInt: 0.34,
      fogColor: 0xb6cad8,
      fogNear: 360,
      fogFar: 1180,
      exposure: 0.92,
      topColor: 0x2c6491,
      midColor: 0x7eaec9,
      horizonColor: 0xc5d5df,
      cloudColor: 0xf4f7fa,
      cloudOpacity: 0.45,
      starStrength: 0.0,
      lampEmissive: 0.72,
      headlightEmissive: 1.1,
      glassEmissive: 0x050e16,
      glassEmissiveInt: 0.12,
      nightLightScale: 0.08,
      envSky: 0x8dbbde,
      envGround: 0x474f48,
      envSun: 0xfff3de
    },
    dusk: {
      label: '黄昏',
      sunPos: [-185, 34, 125],
      sunColor: 0xffa054,
      sunInt: 1.38,
      hemiSky: 0xe29b76,
      hemiGround: 0x3b3536,
      hemiInt: 0.46,
      ambColor: 0x7e6d84,
      ambInt: 0.20,
      fillColor: 0x7898c0,
      fillInt: 0.32,
      fogColor: 0x8d787b,
      fogNear: 300,
      fogFar: 1050,
      exposure: 0.96,
      topColor: 0x243b5d,
      midColor: 0x91676d,
      horizonColor: 0xdf925c,
      cloudColor: 0xf4c29a,
      cloudOpacity: 0.52,
      starStrength: 0.08,
      lampEmissive: 1.85,
      headlightEmissive: 2.0,
      glassEmissive: 0x162b3c,
      glassEmissiveInt: 0.45,
      nightLightScale: 0.75,
      envSky: 0xb27b69,
      envGround: 0x383436,
      envSun: 0xffa45b
    },
    night: {
      label: '夜间',
      sunPos: [95, 130, -90],
      sunColor: 0x6f90bc,
      sunInt: 0.44,
      hemiSky: 0x2a4569,
      hemiGround: 0x121820,
      hemiInt: 0.34,
      ambColor: 0x2a3f5c,
      ambInt: 0.26,
      fillColor: 0x3c5b82,
      fillInt: 0.26,
      fogColor: 0x0e1926,
      fogNear: 250,
      fogFar: 940,
      exposure: 1.06,
      topColor: 0x060e1a,
      midColor: 0x102238,
      horizonColor: 0x1d354e,
      cloudColor: 0x2a425e,
      cloudOpacity: 0.25,
      starStrength: 0.85,
      lampEmissive: 2.35,
      headlightEmissive: 2.6,
      glassEmissive: 0x1d3d56,
      glassEmissiveInt: 0.72,
      nightLightScale: 1.35,
      envSky: 0x1d3452,
      envGround: 0x121820,
      envSun: 0x7ba0d0
    }
  };

  var currentPreset = 'day';
  var ctx = null;
  var pmremGen = null;
  var pmremCache = {};
  var swMode = false;
  var realEnvOnDay = false;
  var skyMesh = null;
  var sunSprite = null;

  function buildPMREM(p, name) {
    if (name === 'day' && realEnvOnDay && ctx) { ctx.scene.environment = pmremCache.day.texture; return; }
    if (swMode || !ctx || !pmremGen) return;
    if (pmremCache[name]) {
      ctx.scene.environment = pmremCache[name].texture;
      return;
    }
    var envScene = new T.Scene();
    envScene.background = new T.Color(p.envSky);
    var hemi = new T.HemisphereLight(p.envSky, p.envGround, 1.4);
    envScene.add(hemi);

    // 上部柔和天穹 + 下部工业地坪反射板 + 模拟顶灯条高光
    var skyDome = new T.Mesh(
      new T.SphereGeometry(40, 16, 12),
      new T.MeshBasicMaterial({ color: p.envSky, side: T.BackSide })
    );
    envScene.add(skyDome);
    var groundDisk = new T.Mesh(
      new T.CircleGeometry(38, 16),
      new T.MeshBasicMaterial({ color: p.envGround, side: T.DoubleSide })
    );
    groundDisk.rotation.x = -Math.PI / 2;
    groundDisk.position.y = -4;
    envScene.add(groundDisk);

    var sunBall = new T.Mesh(
      new T.SphereGeometry(4.5, 12, 8),
      new T.MeshBasicMaterial({ color: p.envSun })
    );
    var sp = new T.Vector3(p.sunPos[0], p.sunPos[1], p.sunPos[2]).normalize().multiplyScalar(28);
    sunBall.position.copy(sp);
    envScene.add(sunBall);

    // 室内天窗/工矿灯高光带，给金属/机壳提供清晰工业质感反光
    [-12, 0, 12].forEach(function (z) {
      var strip = new T.Mesh(
        new T.PlaneGeometry(24, 2.2),
        new T.MeshBasicMaterial({ color: 0xeaf2f8, side: T.DoubleSide })
      );
      strip.rotation.x = Math.PI / 2;
      strip.position.set(0, 18, z);
      envScene.add(strip);
    });

    pmremCache[name] = pmremGen.fromScene(envScene, 0.04);
    ctx.scene.environment = pmremCache[name].texture;
  }

  function buildSkyAndSun(scene) {
    var p = PRESETS[currentPreset];
    skyMesh = new T.Mesh(
      new T.SphereGeometry(680, 32, 20),
      new T.ShaderMaterial({
        side: T.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uSunDir: { value: new T.Vector3(p.sunPos[0], p.sunPos[1], p.sunPos[2]).normalize() },
          uTopColor: { value: new T.Color(p.topColor) },
          uMidColor: { value: new T.Color(p.midColor) },
          uHorizonColor: { value: new T.Color(p.horizonColor) },
          uSunColor: { value: new T.Color(p.sunColor) },
          uCloudColor: { value: new T.Color(p.cloudColor) },
          uCloudOpacity: { value: p.cloudOpacity },
          uStarStrength: { value: p.starStrength },
          uTime: { value: 0 }
        },
        vertexShader: [
          'varying vec3 vWorld;',
          'void main() {',
          '  vWorld = position;',
          '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
          '}'
        ].join('\n'),
        fragmentShader: [
          'uniform vec3 uSunDir;',
          'uniform vec3 uTopColor;',
          'uniform vec3 uMidColor;',
          'uniform vec3 uHorizonColor;',
          'uniform vec3 uSunColor;',
          'uniform vec3 uCloudColor;',
          'uniform float uCloudOpacity;',
          'uniform float uStarStrength;',
          'uniform float uTime;',
          'varying vec3 vWorld;',
          'float hash2(vec2 p) {',
          '  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);',
          '}',
          'float noise2(vec2 p) {',
          '  vec2 i = floor(p); vec2 f = fract(p);',
          '  vec2 u = f * f * (3.0 - 2.0 * f);',
          '  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x),',
          '             mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x), u.y);',
          '}',
          'float fbm(vec2 p) {',
          '  float v = 0.0; float a = 0.5;',
          '  for (int i = 0; i < 3; i++) {',
          '    v += a * noise2(p); p *= 2.05; a *= 0.5;',
          '  }',
          '  return v;',
          '}',
          'void main() {',
          '  vec3 d = normalize(vWorld);',
          '  float h = clamp(d.y, -0.1, 1.0);',
          '  vec3 col = mix(uHorizonColor, uMidColor, smoothstep(-0.04, 0.24, h));',
          '  col = mix(col, uTopColor, smoothstep(0.18, 0.88, h));',
          '  float sunDot = max(dot(d, normalize(uSunDir)), 0.0);',
          '  float mie = pow(sunDot, 10.0) * 0.28 + pow(sunDot, 140.0) * 0.72;',
          '  col += uSunColor * mie * (1.0 - 0.55 * uStarStrength);',
          '  if (d.y > 0.03) {',
          '    vec2 uv = d.xz / (d.y + 0.18) * 1.4 + vec2(uTime * 0.004, uTime * 0.002);',
          '    float c = smoothstep(0.46, 0.78, fbm(uv));',
          '    float fade = smoothstep(0.03, 0.22, d.y);',
          '    col = mix(col, uCloudColor, c * uCloudOpacity * fade);',
          '  }',
          '  if (uStarStrength > 0.01 && d.y > 0.06) {',
          '    vec2 sp = floor(d.xz / (d.y + 0.35) * 180.0);',
          '    float st = step(0.9965, hash2(sp)) * smoothstep(0.06, 0.45, d.y);',
          '    col += vec3(0.85, 0.92, 1.0) * st * uStarStrength;',
          '  }',
          '  gl_FragColor = vec4(col, 1.0);',
          '}'
        ].join('\n')
      })
    );
    skyMesh.frustumCulled = false;
    scene.add(skyMesh);

    var c = document.createElement('canvas');
    c.width = c.height = 256;
    var g = c.getContext('2d');
    var rg = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    rg.addColorStop(0.00, 'rgba(255,248,224,0.92)');
    rg.addColorStop(0.18, 'rgba(255,235,190,0.48)');
    rg.addColorStop(0.50, 'rgba(255,220,170,0.12)');
    rg.addColorStop(1.00, 'rgba(255,220,170,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, 256, 256);
    sunSprite = new T.Sprite(new T.SpriteMaterial({
      map: new T.CanvasTexture(c), transparent: true,
      blending: T.AdditiveBlending, depthWrite: false, fog: false
    }));
    sunSprite.scale.set(170, 170, 1);
    scene.add(sunSprite);

    W.anim(function (t) {
      if (skyMesh && skyMesh.material && skyMesh.material.uniforms) {
        skyMesh.material.uniforms.uTime.value = t;
      }
    });
  }

  function applyPreset(name) {
    if (!PRESETS[name]) return;
    currentPreset = name;
    var p = PRESETS[name];
    if (!ctx) return;

    var sunDir = new T.Vector3(p.sunPos[0], p.sunPos[1], p.sunPos[2]).normalize();
    if (skyMesh && skyMesh.material && skyMesh.material.uniforms) {
      var u = skyMesh.material.uniforms;
      u.uSunDir.value.copy(sunDir);
      u.uTopColor.value.setHex(p.topColor);
      u.uMidColor.value.setHex(p.midColor);
      u.uHorizonColor.value.setHex(p.horizonColor);
      u.uSunColor.value.setHex(p.sunColor);
      u.uCloudColor.value.setHex(p.cloudColor);
      u.uCloudOpacity.value = p.cloudOpacity;
      u.uStarStrength.value = p.starStrength;
    }
    if (sunSprite) {
      sunSprite.position.copy(sunDir).multiplyScalar(420);
      sunSprite.material.color.setHex(p.sunColor);
      sunSprite.visible = name !== 'night';
    }

    ctx.sunLight.position.set(p.sunPos[0], p.sunPos[1], p.sunPos[2]);
    ctx.sunLight.color.setHex(p.sunColor);
    ctx.sunLight.intensity = p.sunInt;
    ctx.hemiLight.color.setHex(p.hemiSky);
    ctx.hemiLight.groundColor.setHex(p.hemiGround);
    ctx.hemiLight.intensity = p.hemiInt + (swMode ? 0.18 : 0);
    ctx.ambientLight.color.setHex(p.ambColor);
    ctx.ambientLight.intensity = p.ambInt + (swMode ? 0.14 : 0);
    ctx.fillLight.color.setHex(p.fillColor);
    ctx.fillLight.intensity = p.fillInt;

    if (ctx.scene.fog) {
      ctx.scene.fog.color.setHex(p.fogColor);
      ctx.scene.fog.near = p.fogNear;
      ctx.scene.fog.far = p.fogFar;
    }
    ctx.renderer.toneMappingExposure = p.exposure;
    ctx.renderer.shadowMap.needsUpdate = true;

    if (W.mat) {
      if (W.mat.lamp) W.mat.lamp.emissiveIntensity = p.lampEmissive;
      if (W.mat.headlight) W.mat.headlight.emissiveIntensity = p.headlightEmissive;
      if (W.mat.glassDark) {
        W.mat.glassDark.emissive.setHex(p.glassEmissive);
        W.mat.glassDark.emissiveIntensity = p.glassEmissiveInt;
      }
    }

    var nl = (W.state && W.state.nightLights) || [];
    for (var i = 0; i < nl.length; i++) {
      var item = nl[i];
      if (item.light) {
        item.light.intensity = (item.base || 0.6) * p.nightLightScale;
        item.light.visible = true;
      }
      if (item.sprite) {
        item.sprite.visible = name !== 'day';
        if (item.sprite.material) item.sprite.material.opacity = name === 'night' ? 0.55 : 0.32;
      }
    }

    buildPMREM(p, name);
    if (W.bus && W.bus.emit) W.bus.emit('light:preset', name);
  }

  W.LIGHT = {
    presets: Object.keys(PRESETS),
    init: function (renderer, scene, sunLight, hemiLight, ambientLight, fillLight, isSoftwareGL) {
      swMode = !!isSoftwareGL;
      ctx = {
        renderer: renderer,
        scene: scene,
        sunLight: sunLight,
        hemiLight: hemiLight,
        ambientLight: ambientLight,
        fillLight: fillLight
      };
      if (!swMode) {
        try {
          pmremGen = new T.PMREMGenerator(renderer);
          pmremGen.compileEquirectangularShader();
        } catch (e) {
          pmremGen = null;
        }
      } else {
        pmremGen = null;
      }
      buildSkyAndSun(scene);
      applyPreset(currentPreset);
    },
    setPreset: function (name) {
      applyPreset(name);
    },
    syncLights: function () {
      applyPreset(currentPreset);
    },
    getPreset: function () {
      return currentPreset;
    },
    /* 真实 HDRI 环境（Poly Haven）：仅用于晴昼，提供真实天空反射与间接光 */
    setRealEnv: function (envTex) {
      pmremCache.day = { texture: envTex };
      realEnvOnDay = true;
      if (ctx && currentPreset === 'day') ctx.scene.environment = envTex;
    }
  };
})(WH);
