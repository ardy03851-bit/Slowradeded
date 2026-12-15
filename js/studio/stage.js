// Studio viewport: renderer, camera, lighting moods, shadow floor, grid and selection outline.
//
// Kept deliberately separate from the bench stage so the editor can frame and light a single model
// without the bench's cinematic grading stack, which keeps it fast on tablets.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const canvas = document.getElementById('studioCanvas');
export const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  alpha: false,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;

export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.05, 300);
camera.position.set(3.1, 2.3, 3.5);

export const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.rotateSpeed = 0.8;
controls.panSpeed = 0.8;
controls.zoomSpeed = 0.9;
controls.minDistance = 0.4;
controls.maxDistance = 60;
controls.maxPolarAngle = Math.PI * 0.495;
controls.target.set(0, 0.45, 0);

const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = envTex;

export const hemi = new THREE.HemisphereLight(0xbcd0ea, 0x11151b, 0.55);
scene.add(hemi);

export const keyLight = new THREE.DirectionalLight(0xfff4e8, 2.1);
keyLight.position.set(5, 8, 4);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.bias = -0.0004;
keyLight.shadow.camera.near = 0.5;
keyLight.shadow.camera.far = 40;
keyLight.shadow.camera.left = -8;
keyLight.shadow.camera.right = 8;
keyLight.shadow.camera.top = 8;
keyLight.shadow.camera.bottom = -8;
scene.add(keyLight);

export const rimLight = new THREE.DirectionalLight(0x9db9e0, 0.9);
rimLight.position.set(-6, 4, -5);
scene.add(rimLight);

const fill = new THREE.DirectionalLight(0xffffff, 0.35);
fill.position.set(-3, 2, 6);
scene.add(fill);

// Shadow catcher: invisible plane that only receives the key light's shadow.
export const shadowFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(80, 80),
  new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.32 }),
);
shadowFloor.rotation.x = -Math.PI / 2;
shadowFloor.receiveShadow = true;
shadowFloor.position.y = -0.001;
scene.add(shadowFloor);

export const grid = new THREE.GridHelper(24, 24, 0x6f7d90, 0x2b323c);
grid.material.transparent = true;
grid.material.opacity = 0.42;
grid.position.y = 0;
scene.add(grid);

export const axes = new THREE.Group();
const axisLine = (color, dir) => {
  const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), dir.clone().multiplyScalar(0.9)]);
  return new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.55 }));
};
axes.add(axisLine(0xe09272, new THREE.Vector3(1, 0, 0)));
axes.add(axisLine(0x7fd0ae, new THREE.Vector3(0, 0, 1)));
axes.visible = false;
scene.add(axes);

// Selection outline drawn as a unit cube we position and scale to the selection bounds.
export const selectionBox = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
  new THREE.LineBasicMaterial({ color: 0x8fb0dc, transparent: true, opacity: 0.85, depthTest: false }),
);
selectionBox.visible = false;
selectionBox.renderOrder = 5;
scene.add(selectionBox);

export const ENVIRONMENTS = {
  studio: { label: 'Studio', bg: 0x0e1117, key: 0xfff4e8, keyIntensity: 2.1, rim: 0x9db9e0, hemi: 0.55, fill: 0.35, exposure: 1.0, grid: 0x6f7d90, env: 1.0 },
  softbox: { label: 'Softbox', bg: 0x141922, key: 0xffffff, keyIntensity: 1.7, rim: 0xcfe0f5, hemi: 0.8, fill: 0.6, exposure: 1.05, grid: 0x7b8ca2, env: 1.15 },
  dusk: { label: 'Dusk', bg: 0x1a1520, key: 0xffc79a, keyIntensity: 2.3, rim: 0x7b7fd4, hemi: 0.34, fill: 0.22, exposure: 1.02, grid: 0x7c6a72, env: 0.85 },
  void: { label: 'Void', bg: 0x05070b, key: 0xdfeaff, keyIntensity: 2.6, rim: 0x6d8fc4, hemi: 0.18, fill: 0.1, exposure: 0.95, grid: 0x4a5566, env: 0.7 },
};
export const ENV_IDS = Object.keys(ENVIRONMENTS);
export const viewState = { env: 'studio', grid: true, wireframe: false, axes: false };

export function applyEnvironment(name) {
  const preset = ENVIRONMENTS[name] || ENVIRONMENTS.studio;
  viewState.env = Object.keys(ENVIRONMENTS).find((k) => ENVIRONMENTS[k] === preset) || 'studio';
  scene.background = new THREE.Color(preset.bg);
  keyLight.color.set(preset.key);
  keyLight.intensity = preset.keyIntensity;
  rimLight.color.set(preset.rim);
  hemi.intensity = preset.hemi;
  fill.intensity = preset.fill;
  renderer.toneMappingExposure = preset.exposure;
  grid.material.color.set(preset.grid);
  scene.environmentIntensity = preset.env;
  requestRender();
}

