// Custom resize handles.
//
// A hand-drawn overlay instead of a stock three.js gizmo: one dotted shaft per axis with a chunky
// arrow head, and a dot-matrix grip at the far corner for uniform scaling. Every handle is plain DOM
// so it inherits the bench look — dotted shafts, pixel pips, the same accent palette as the switch.
import * as THREE from 'three';
import { camera, canvas, requestRender } from '../render/stage.js';
import { modelRoot } from '../engine/scene-graph.js';
import { modelSize, resizeModel, formatSize } from '../engine/resize.js';
import { refreshAll, history } from '../scene-ops.js';
import { state } from '../state.js';

const STORE = 'bench.resizeHandles';
const AXES = [
  { key: 'x', label: 'W', vec: new THREE.Vector3(1, 0, 0), cls: 'rz-x' },
  { key: 'y', label: 'H', vec: new THREE.Vector3(0, 1, 0), cls: 'rz-y' },
  { key: 'z', label: 'D', vec: new THREE.Vector3(0, 0, 1), cls: 'rz-z' },
];

let layer = null;
let enabled = false;
let raf = 0;
let drag = null;
const parts = {};
const box = new THREE.Box3();
const center = new THREE.Vector3();
const size = new THREE.Vector3();
const tmp = new THREE.Vector3();
const corner = new THREE.Vector3();

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Viewport bounds that keep a handle reachable under the top bar and the dock. */
function bounds() {
  const r = canvas.getBoundingClientRect();
  return { left: r.left + 62, right: r.right - 62, top: r.top + 92, bottom: r.bottom - 96 };
}
const clampedX = (v) => clamp(v, bounds().left, bounds().right);
const clampedY = (v) => clamp(v, bounds().top, bounds().bottom);

function project(point) {
  tmp.copy(point).project(camera);
  const rect = canvas.getBoundingClientRect();
  return {
    x: (tmp.x * 0.5 + 0.5) * rect.width + rect.left,
    y: (-tmp.y * 0.5 + 0.5) * rect.height + rect.top,
    visible: tmp.z > -1 && tmp.z < 1,
  };
}

function build() {
  layer = document.getElementById('resizeLayer');
  if (!layer || layer.dataset.ready) return;
  layer.dataset.ready = '1';
  layer.innerHTML = `
    <div class="rz-handle rz-uniform" data-kind="uniform" title="Drag to resize the whole model">
      <span class="rz-grip" aria-hidden="true">${'<span class="rz-pip"></span>'.repeat(9)}</span>
      <span class="rz-tag" data-tag="uniform">Drag to resize</span>
    </div>
    ${AXES.map(a => `
      <div class="rz-axis ${a.cls}" data-kind="axis" data-axis="${a.key}">
        <span class="rz-shaft" aria-hidden="true"></span>
        <button class="rz-head" type="button" aria-label="Resize ${a.label}" title="Drag to resize ${a.label}">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path class="rz-arrow" d="M3 12h11M10.5 6.5L17 12l-6.5 5.5"/>
            <circle class="rz-dot" cx="4.5" cy="12" r="1.6"/>
          </svg>
          <span class="rz-tag">${a.label}</span>
        </button>
      </div>`).join('')}`;
  for (const el of layer.querySelectorAll('[data-kind="axis"]')) {
    parts[el.dataset.axis] = el;
    el.querySelector('.rz-head').addEventListener('pointerdown', (e) => startDrag(e, 'axis', el.dataset.axis));
  }
  parts.uniform = layer.querySelector('[data-kind="uniform"]');
  parts.uniform.addEventListener('pointerdown', (e) => startDrag(e, 'uniform'));
}

