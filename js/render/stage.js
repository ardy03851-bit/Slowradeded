import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { modelRoot, computeWorldBounds } from '../engine/scene-graph.js';
import { state } from '../state.js';

export const canvas = document.getElementById('viewport');
export const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.transmissionResolutionScale = 1;
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.98;
renderer.outputColorSpace = THREE.SRGBColorSpace;

export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.05, 500);
camera.position.set(4.2, 2.9, 4.6);

export const controls = new OrbitControls(camera, canvas);

// On-demand rendering state (declared early: applyEnv() below requests a redraw at module load).
let needsRender = true;
let renderUntil = 0;
export function requestRender(windowMs = 0) {
  needsRender = true;
  if (windowMs > 0) renderUntil = Math.max(renderUntil, performance.now() + windowMs);
}
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.rotateSpeed = 0.78;
controls.panSpeed = 0.75;
controls.zoomSpeed = 0.9;
controls.maxDistance = 140;
controls.minDistance = 0.25;
controls.target.set(0, 0.8, 0);

// Studio PMREM reflections (pure procedural, zero image textures)
const pmrem = new THREE.PMREMGenerator(renderer);
const studioEnvTex = pmrem.fromScene(new RoomEnvironment(), 0.035).texture;
scene.environment = studioEnvTex;

// Studio Light Rig
export const keyLight = new THREE.DirectionalLight(0xfff6eb, 1.9);
keyLight.position.set(7, 12, 8);
keyLight.castShadow = true;
const COARSE = !!window.matchMedia?.('(pointer: coarse)').matches;
keyLight.shadow.mapSize.set(COARSE ? 2048 : 4096, COARSE ? 2048 : 4096);
keyLight.shadow.camera.near = 0.5;
keyLight.shadow.camera.far = 60;
keyLight.shadow.camera.left = -10;
keyLight.shadow.camera.right = 10;
keyLight.shadow.camera.top = 10;
keyLight.shadow.camera.bottom = -10;
keyLight.shadow.bias = -0.0004;
keyLight.shadow.normalBias = 0.02;
keyLight.shadow.radius = 3;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0x9ec5ff, 0.85);
fillLight.position.set(-9, 6, -4);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xdceaff, 1.15);
rimLight.position.set(-2, 7, -10);
scene.add(rimLight);

const hemiLight = new THREE.HemisphereLight(0xc8d8f0, 0x1a1e28, 0.55);
scene.add(hemiLight);

// Soft shadow catcher floor
export const shadowFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(240, 240),
  new THREE.ShadowMaterial({ opacity: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 })
);
// Transparent catcher + grid sit within depth-buffer precision of each other; draw them in a fixed order
// so they can never z-fight (this showed up as flashing while orbiting).
shadowFloor.renderOrder = -2;
shadowFloor.rotation.x = -Math.PI / 2;
shadowFloor.position.y = -0.001;
shadowFloor.receiveShadow = true;
scene.add(shadowFloor);

