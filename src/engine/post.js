/* 后处理管线：线性 HDR 渲染 → 辉光(Bloom) → 电影级调色(ACES + 分离色调 + 暗角 + 胶片颗粒 + sRGB)。
 * 目标：接近"光线追踪"风格的写实观感（高动态范围、柔和高光溢出、冷暖对比、暗角）。 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

var GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    exposure: { value: 1.0 },
    time: { value: 0 },
    vignette: { value: 0.42 },
    grain: { value: 0.035 },
    warm: { value: new THREE.Vector3(1.05, 1.0, 0.93) },
    cool: { value: new THREE.Vector3(0.92, 1.0, 1.08) },
    saturation: { value: 0.88 },
    contrast: { value: 1.12 }
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: [
    'uniform sampler2D tDiffuse; uniform float exposure, time, vignette, grain, saturation, contrast;',
    'uniform vec3 warm, cool; varying vec2 vUv;',
    'vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }',
    'float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }',
    'void main(){',
    '  vec2 uv = vUv; vec2 d = uv-0.5;',
    '  float ca = dot(d,d)*0.0035;',
    '  vec3 c = vec3(texture2D(tDiffuse, uv+d*ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv-d*ca).b);',
    '  c *= exposure;',
    '  c = aces(c);',
    '  float l = dot(c, vec3(0.2126,0.7152,0.0722));',
    '  c = mix(vec3(l), c, saturation);',
    '  c = mix(c*cool, c*warm, smoothstep(0.15,0.75,l));',
    '  c = (c-0.5)*contrast+0.5;',
    '  c = max(c, 0.0);',
    '  float v = smoothstep(0.85, 0.2, length(d)*1.25);',
    '  c *= mix(1.0-vignette, 1.0, v);',
    '  c = pow(c, vec3(1.0/2.2));',
    '  c += (hash(uv*1000.0+fract(time))-0.5)*grain;',
    '  gl_FragColor = vec4(clamp(c,0.0,1.0), 1.0);',
    '}'
  ].join('\n')
};

export function createPost(renderer, scene, camera, opts) {
  var soft = !!opts.soft;
  var size = new THREE.Vector2();
  renderer.getSize(size);
  var pr = renderer.getPixelRatio();
  var rt = new THREE.WebGLRenderTarget(size.x * pr, size.y * pr, {
    type: soft ? THREE.UnsignedByteType : THREE.HalfFloatType,
    encoding: THREE.LinearEncoding
  });
  var composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(pr);
  composer.addPass(new RenderPass(scene, camera));
  var bloom = null;
  if (!soft) {
    bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.28, 0.65, 0.92);
    composer.addPass(bloom);
  }
  var grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  // 渲染到离屏目标时不做色调映射，由 grade 统一处理
  var api = {
    enabled: true,
    composer: composer,
    bloom: bloom,
    grade: grade,
    render: function (dt) {
      if (!api.enabled) { renderer.render(scene, camera); return; }
      var tm = renderer.toneMapping, ex = renderer.toneMappingExposure;
      renderer.toneMapping = THREE.NoToneMapping;
      grade.uniforms.exposure.value = ex * 1.05;
      grade.uniforms.time.value = (grade.uniforms.time.value + 0.013) % 100;
      composer.render(dt);
      renderer.toneMapping = tm;
    },
    setSize: function (w, h) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);
    },
    setNight: function (k) {
      if (bloom) { bloom.strength = 0.28 + 0.5 * k; bloom.threshold = 0.92 - 0.35 * k; }
      grade.uniforms.vignette.value = 0.42 + 0.12 * k;
    }
  };
  return api;
}
