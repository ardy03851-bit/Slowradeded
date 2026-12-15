// Studio document: the scene graph, selection, undo history and the editing operations.
//
// Objects are plain three.js meshes under one root, so imports, booleans and decimation all work
// on the same representation. History captures geometry, material and transform per object, which
// keeps every operation (including boolean results) undoable.
import * as THREE from 'three';
import { Brush, Evaluator, ADDITION, SUBTRACTION, INTERSECTION } from 'three-bvh-csg';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, requestRender, updateSelectionBox } from './stage.js';
import { makeShapeGeometry, shapeById } from './shapes.js';
import { materialFromPreset, applyPreset, DEFAULT_PRESET } from './materials.js';
import { ensureCSGReady } from '../engine/geometry.js';
import { SimplifyModifier } from 'three/addons/modifiers/SimplifyModifier.js';

export const root = new THREE.Group();
root.name = 'StudioRoot';
scene.add(root);

export const docState = {
  objects: [],
  selection: [],
  detail: 1,
  snap: true,
  snapStep: 0.25,
  name: 'Untitled model',
};

let idCounter = 1;
const listeners = new Set();
const undoStack = [];
const redoStack = [];
const HISTORY_LIMIT = 40;
let historyLocked = false;

export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function emitChange(reason = 'change') {
  for (const fn of listeners) fn(reason);
  updateSelectionBox(docState.selection);
  requestRender();
}

const tris = (geometry) => {
  if (!geometry) return 0;
  const count = geometry.index ? geometry.index.count : geometry.attributes.position?.count || 0;
  return Math.round(count / 3);
};

/* ---------- History ---------- */

/** Materials can be arrays, a single material, or missing on odd imports. */
const cloneMaterial = (mat) => (Array.isArray(mat)
  ? mat.map((m) => (m && m.clone ? m.clone() : null))
  : (mat && mat.clone ? mat.clone() : null));

function snapshot() {
  return docState.objects.map((mesh) => ({
    id: mesh.userData.uid,
    name: mesh.name,
    geometry: mesh.geometry ? mesh.geometry.clone() : new THREE.BoxGeometry(1, 1, 1),
    material: cloneMaterial(mesh.material),
    matrix: mesh.matrix.clone(),
    visible: mesh.visible,
    shapeId: mesh.userData.shapeId || null,
  }));
}

function disposeMesh(mesh) {
  mesh.geometry?.dispose?.();
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const m of mats) m?.dispose?.();
}

function applySnapshot(state) {
  for (const mesh of docState.objects) {
    root.remove(mesh);
    disposeMesh(mesh);
  }
  docState.objects = [];
  docState.selection = [];
  for (const item of state) {
    const material = Array.isArray(item.material)
      ? item.material.map((m) => (m && m.clone ? m.clone() : null))
      : (item.material && item.material.clone ? item.material.clone() : new THREE.MeshStandardMaterial({ color: 0xdce2ec }));
    const mesh = new THREE.Mesh(item.geometry.clone(), material);
    mesh.name = item.name;
    mesh.matrixAutoUpdate = true;
    mesh.matrix.copy(item.matrix);
    mesh.visible = item.visible;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { uid: item.id, shapeId: item.shapeId };
    item.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
    root.add(mesh);
    docState.objects.push(mesh);
  }
  if (!historyLocked) emitChange('history');
}

/** Capture the current document before a mutation. */
export function pushHistory() {
  if (historyLocked) return;
  undoStack.push(snapshot());
  if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
  redoStack.length = 0;
  document.dispatchEvent(new CustomEvent('studio-history'));
}

export function undo() {
  if (!undoStack.length) return false;
  historyLocked = true;
  const current = snapshot();
  const prev = undoStack.pop();
  redoStack.push(current);
  applySnapshot(prev);
  historyLocked = false;
  docState.selection = docState.selection.filter((m) => docState.objects.includes(m));
  emitChange('undo');
  document.dispatchEvent(new CustomEvent('studio-history'));
  return true;
}

export function redo() {
  if (!redoStack.length) return false;
  historyLocked = true;
  const current = snapshot();
  const next = redoStack.pop();
  undoStack.push(current);
  applySnapshot(next);
  historyLocked = false;
  emitChange('redo');
  document.dispatchEvent(new CustomEvent('studio-history'));
  return true;
}

export function canUndo() { return undoStack.length > 0; }
export function canRedo() { return redoStack.length > 0; }
export function resetHistory() { undoStack.length = 0; redoStack.length = 0; }

/* ---------- Selection ---------- */