// Procedural Anti-Aliased Infinite Studio Grid Shader
export const gridMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -2,
  side: THREE.DoubleSide,
  uniforms: {
    uColorMinor: { value: new THREE.Color(0xffffff) },
    uColorMajor: { value: new THREE.Color(0xffffff) },
    uOpacity: { value: 0.20 },
    uFadeDist: { value: 48.0 },
  },
  vertexShader: `
    varying vec3 vWorldPos;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: `
    varying vec3 vWorldPos;
    uniform vec3 uColorMinor;
    uniform vec3 uColorMajor;
    uniform float uOpacity;
    uniform float uFadeDist;

    float gridLine(vec2 coord, float scale) {
      vec2 g = abs(fract(coord / scale - 0.5) - 0.5) / fwidth(coord / scale);
      float line = min(g.x, g.y);
      return 1.0 - min(line, 1.0);
    }

    void main() {
      float minor = gridLine(vWorldPos.xz, 1.0) * 0.45;
      float major = gridLine(vWorldPos.xz, 5.0) * 0.95;
      float dist = length(vWorldPos.xz);
      float fade = 1.0 - smoothstep(uFadeDist * 0.28, uFadeDist, dist);

      vec3 col = mix(uColorMinor, uColorMajor, step(0.1, major));
      float alpha = max(minor, major) * uOpacity * fade;

      // Subtle axis highlight
      float xAxis = (1.0 - min(abs(vWorldPos.z) / fwidth(vWorldPos.z), 1.0)) * 0.22 * fade;
      float zAxis = (1.0 - min(abs(vWorldPos.x) / fwidth(vWorldPos.x), 1.0)) * 0.22 * fade;
      if (xAxis > 0.01) { col = vec3(0.72, 0.38, 0.42); alpha = max(alpha, xAxis); }
      if (zAxis > 0.01) { col = vec3(0.38, 0.56, 0.82); alpha = max(alpha, zAxis); }

      if (alpha < 0.004) discard;
      gl_FragColor = vec4(col, alpha);
    }
  `
});
export const studioGrid = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), gridMat);
studioGrid.rotation.x = -Math.PI / 2;
studioGrid.position.y = 0.0005;
studioGrid.renderOrder = -1;
scene.add(studioGrid);

// Post-Processing with WebGL2 MSAA + Selective UnrealBloom for Neon
export const rt = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
  type: THREE.HalfFloatType,
  samples: 4,
});
export const composer = new EffectComposer(renderer, rt);
const renderPass = new RenderPass(scene, camera);
export const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.14, // strength (faint halo, never a wash-out)
  0.35, // radius
  1.6   // threshold (linear HDR): lit surfaces stay below it, only neon blooms
);
const outputPass = new OutputPass();
// Cinematic grade: a single cheap pass (three texture reads) that gives the Ultra preset a
// photographic, film-like image: lens vignette, micro chromatic aberration at the frame edges,
// filmic contrast with a soft highlight shoulder, and fine sensor grain. Off (amount 0) = untouched.
export const gradePass = new ShaderPass({
  name: 'CinematicGrade',
  uniforms: {
    tDiffuse: { value: null },
    uAmount: { value: 0 },
    uGrain: { value: 0.024 },
  },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uAmount;
    uniform float uGrain;
    varying vec2 vUv;
    void main() {
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      float d = length(c);
      float ab = 0.0014 * uAmount * smoothstep(0.2, 0.85, d);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + c * ab).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - c * ab).b;
      // Photographic contrast and a touch of saturation, kept subtle.
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, 1.0 + 0.08 * uAmount);
      col = (col - 0.5) * (1.0 + 0.13 * uAmount) + 0.5;
      // Soft highlight shoulder so bright metal rolls off instead of clipping.
      vec3 shoulder = col / (1.0 + max(col - 0.8, 0.0) * 1.1);
      col = mix(col, shoulder, uAmount);
      // Gentle lens vignette.
      col *= 1.0 - smoothstep(0.42, 0.98, d) * 0.34 * uAmount;
      // Fine, static sensor grain (does not crawl, so stills and exports stay clean).
      float n = fract(sin(dot(uv * vec2(1024.0, 768.0), vec2(12.9898, 78.233))) * 43758.5453);
      col += (n - 0.5) * uGrain * uAmount;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`,
});
gradePass.enabled = false;
// Advanced WebGL: one optional output pass for stylised looks. Every effect is a uniform, so the
// pass costs nothing while off and needs no extra render targets. Edge detection uses a four-tap
// cross rather than a full Sobel kernel to keep the cost predictable on tablets.
export const webglPass = new ShaderPass({
  name: 'AdvancedWebGL',
  uniforms: {
    tDiffuse: { value: null },
    uTexel: { value: new THREE.Vector2(1 / Math.max(1, window.innerWidth), 1 / Math.max(1, window.innerHeight)) },
    uEdge: { value: 0 },
    uSplit: { value: 0 },
    uScan: { value: 0 },
    uPoster: { value: 0 },
  },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 uTexel;
    uniform float uEdge;
    uniform float uSplit;
    uniform float uScan;
    uniform float uPoster;
    varying vec2 vUv;
    float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
    void main() {
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      vec3 col;
      if (uSplit > 0.001) {
        float split = 0.0065 * uSplit;
        col.r = texture2D(tDiffuse, uv + c * split).r;
        col.g = texture2D(tDiffuse, uv).g;
        col.b = texture2D(tDiffuse, uv - c * split).b;
      } else {
        col = texture2D(tDiffuse, uv).rgb;
      }
      if (uPoster > 0.001) {
        float levels = mix(24.0, 5.0, clamp(uPoster, 0.0, 1.0));
        vec3 poster = floor(col * levels + 0.5) / levels;
        col = mix(col, poster, uPoster * 0.85);
      }
      if (uScan > 0.001) {
        float line = 0.5 + 0.5 * sin(uv.y * 2400.0);
        col *= 1.0 - uScan * 0.2 * (1.0 - line);
      }
      if (uEdge > 0.001) {
        vec2 px = uTexel * 1.5;
        float left = luma(texture2D(tDiffuse, uv - vec2(px.x, 0.0)).rgb);
        float right = luma(texture2D(tDiffuse, uv + vec2(px.x, 0.0)).rgb);
        float down = luma(texture2D(tDiffuse, uv - vec2(0.0, px.y)).rgb);
        float up = luma(texture2D(tDiffuse, uv + vec2(0.0, px.y)).rgb);
        float edge = clamp(length(vec2(right - left, up - down)) * mix(2.0, 8.0, uEdge), 0.0, 1.0);
        vec3 neon = mix(vec3(0.28, 0.9, 1.0), vec3(1.0, 0.3, 0.82), smoothstep(-0.4, 0.5, c.x + c.y * 0.45));
        col += neon * edge * uEdge * 1.15;
      }
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`,
});
webglPass.enabled = false;

/** Swap the lab shader without disturbing the pass position in the composer. */
export function setWebGLShader(fragmentShader, uniforms) {
  const material = webglPass.material;
  material.fragmentShader = fragmentShader;
  material.uniforms = uniforms;
  material.needsUpdate = true;
  webglPass.uniforms = uniforms;
}

/** Compile just the fragment shader to catch custom-code mistakes before they reach the canvas. */
export function validateWebGLShader(fragmentShader) {
  const gl = renderer.getContext();
  const shader = gl.createShader(gl.FRAGMENT_SHADER);
  if (!shader) return { ok: false, log: 'The browser could not create a shader.' };
  // three.js prepends precision when it builds the real program, so validate with the same base.
  gl.shaderSource(shader, `precision highp float;\n${fragmentShader}`);
  gl.compileShader(shader);
  const ok = !!gl.getShaderParameter(shader, gl.COMPILE_STATUS);
  const log = ok ? '' : (gl.getShaderInfoLog(shader) || 'Shader did not compile.');
  gl.deleteShader(shader);
  return { ok, log };
}

composer.addPass(renderPass);
// Half-float targets overflow to Inf above 65504 and one NaN/Inf texel turns into a black square after
// MSAA resolve, bloom blur and tone mapping. Scrub the HDR image before anything else touches it.
composer.addPass(new ShaderPass({
  name: 'SanitizeHDR',
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
    void main() {
      vec4 c = texture2D( tDiffuse, vUv );
      bool bad = any( isnan( c ) ) || any( isinf( c ) );
      c = bad ? vec4( 0.0, 0.0, 0.0, 1.0 ) : clamp( c, vec4( 0.0 ), vec4( 64.0 ) );
      gl_FragColor = c;
    }`,
}));
composer.addPass(bloomPass);
composer.addPass(outputPass);
composer.addPass(gradePass);
composer.addPass(webglPass);