function startDrag(e, kind, axis = null) {
  if (e.button !== undefined && e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  const start = modelSize(modelRoot);
  if (!start.x) return;
  box.setFromObject(modelRoot);
  box.getCenter(center);
  const centerScreen = project(center);
  const detail = { kind, axis, start: start.clone(), centerScreen, moved: false, pushed: false };
  detail.dist0 = Math.max(24, Math.hypot(e.clientX - centerScreen.x, e.clientY - centerScreen.y));
  if (kind === 'axis') {
    const vec = AXES.find(a => a.key === axis).vec;
    const surface = project(tmp.copy(center).add(vec.clone().multiplyScalar(start[axis] / 2)));
    const dir = { x: surface.x - centerScreen.x, y: surface.y - centerScreen.y };
    const len = Math.hypot(dir.x, dir.y) || 1;
    detail.ux = dir.x / len;
    detail.uy = dir.y / len;
    // Pointer distance from the centre maps straight to scale, so the head follows the cursor.
    detail.d0 = Math.max(10, (e.clientX - centerScreen.x) * detail.ux + (e.clientY - centerScreen.y) * detail.uy);
  }
  drag = detail;
  layer.classList.add('dragging');
  e.target.setPointerCapture?.(e.pointerId);
  e.target.addEventListener('pointermove', onMove);
  e.target.addEventListener('pointerup', onUp);
  e.target.addEventListener('pointercancel', onUp);
}

function onMove(e) {
  if (!drag) return;
  const dx = e.clientX - drag.centerScreen.x;
  const dy = e.clientY - drag.centerScreen.y;
  let factor = 1;
  if (drag.kind === 'uniform') {
    factor = clamp(Math.hypot(dx, dy) / drag.dist0, 0.02, 50);
  } else {
    const along = dx * drag.ux + dy * drag.uy;
    factor = clamp(along / drag.d0, 0.02, 50);
  }
  if (!drag.pushed) { history.push(); drag.pushed = true; }
  const target = {};
  if (drag.kind === 'uniform') {
    target.x = drag.start.x * factor;
    target.y = drag.start.y * factor;
    target.z = drag.start.z * factor;
  } else {
    target[drag.axis] = drag.start[drag.axis] * factor;
  }
  resizeModel(target, modelRoot);
  drag.moved = true;
  const now = modelSize(modelRoot);
  if (drag.kind === 'uniform') {
    parts.uniform.querySelector('[data-tag="uniform"]').textContent = formatSize(now);
  } else {
    parts[drag.axis].querySelector('.rz-tag').textContent =
      `${AXES.find(a => a.key === drag.axis).label} ${now[drag.axis].toFixed(2)}`;
  }
  requestRender();
}

function onUp(e) {
  if (!drag) return;
  e.target.releasePointerCapture?.(e.pointerId);
  e.target.removeEventListener('pointermove', onMove);
  e.target.removeEventListener('pointerup', onUp);
  e.target.removeEventListener('pointercancel', onUp);
  const moved = drag.moved;
  const kind = drag.kind;
  drag = null;
  layer.classList.remove('dragging');
  if (moved) {
    document.dispatchEvent(new CustomEvent('model-resized', { detail: { kind } }));
    const now = modelSize(modelRoot);
    if (kind === 'uniform') parts.uniform.querySelector('[data-tag="uniform"]').textContent = 'Drag to resize';
    else for (const a of AXES) parts[a.key].querySelector('.rz-tag').textContent = a.label;
    refreshAll();
    requestRender();
    document.dispatchEvent(new CustomEvent('model-size-note', { detail: { text: `Model resized to ${formatSize(now)}` } }));
  }
}

function place() {
  if (!enabled || !layer) return;
  // Only surface the handles while something is selected, so the viewport stays clean.
  const active = state.selected.length > 0;
  layer.classList.toggle('shown', active);
  if (!active) return;
  box.setFromObject(modelRoot);
  if (box.isEmpty()) { layer.classList.add('empty'); return; }
  layer.classList.remove('empty');
  box.getCenter(center);
  box.getSize(size);
  const c = project(center);
  const max = box.max;
  const min = box.min;
  const uni = project(corner.set(max.x, min.y, max.z));
  // Nudge the uniform grip outwards so it sits clear of the model silhouette.
  const udx = uni.x - c.x;
  const udy = uni.y - c.y;
  const ulen = Math.hypot(udx, udy) || 1;
  const uOff = ulen > 1 ? 34 : 0;
  const ux = clampedX(uni.x + (udx / ulen) * uOff);
  const uy = clampedY(uni.y + (udy / ulen) * uOff);
  parts.uniform.style.transform = `translate3d(${ux - 23}px, ${uy - 23}px, 0)`;
  parts.uniform.classList.toggle('behind', !uni.visible || !c.visible);

  const reach = 0.3 * Math.max(size.x, size.y, size.z);
  for (const a of AXES) {
    const el = parts[a.key];
    const surface = project(tmp.copy(center).add(a.vec.clone().multiplyScalar(size[a.key] / 2)));
    const raw = project(corner.copy(center).add(a.vec.clone().multiplyScalar(size[a.key] / 2 + reach)));
    // Keep the head inside the viewport so every axis stays grabbable at any zoom.
    let dx = raw.x - surface.x;
    let dy = raw.y - surface.y;
    let t = 1;
    if (dx > 0.01) t = Math.min(t, (clampedX(1e4) - surface.x) / dx);
    if (dx < -0.01) t = Math.min(t, (clampedX(-1e4) - surface.x) / dx);
    if (dy > 0.01) t = Math.min(t, (clampedY(1e4) - surface.y) / dy);
    if (dy < -0.01) t = Math.min(t, (clampedY(-1e4) - surface.y) / dy);
    t = clamp(t, 0.15, 1);
    dx *= t;
    dy *= t;
    const len = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx) * 180 / Math.PI;
    el.style.transform = `translate3d(${surface.x}px, ${surface.y}px, 0) rotate(${angle}deg)`;
    el.style.setProperty('--rz-angle', `${angle}deg`);
    el.style.width = `${Math.max(26, len)}px`;
    el.classList.toggle('behind', !c.visible || !raw.visible || !surface.visible || len < 14);
  }
}

function loop() {
  if (!enabled) return;
  place();
  raf = requestAnimationFrame(loop);
}

/** Turn the handles on or off; the choice is remembered. */
export function setResizeHandles(on) {
  build();
  enabled = Boolean(on);
  if (layer) layer.classList.toggle('on', enabled);
  const toggle = document.getElementById('resizeHandlesSwitch');
  if (toggle) toggle.checked = enabled;
  cancelAnimationFrame(raf);
  if (enabled) { place(); raf = requestAnimationFrame(loop); }
  try { localStorage.setItem(STORE, enabled ? '1' : '0'); } catch { /* private mode */ }
  return enabled;
}

export function resizeHandlesOn() {
  return enabled;
}

export function initResizeHandles() {
  build();
  let on = true;
  try { const saved = localStorage.getItem(STORE); if (saved === '0') on = false; } catch { /* private mode */ }
  setResizeHandles(on);
  // Keep the handles glued to the model while the camera moves or the scene changes.
  const settle = () => { if (enabled) place(); };
  for (const ev of ['wheel', 'pointerup', 'pointermove']) canvas.addEventListener(ev, settle, { passive: true });
  window.addEventListener('resize', settle);
}