export function select(mesh, { additive = false } = {}) {
  if (!mesh) {
    docState.selection = [];
  } else if (additive) {
    const i = docState.selection.indexOf(mesh);
    if (i >= 0) docState.selection.splice(i, 1);
    else docState.selection.push(mesh);
  } else {
    docState.selection = [mesh];
  }
  emitChange('select');
}

export function selectAll() {
  docState.selection = [...docState.objects];
  emitChange('select');
}

export function selected() {
  return docState.selection;
}

export function primary() {
  return docState.selection[0] || null;
}

/* ---------- Objects ---------- */

function placeOnGround(mesh) {
  const box = new THREE.Box3().setFromObject(mesh);
  if (box.isEmpty()) return;
  mesh.position.y += -box.min.y;
}

export function addShape(shapeId, opts = {}) {
  pushHistory();
  const shape = shapeById(shapeId);
  const geometry = makeShapeGeometry(shapeId, docState.detail);
  const material = materialFromPreset(opts.preset || DEFAULT_PRESET);
  const mesh = new THREE.Mesh(ensureCSGReady(geometry), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = uniqueName(shape ? shape.name : 'Object');
  mesh.userData = { uid: `obj_${idCounter++}`, shapeId };
  root.add(mesh);
  if (opts.position) mesh.position.fromArray(opts.position);
  else placeOnGround(mesh);
  if (opts.rotation) mesh.rotation.fromArray(opts.rotation);
  if (opts.scale) {
    if (Array.isArray(opts.scale)) mesh.scale.fromArray(opts.scale);
    else mesh.scale.setScalar(opts.scale);
  }
  docState.objects.push(mesh);
  select(mesh);
  emitChange('add');
  return mesh;
}

export function addMesh(mesh, name) {
  pushHistory();
  mesh.castShadow = mesh.castShadow !== false;
  mesh.receiveShadow = true;
  mesh.name = uniqueName(name || mesh.name || 'Imported');
  mesh.userData = { ...(mesh.userData || {}), uid: `obj_${idCounter++}`, imported: true };
  root.add(mesh);
  placeOnGround(mesh);
  docState.objects.push(mesh);
  select(mesh);
  emitChange('add');
  return mesh;
}

function uniqueName(base) {
  const root = String(base || 'Object').replace(/[_-]?\d+$/, '').trim() || 'Object';
  let n = 1;
  const taken = new Set(docState.objects.map((o) => o.name));
  let name = `${root} ${n}`;
  while (taken.has(name)) name = `${root} ${++n}`;
  return name;
}

export function rename(mesh, name) {
  if (!mesh) return;
  const clean = String(name || '').trim();
  if (!clean || clean === mesh.name) return;
  pushHistory();
  mesh.name = clean;
  emitChange('rename');
}

export function removeSelected() {
  if (!docState.selection.length) return 0;
  pushHistory();
  const gone = new Set(docState.selection);
  for (const mesh of gone) {
    root.remove(mesh);
    disposeMesh(mesh);
  }
  docState.objects = docState.objects.filter((o) => !gone.has(o));
  docState.selection = [];
  emitChange('remove');
  return gone.size;
}

export function duplicateSelected() {
  if (!docState.selection.length) return [];
  pushHistory();
  const copies = [];
  for (const src of docState.selection) {
    const mesh = new THREE.Mesh(src.geometry.clone(), src.material.clone());
    mesh.name = uniqueName(src.name);
    mesh.position.copy(src.position);
    mesh.quaternion.copy(src.quaternion);
    mesh.scale.copy(src.scale);
    mesh.position.x += 0.35;
    mesh.position.z += 0.35;
    mesh.castShadow = src.castShadow;
    mesh.receiveShadow = src.receiveShadow;
    mesh.visible = src.visible;
    mesh.userData = { ...src.userData, uid: `obj_${idCounter++}` };
    root.add(mesh);
    docState.objects.push(mesh);
    copies.push(mesh);
  }
  docState.selection = copies;
  emitChange('duplicate');
  return copies;
}

/**
 * Repeat the selection along X or around the selection centre, the way an array modifier does.
 * Each copy is a real object, so it can be edited, hidden or deleted on its own afterwards.
 */
export function arraySelected(count = 3, mode = 'line') {
  if (!docState.selection.length) return [];
  const sources = [...docState.selection];
  const box = new THREE.Box3();
  for (const src of sources) box.expandByObject(src);
  const size = box.getSize(new THREE.Vector3());
  const centre = box.getCenter(new THREE.Vector3());
  const step = Math.max(size.x, 0.4) * 1.2;
  const total = Math.max(2, Math.min(12, Math.round(count)));
  pushHistory();
  const made = [];
  const spin = new THREE.Quaternion();
  const axis = new THREE.Vector3(0, 1, 0);
  for (let i = 1; i < total; i++) {
    for (const src of sources) {
      const mesh = new THREE.Mesh(src.geometry.clone(), cloneMaterial(src.material));
      mesh.name = uniqueName(src.name);
      mesh.castShadow = src.castShadow;
      mesh.receiveShadow = src.receiveShadow;
      mesh.visible = src.visible;
      mesh.userData = { ...src.userData, uid: `obj_${idCounter++}` };
      if (mode === 'ring') {
        const angle = (Math.PI * 2 * i) / total;
        const offset = src.position.clone().sub(centre).applyAxisAngle(axis, angle);
        mesh.position.copy(centre).add(offset);
        spin.setFromAxisAngle(axis, angle);
        mesh.quaternion.copy(src.quaternion).premultiply(spin);
      } else {
        mesh.position.copy(src.position);
        mesh.position.x += step * i;
        mesh.quaternion.copy(src.quaternion);
      }
      mesh.scale.copy(src.scale);
      root.add(mesh);
      docState.objects.push(mesh);
      made.push(mesh);
    }
  }
  docState.selection = made;
  emitChange('array');
  return made;
}

export function toggleVisible(mesh) {
  if (!mesh) return;
  pushHistory();
  mesh.visible = !mesh.visible;
  emitChange('visible');
}

/* ---------- Transforms ---------- */

const round = (v) => Math.round(v * 1000) / 1000;

export function transformSelection({ position, rotation, scale }, { record = true } = {}) {
  if (!docState.selection.length) return;
  if (record) pushHistory();
  for (const mesh of docState.selection) {
    if (position) {
      mesh.position.x = round(position.x);
      mesh.position.y = round(position.y);
      mesh.position.z = round(position.z);
    }
    if (rotation) {
      mesh.rotation.x = THREE.MathUtils.degToRad(round(rotation.x));
      mesh.rotation.y = THREE.MathUtils.degToRad(round(rotation.y));
      mesh.rotation.z = THREE.MathUtils.degToRad(round(rotation.z));
    }
    if (scale) {
      mesh.scale.x = Math.max(0.001, round(scale.x));
      mesh.scale.y = Math.max(0.001, round(scale.y));
      mesh.scale.z = Math.max(0.001, round(scale.z));
    }
  }
  emitChange('transform');
}

export function nudgeSelection(dx, dy, dz) {
  if (!docState.selection.length) return;
  pushHistory();
  for (const mesh of docState.selection) {
    mesh.position.x += dx;
    mesh.position.y += dy;
    mesh.position.z += dz;
  }
  emitChange('transform');
}

export function translateBy(delta, { record = false } = {}) {
  if (!docState.selection.length) return;
  if (record) pushHistory();
  for (const mesh of docState.selection) {
    mesh.position.x += delta.x;
    mesh.position.y += delta.y;
    mesh.position.z += delta.z;
  }
  emitChange('transform');
}

export function rotateBy(delta, { record = false } = {}) {
  if (!docState.selection.length) return;
  if (record) pushHistory();
  for (const mesh of docState.selection) {
    mesh.rotation.x += delta.x;
    mesh.rotation.y += delta.y;
    mesh.rotation.z += delta.z;
  }
  emitChange('transform');
}

export function scaleBy(factor, { record = false } = {}) {
  if (!docState.selection.length) return;
  if (record) pushHistory();
  for (const mesh of docState.selection) {
    mesh.scale.x = Math.max(0.001, mesh.scale.x * factor);
    mesh.scale.y = Math.max(0.001, mesh.scale.y * factor);
    mesh.scale.z = Math.max(0.001, mesh.scale.z * factor);
  }
  emitChange('transform');
}

export function groundSelection() {
  if (!docState.selection.length) return;
  pushHistory();
  for (const mesh of docState.selection) {
    const box = new THREE.Box3().setFromObject(mesh);
    if (!box.isEmpty()) mesh.position.y += -box.min.y;
  }
  emitChange('transform');
}

export function resetTransform() {
  if (!docState.selection.length) return;
  pushHistory();
  for (const mesh of docState.selection) {
    mesh.rotation.set(0, 0, 0);
    mesh.scale.set(1, 1, 1);
  }
  emitChange('transform');
}

/* ---------- Materials ---------- */

export function setPreset(presetId) {
  if (!docState.selection.length) return;
  pushHistory();
  for (const mesh of docState.selection) applyPreset(mesh, presetId);
  emitChange('material');
}

/* ---------- Booleans ---------- */

const evaluator = new Evaluator();
evaluator.useGroups = false;

function brushOf(mesh) {
  const geom = ensureCSGReady(mesh.geometry.clone());
  geom.applyMatrix4(mesh.matrixWorld);
  const brush = new Brush(geom, mesh.material);
  brush.updateMatrixWorld(true);
  return brush;
}

export function booleanSelection(op) {
  if (docState.selection.length < 2) return null;
  const [a, b] = docState.selection;
  pushHistory();
  const ops = { union: ADDITION, subtract: SUBTRACTION, intersect: INTERSECTION };
  const result = evaluator.evaluate(brushOf(a), brushOf(b), ops[op] || ADDITION);
  if (!result || !result.geometry) return null;
  const geometry = ensureCSGReady(result.geometry);
  const mesh = new THREE.Mesh(geometry, a.material.clone());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = uniqueName(op === 'subtract' ? 'Cut' : op === 'intersect' ? 'Intersect' : 'Fused');
  mesh.userData = { uid: `obj_${idCounter++}`, shapeId: null, boolean: op };
  root.add(mesh);
  for (const src of [a, b]) {
    root.remove(src);
    disposeMesh(src);
  }
  docState.objects = docState.objects.filter((o) => o !== a && o !== b);
  docState.objects.push(mesh);
  docState.selection = [mesh];
  emitChange('boolean');
  return mesh;
}

/* ---------- Optimise ---------- */

export function weldSelected() {
  if (!docState.selection.length) return { before: 0, after: 0 };
  pushHistory();
  let before = 0, after = 0;
  for (const mesh of docState.selection) {
    if (!mesh.isMesh || !mesh.geometry?.attributes?.position) continue;
    before += tris(mesh.geometry);
    const merged = mergeVertices(mesh.geometry.clone());
    mesh.geometry.dispose();
    mesh.geometry = merged;
    after += tris(merged);
  }
  emitChange('optimise');
  return { before, after };
}

/** Decimate the selection to a target ratio with a shape-preservation check. */
export async function reduceSelected(ratio = 0.5) {
  if (!docState.selection.length) return { before: 0, after: 0, skipped: 0 };
  pushHistory();
  const modifier = new SimplifyModifier();
  let before = 0, after = 0, skipped = 0;
  for (const mesh of docState.selection) {
    if (!mesh.isMesh || !mesh.geometry?.attributes?.position) continue;
    const count = tris(mesh.geometry);
    before += count;
    if (count < 500) { skipped++; after += count; continue; }
    const src = ensureCSGReady(mesh.geometry.clone());
    const verts = src.attributes.position.count;
    const remove = Math.max(8, Math.floor(verts * (1 - Math.max(0.1, Math.min(0.9, ratio)))));
    try {
      const simplified = modifier.modify(src, remove);
      const triNow = tris(simplified);
      if (!simplified?.attributes?.position || triNow >= count * 0.94 || triNow < 20) { skipped++; after += count; continue; }
      simplified.computeBoundingBox();
      simplified.computeBoundingSphere();
      mesh.geometry.dispose();
      mesh.geometry = simplified;
      after += triNow;
    } catch {
      skipped++;
      after += count;
    }
  }
  emitChange('optimise');
  return { before, after, skipped };
}

/* ---------- Stats ---------- */

export function stats() {
  let triangles = 0, vertices = 0, parts = 0;
  for (const mesh of docState.objects) {
    if (!mesh.isMesh) continue;
    parts++;
    triangles += tris(mesh.geometry);
    vertices += mesh.geometry?.attributes?.position?.count || 0;
  }
  return { objects: docState.objects.length, parts, triangles, vertices };
}

export function deleteAll() {
  if (!docState.objects.length) return;
  pushHistory();
  for (const mesh of [...docState.objects]) {
    root.remove(mesh);
    disposeMesh(mesh);
  }
  docState.objects = [];
  docState.selection = [];
  emitChange('clear');
}

/** Give every object a fresh id after restoring a saved document, so later objects cannot collide. */
export function reassignIds() {
  for (const mesh of docState.objects) mesh.userData = { ...(mesh.userData || {}), uid: `obj_${idCounter++}` };
}

export function setDetail(detail) {
  docState.detail = Math.max(0.4, Math.min(2, Number(detail) || 1));
}

export function allBounds() {
  const box = new THREE.Box3();
  for (const mesh of docState.objects) if (mesh.visible) box.expandByObject(mesh);
  return box;
}

export { tris as triangleCount };