// Model root & user accent lights root
// Guard the bloom chain: one NaN/Inf or extreme specular pixel would otherwise smear into a full-frame flash.
bloomPass.materialHighPassFilter.fragmentShader = bloomPass.materialHighPassFilter.fragmentShader.replace(
  /gl_FragColor\s*=\s*mix\(\s*outputColor,\s*texel,\s*alpha\s*\);/,
  'vec4 hp = mix( outputColor, texel, alpha ); hp = clamp( hp, vec4( 0.0 ), vec4( 12.0 ) ); if ( hp.r != hp.r || hp.g != hp.g || hp.b != hp.b ) hp = vec4( 0.0 ); gl_FragColor = hp;'
);
bloomPass.materialHighPassFilter.needsUpdate = true;

scene.add(modelRoot);

export const userLightsRoot = new THREE.Group();
scene.add(userLightsRoot);

// Selection Highlight Box
export const selectionBox = new THREE.BoxHelper(new THREE.Object3D(), 0x7cb4ff);
selectionBox.visible = false;
scene.add(selectionBox);

// Environment Presets
export const ENV_PRESETS = {
  obsidian: {
    label: 'Obsidian',
    bg: 0x12151b,
    fog: [0x12151b, 24, 95],
    key: [0xfff1e0, 1.9],
    fill: [0x8cb8ff, 0.85],
    rim: [0xdceaff, 0.9],
    hemi: [0xc8d8f0, 0x161a24, 0.52],
    envIntensity: 1.0,
    exposure: 0.98,
    shadowOpacity: 0.46,
    gridColor: 0xffffff,
    gridOpacity: 0.09,
  },
  gallery: {
    label: 'Gallery',
    bg: 0xc9ced7,
    fog: [0xc9ced7, 28, 110],
    key: [0xffffff, 1.35],
    fill: [0xdbe8ff, 0.95],
    rim: [0xffffff, 0.85],
    hemi: [0xffffff, 0x9aa4b2, 0.5],
    envIntensity: 0.95,
    exposure: 0.94,
    shadowOpacity: 0.22,
    gridColor: 0x1e293b,
    gridOpacity: 0.08,
  },
  dusk: {
    label: 'Dusk',
    bg: 0x14111c,
    fog: [0x14111c, 22, 90],
    key: [0xffc08a, 1.9],
    fill: [0x5e7ce2, 0.95],
    rim: [0xffd0a6, 1.0],
    hemi: [0xc29eff, 0x1c1426, 0.55],
    envIntensity: 0.9,
    exposure: 0.96,
    shadowOpacity: 0.44,
    gridColor: 0xf4c7a8,
    gridOpacity: 0.08,
  },
  void: {
    label: 'Void',
    bg: 0x07090d,
    fog: [0x07090d, 26, 95],
    key: [0xdbe9ff, 1.65],
    fill: [0x5a78b0, 0.55],
    rim: [0x99c6ff, 1.0],
    hemi: [0x6e85a8, 0x080a10, 0.28],
    envIntensity: 0.72,
    exposure: 1.0,
    shadowOpacity: 0.55,
    gridColor: 0x7cb4ff,
    gridOpacity: 0.08,
  },
  studio: {
    label: 'Studio',
    bg: 0x2b2f36,
    fog: [0x2b2f36, 26, 100],
    key: [0xfff8f0, 1.7],
    fill: [0xb8c8e0, 0.9],
    rim: [0xffffff, 0.8],
    hemi: [0xdfe6f2, 0x23262d, 0.55],
    envIntensity: 1.0,
    exposure: 0.98,
    shadowOpacity: 0.38,
    gridColor: 0xffffff,
    gridOpacity: 0.07,
  },
  daylight: {
    label: 'Daylight',
    bg: 0xaeb9c6,
    fog: [0xaeb9c6, 30, 120],
    key: [0xfff4e2, 1.6],
    fill: [0xc6d8f2, 0.8],
    rim: [0xffffff, 0.5],
    hemi: [0xdce9fb, 0x8a8f86, 0.62],
    envIntensity: 1.0,
    exposure: 0.92,
    shadowOpacity: 0.3,
    gridColor: 0x2a3340,
    gridOpacity: 0.07,
  },
  golden: {
    label: 'Golden Hour',
    bg: 0x2a211f,
    fog: [0x2a211f, 24, 100],
    key: [0xffb06b, 2.1],
    fill: [0x6f86c4, 0.6],
    rim: [0xffd9a8, 1.0],
    hemi: [0xffd2a1, 0x1d1618, 0.5],
    envIntensity: 0.85,
    exposure: 0.96,
    shadowOpacity: 0.5,
    gridColor: 0xffc79a,
    gridOpacity: 0.07,
  },
  blueprint: {
    label: 'Blueprint',
    bg: 0x0f2540,
    fog: [0x0f2540, 26, 100],
    key: [0xd8ecff, 1.5],
    fill: [0x4f8ad6, 0.8],
    rim: [0x9fd0ff, 0.9],
    hemi: [0x9cc6f2, 0x0a1a2e, 0.5],
    envIntensity: 0.8,
    exposure: 1.0,
    shadowOpacity: 0.35,
    gridColor: 0x8fc4ff,
    gridOpacity: 0.2,
  },
  showroom: {
    label: 'Showroom',
    bg: 0xe3e6eb,
    fog: [0xe3e6eb, 34, 130],
    key: [0xffffff, 1.2],
    fill: [0xf0f4ff, 0.9],
    rim: [0xffffff, 0.7],
    hemi: [0xffffff, 0xb4bac4, 0.6],
    envIntensity: 0.9,
    exposure: 0.9,
    shadowOpacity: 0.18,
    gridColor: 0x1e293b,
    gridOpacity: 0.05,
  },
};
export const ENV_ORDER = ['obsidian', 'studio', 'gallery', 'showroom', 'daylight', 'golden', 'dusk', 'blueprint', 'void'];
/** Multipliers owned by the Graphics settings; scenes stay independent of them. */
export const tuning = { exposure: 1, env: 1, gridOpacity: 1 };
export const view = { env: 'obsidian', bloom: true, grid: true, wire: false };
// Global calming factors: studio rigs are intentionally dim so models keep their shading.
const LIGHT_SCALE = 0.7, ENV_SCALE = 0.9, EXPOSURE_SCALE = 0.92;
export const hooks = { onEnv: () => {} };

