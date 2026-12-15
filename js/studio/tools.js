// Pointer tools for the Studio viewport: select, move, rotate, scale and a camera hand.
//
// Works with mouse, pen and touch through pointer events. Dragging an object never fights the orbit
// controls: the camera is paused the moment a tool starts acting on a selection.
import * as THREE from 'three';
import { canvas, camera, controls, requestRender } from './stage.js';
import { docState, select, selectAll, pushHistory, translateBy, rotateBy, scaleBy } from './doc.js';

export const toolState = { mode: 'select' };
export const TOOL_MODES = ['select', 'move', 'rotate', 'scale', 'pan'];

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const plane = new THREE.Plane();
const hitPoint = new THREE.Vector3();
const startPoint = new THREE.Vector3();
const lastPoint = new THREE.Vector3();
let drag = null;
let down = null;
let hoverRaf = 0;

export function pickAt(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(docState.objects.filter((o) => o.visible), false);
  return hits.length ? hits[0].object : null;
}

export function setTool(mode) {
  toolState.mode = TOOL_MODES.includes(mode) ? mode : 'select';
  controls.enabled = true;
  canvas.style.cursor = toolState.mode === 'pan' ? 'grab' : toolState.mode === 'select' ? 'default' : 'move';
  document.dispatchEvent(new CustomEvent('studio-tool', { detail: toolState.mode }));
}

function dragPlaneFor(mesh) {
  const centre = new THREE.Vector3();
  if (mesh) new THREE.Box3().setFromObject(mesh).getCenter(centre);
  else centre.copy(controls.target);
  const normal = camera.getWorldDirection(new THREE.Vector3());
  plane.setFromNormalAndCoplanarPoint(normal, centre);
  return centre;
}

function pointerOnPlane(clientX, clientY, out) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  return raycaster.ray.intersectPlane(plane, out);
}

function onPointerDown(e) {
  if (e.button !== undefined && e.button !== 0) return;
  const hit = pickAt(e.clientX, e.clientY);
  down = { x: e.clientX, y: e.clientY, hit, moved: false, additive: e.shiftKey || e.metaKey || e.ctrlKey };

  if (toolState.mode === 'select') {
    if (hit && !down.additive && !docState.selection.includes(hit)) select(hit);
    return;
  }
  if (toolState.mode === 'pan') {
    canvas.style.cursor = 'grabbing';
    return;
  }

  const target = hit || (docState.selection.length ? docState.selection[0] : null);
  if (!target) return;
  if (!docState.selection.includes(target)) select(target, { additive: down.additive });
  if (!docState.selection.length) return;

  dragPlaneFor(target);
  pointerOnPlane(e.clientX, e.clientY, startPoint);
  lastPoint.copy(startPoint);
  drag = {
    mode: toolState.mode,
    historyPushed: false,
  };
  controls.enabled = false;
  try { canvas.setPointerCapture?.(e.pointerId); } catch { /* pointer already gone */ }
  e.preventDefault();
}

function ensureHistory() {
  if (drag && !drag.historyPushed) {
    pushHistory();
    drag.historyPushed = true;
  }
}

function onPointerMove(e) {
  if (down) {
    const dx = e.clientX - down.x;
    const dy = e.clientY - down.y;
    if (Math.hypot(dx, dy) > 4) down.moved = true;
    if (toolState.mode === 'select' && !drag) {
      const hovered = pickAt(e.clientX, e.clientY);
      if (hovered) canvas.style.cursor = 'pointer';
      else if (toolState.mode === 'select') canvas.style.cursor = 'default';
    }
  }
  if (!drag) return;

  if (drag.mode === 'move') {
    if (!pointerOnPlane(e.clientX, e.clientY, hitPoint)) return;
    const delta = hitPoint.clone().sub(lastPoint);
    if (docState.snap) {
      const step = docState.snapStep || 0.25;
      delta.x = Math.round(delta.x / step) * step;
      delta.y = Math.round(delta.y / step) * step;
      delta.z = Math.round(delta.z / step) * step;
    }
    if (delta.lengthSq() > 1e-10) {
      ensureHistory();
      translateBy(delta);
      lastPoint.add(delta);
    }
    return;
  }

  if (drag.mode === 'rotate') {
    const dx = e.clientX - down.x - (drag.rotBaseX || 0);
    const dy = e.clientY - down.y - (drag.rotBaseY || 0);
    let turned = false;
    if (Math.abs(dx) > 1.5) {
      ensureHistory();
      rotateBy(new THREE.Euler(0, dx * 0.008, 0));
      drag.rotBaseX = (drag.rotBaseX || 0) + dx;
      turned = true;
    }
    if (Math.abs(dy) > 1.5) {
      ensureHistory();
      rotateBy(new THREE.Euler(dy * 0.006, 0, 0));
      drag.rotBaseY = (drag.rotBaseY || 0) + dy;
      turned = true;
    }
    if (turned) requestRender();
    return;
  }

  if (drag.mode === 'scale') {
    const dx = e.clientX - down.x;
    const dy = e.clientY - down.y;
    const factor = Math.max(0.05, Math.min(20, 1 + (dx - dy) / 260));
    const applied = factor / (drag.lastFactor || 1);
    if (Math.abs(applied - 1) > 0.001) {
      ensureHistory();
      scaleBy(applied);
      drag.lastFactor = factor;
    }
  }
}

function onPointerUp(e) {
  if (drag) {
    controls.enabled = true;
    canvas.style.cursor = toolState.mode === 'pan' ? 'grab' : 'move';
    drag = null;
    requestRender();
  }
  if (down) {
    if (toolState.mode === 'select' && !down.moved) {
      if (down.hit) select(down.hit, { additive: down.additive });
      else if (!down.additive) select(null);
    }
    down = null;
  }
  try { canvas.releasePointerCapture?.(e.pointerId); } catch { /* pointer already gone */ }
}

function onDoubleClick() {
  selectAll();
}

export function initTools() {
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('dblclick', onDoubleClick);
  window.addEventListener('beforeunload', () => cancelAnimationFrame(hoverRaf));
  setTool('select');
}