export function setGridVisible(on) {
  viewState.grid = Boolean(on);
  grid.visible = viewState.grid;
  requestRender();
}

export function setAxesVisible(on) {
  viewState.axes = Boolean(on);
  axes.visible = viewState.axes;
  requestRender();
}

let needsRender = true;
let rafId = 0;
export function requestRender() {
  needsRender = true;
  if (!rafId) rafId = requestAnimationFrame(tick);
}
controls.addEventListener('change', () => { needsRender = true; });

export function frameBox(box, instant = false) {
  if (!box || box.isEmpty()) return;
  const sphere = new THREE.Sphere();
  box.getBoundingSphere(sphere);
  const dir = camera.position.clone().sub(controls.target).normalize();
  // Fit the sphere in both axes: a portrait viewport is far narrower than it is tall.
  const vFov = (camera.fov * Math.PI) / 180;
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.2, camera.aspect));
  const fit = Math.min(vFov, hFov);
  const dist = Math.max((sphere.radius / Math.sin(fit / 2)) * 1.12, 1.4);
  const target = sphere.center.clone();
  const from = target.clone().add(dir.multiplyScalar(dist));
  if (instant) {
    camera.position.copy(from);
    controls.target.copy(target);
    controls.update();
    requestRender();
    return;
  }
  flyTo(from, target);
}

let fly = null;
export function flyTo(position, target, ms = 420) {
  fly = {
    start: performance.now(), ms,
    fromPos: camera.position.clone(), toPos: position.clone(),
    fromTarget: controls.target.clone(), toTarget: target.clone(),
  };
  cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(tick);
}

export function frameObject(object, instant = false) {
  const box = new THREE.Box3();
  if (object) box.setFromObject(object);
  frameBox(box, instant);
}

const VIEWS = {
  iso: new THREE.Vector3(1, 0.8, 1).normalize(),
  front: new THREE.Vector3(0, 0.12, 1).normalize(),
  back: new THREE.Vector3(0, 0.12, -1).normalize(),
  right: new THREE.Vector3(1, 0.12, 0).normalize(),
  top: new THREE.Vector3(0, 1, 0.001).normalize(),
};

export function setView(name) {
  const dir = VIEWS[name] || VIEWS.iso;
  const target = controls.target.clone();
  const dist = Math.max(2.4, camera.position.distanceTo(target));
  flyTo(target.clone().add(dir.clone().multiplyScalar(dist)), target);
}

export function selectionBounds(objects) {
  const box = new THREE.Box3();
  for (const o of objects || []) if (o) box.expandByObject(o);
  return box;
}

export function updateSelectionBox(objects) {
  if (!objects || objects.length === 0) {
    selectionBox.visible = false;
    requestRender();
    return;
  }
  const box = selectionBounds(objects);
  if (box.isEmpty()) {
    selectionBox.visible = false;
    requestRender();
    return;
  }
  const centre = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  selectionBox.position.copy(centre);
  selectionBox.scale.set(Math.max(0.001, size.x), Math.max(0.001, size.y), Math.max(0.001, size.z));
  selectionBox.visible = true;
  requestRender();
}

function tick() {
  rafId = 0;
  const now = performance.now();
  if (fly) {
    const t = Math.min(1, (now - fly.start) / fly.ms);
    const e = 1 - Math.pow(1 - t, 3);
    camera.position.lerpVectors(fly.fromPos, fly.toPos, e);
    controls.target.lerpVectors(fly.fromTarget, fly.toTarget, e);
    needsRender = true;
    if (t >= 1) fly = null;
  }
  const damped = controls.update();
  if (fly || damped) needsRender = true;
  if (needsRender) {
    renderer.render(scene, camera);
    needsRender = false;
  }
  // Keep the loop alive only while something is moving; requestRender() restarts it on demand.
  if (fly || damped) rafId = requestAnimationFrame(tick);
}

export function startLoop() {
  if (!rafId) rafId = requestAnimationFrame(tick);
  requestRender();
}

export function resizeViewport() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  requestRender();
}

export function wireframeAll(on) {
  viewState.wireframe = Boolean(on);
  scene.traverse((o) => {
    if (!o.isMesh || o === shadowFloor) return;
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) if (m && 'wireframe' in m) m.wireframe = viewState.wireframe;
  });
  requestRender();
}