export function applyEnv(name) {
  const key = String(name || 'obsidian').toLowerCase();
  const p = ENV_PRESETS[key] || ENV_PRESETS.obsidian;
  view.env = ENV_PRESETS[key] ? key : 'obsidian';
  scene.background = new THREE.Color(p.bg);
  scene.fog = new THREE.Fog(p.fog[0], p.fog[1], p.fog[2]);
  keyLight.color.setHex(p.key[0]);
  keyLight.intensity = p.key[1] * LIGHT_SCALE;
  fillLight.color.setHex(p.fill[0]);
  fillLight.intensity = p.fill[1] * LIGHT_SCALE;
  rimLight.color.setHex(p.rim[0]);
  rimLight.intensity = p.rim[1] * LIGHT_SCALE;
  hemiLight.color.setHex(p.hemi[0]);
  hemiLight.groundColor.setHex(p.hemi[1]);
  hemiLight.intensity = p.hemi[2] * LIGHT_SCALE;
  scene.environmentIntensity = p.envIntensity * ENV_SCALE * tuning.env;
  renderer.toneMappingExposure = p.exposure * EXPOSURE_SCALE * tuning.exposure;
  shadowFloor.material.opacity = p.shadowOpacity;
  gridMat.uniforms.uColorMinor.value.setHex(p.gridColor);
  gridMat.uniforms.uColorMajor.value.setHex(p.gridColor);
  gridMat.uniforms.uOpacity.value = Math.min(1, p.gridOpacity * tuning.gridOpacity);
  requestRender();
  hooks.onEnv(p.label);
}
applyEnv('obsidian');



