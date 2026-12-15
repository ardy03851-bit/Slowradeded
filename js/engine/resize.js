// Whole-model resizing.
//
// The bench builds everything under a single root, so scaling that root changes the model as one
// piece — parts keep their relative sizes and positions, materials, UVs and normals are untouched
// because nothing but the root transform changes.
import * as THREE from 'three';
import { modelRoot } from './scene-graph.js';

const _box = new THREE.Box3();
const _size = new THREE.Vector3();

/** World-space size of the whole model, or a zero vector when the scene is empty. */
export function modelSize(root = modelRoot) {
  root.updateMatrixWorld(true);
  _box.setFromObject(root);
  if (_box.isEmpty()) return new THREE.Vector3(0, 0, 0);
  return _box.getSize(_size.clone());
}

const safe = (v) => Number.isFinite(Number(v)) && Number(v) > 0;

/**
 * Resize the whole model to an exact size in scene units.
 * Axes with a missing or invalid target are left at their current size, so callers can change one
 * dimension without disturbing the others.
 * @param {{x?:number,y?:number,z?:number}} target
 * @returns {{before:THREE.Vector3, after:THREE.Vector3, factor:THREE.Vector3}|null}
 */
export function resizeModel(target = {}, root = modelRoot) {
  const before = modelSize(root);
  if (!before.x || !before.y || !before.z) return null;
  const factor = new THREE.Vector3(
    safe(target.x) ? Number(target.x) / before.x : 1,
    safe(target.y) ? Number(target.y) / before.y : 1,
    safe(target.z) ? Number(target.z) / before.z : 1,
  );
  if (![factor.x, factor.y, factor.z].every(Number.isFinite)) return null;
  root.scale.multiply(factor);
  root.updateMatrixWorld(true);
  return { before, after: modelSize(root), factor };
}

/** Scale the model uniformly so its largest dimension equals `size`. */
export function resizeModelUniform(size, root = modelRoot) {
  const before = modelSize(root);
  const largest = Math.max(before.x, before.y, before.z);
  if (!largest || !safe(size)) return null;
  const k = Number(size) / largest;
  root.scale.multiplyScalar(k);
  root.updateMatrixWorld(true);
  return { before, after: modelSize(root), factor: new THREE.Vector3(k, k, k) };
}

/** Back to the authored scale. */
export function resetModelScale(root = modelRoot) {
  root.scale.set(1, 1, 1);
  root.updateMatrixWorld(true);
  return modelSize(root);
}

/** Human-readable size, e.g. "1.24 × 0.80 × 1.24". */
export function formatSize(size) {
  const n = (v) => (Math.abs(v) >= 100 ? v.toFixed(1) : v.toFixed(2));
  return `${n(size.x)} × ${n(size.y)} × ${n(size.z)}`;
}