/* ---------- Camera framing, shadows, selection helper, resize, loop ---------- */
export function fitShadowFrustum() {
  const b = computeWorldBounds(modelRoot);
  const extent = Math.max(0.6, Math.max(b.size[0], b.size[1], b.size[2]) * 1.45);
  const sc = keyLight.shadow.camera;
  sc.left = -extent; sc.right = extent; sc.top = extent; sc.bottom = -extent;
  sc.near = Math.min(0.5, extent * 0.05);
  sc.far = extent * 5 + 25;
  keyLight.target.position.set(b.center[0], b.center[1], b.center[2]);
  keyLight.target.updateMatrixWorld();
  sc.updateProjectionMatrix();
}

export const VIEW_DIRS = {
  iso: [0.75, 0.52, 0.85], front: [0, 0.12, 1], back: [0, 0.12, -1],
  right: [1, 0.12, 0], left: [-1, 0.12, 0], top: [0, 1, 0.001],
};

// Smooth camera moves. Gentle-motion mode (and the first frame) jump instead of gliding.
let fly = null;
function flyTo(pos, target, instant = false) {
  const gentle = document.documentElement.dataset.motion === 'gentle';
  if (instant || gentle) {
    fly = null;
    camera.position.copy(pos);
    controls.target.copy(target);
    controls.update();
    return;
  }
  fly = { t0: performance.now(), dur: 420, p0: camera.position.clone(), t0v: controls.target.clone(), p1: pos.clone(), t1: target.clone() };
}
function stepFly() {
  if (!fly) return;
  const k = Math.min(1, (performance.now() - fly.t0) / fly.dur);
  const e = 1 - Math.pow(1 - k, 3);
  camera.position.lerpVectors(fly.p0, fly.p1, e);
  controls.target.lerpVectors(fly.t0v, fly.t1, e);
  if (k >= 1) fly = null;
}
controls.addEventListener('start', () => { fly = null; });
export function cancelFly() { fly = null; }

export function frameObject(obj, viewName = 'iso', instant = false) {
  const b = computeWorldBounds(obj);
  const maxDim = Math.max(b.size[0], b.size[1], b.size[2], 0.5);
  // Scale clip planes and zoom limits to the model so small models are never sliced by the near plane.
  camera.near = THREE.MathUtils.clamp(maxDim / 800, 0.002, 0.05);
  camera.updateProjectionMatrix();
  controls.minDistance = Math.max(camera.near * 4, 0.02);
  const dist = (maxDim / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))) * 1.65;
  const dir = new THREE.Vector3(...(VIEW_DIRS[viewName] || VIEW_DIRS.iso)).normalize();
  const target = new THREE.Vector3(b.center[0], b.center[1], b.center[2]);
  flyTo(target.clone().addScaledVector(dir, dist), target, instant);
}

export function updateSelectionHelper() {
  const primary = state.selected[state.selected.length - 1];
  if (primary && primary.parent) {
    selectionBox.setFromObject(primary);
    selectionBox.visible = true;
  } else {
    selectionBox.visible = false;
  }
  requestRender();
}

export function handleResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloomPass.setSize(w, h);
  webglPass.uniforms.uTexel.value.set(1 / Math.max(1, renderer.domElement.width), 1 / Math.max(1, renderer.domElement.height));
  requestRender();
}

/* ---------- On-demand rendering ----------
   Redrawing a still scene 60 times a second burns battery and heats tablets for no benefit.
   The loop now renders only when something actually changed: the camera moved, a fly or
   autorotate is running, a redraw was requested, or the user interacted in the last moment.
   Every mutation path calls requestRender(), and a short window after any input covers
   live edits (sliders, colour pickers) so nothing can ever look stale. */
export function renderFrame(force = false) {
  stepFly();
  const moved = controls.update();
  if (selectionBox.visible) selectionBox.update();
  const animating = moved || controls.autoRotate || !!fly || performance.now() < renderUntil;
  if (force === true || needsRender || animating) {
    const useComposer = view.bloom || webglPass.enabled;
    if (useComposer) {
      // Keep the bloom toggle honest when the composer is running only for the WebGL lab.
      bloomPass.enabled = view.bloom;
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
    needsRender = false;
  }
}

export function startLoop() {
  // Resize is debounced: every composer.setSize() reallocates render targets.
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(handleResize, 90);
  });
  const poke = () => requestRender(900);
  for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'input', 'change']) {
    window.addEventListener(ev, poke, { passive: true });
  }
  renderer.setAnimationLoop(renderFrame);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); renderer.setAnimationLoop(null); });
  canvas.addEventListener('webglcontextrestored', () => { handleResize(); renderer.setAnimationLoop(renderFrame); });
}
