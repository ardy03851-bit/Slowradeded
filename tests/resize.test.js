import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { modelSize, resizeModel, resizeModelUniform, resetModelScale, formatSize } from '../js/engine/resize.js';

/** A 2 × 1 × 4 model made of two parts, so we can prove parts move as one piece. */
function buildModel() {
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 4), new THREE.MeshStandardMaterial());
  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), new THREE.MeshStandardMaterial());
  cap.position.set(0, 0.7, 0);
  root.add(body, cap);
  root.updateMatrixWorld(true);
  return root;
}

test('modelSize measures the whole model in world units', () => {
  const size = modelSize(buildModel());
  assert.ok(Math.abs(size.x - 2) < 1e-6);
  assert.ok(Math.abs(size.y - 1.4) < 1e-6); // box (1) plus the 0.4 cap sitting on top
  assert.ok(Math.abs(size.z - 4) < 1e-6);
});

test('resizeModel hits an exact target size on the axes given', () => {
  const root = buildModel();
  const res = resizeModel({ x: 4 }, root);
  assert.ok(res);
  const size = modelSize(root);
  assert.ok(Math.abs(size.x - 4) < 1e-6);
  assert.ok(Math.abs(size.y - 1.4) < 1e-6, 'axes without a target keep their size');
  assert.ok(Math.abs(size.z - 4) < 1e-6);

  const cap = root.children[1];
  assert.ok(Math.abs(cap.getWorldPosition(new THREE.Vector3()).y - 0.7) < 1e-6, 'parts keep their place on untouched axes');
});

test('resizeModel leaves geometry, materials and relative part scale untouched', () => {
  const root = buildModel();
  const geom = root.children[0].geometry;
  const posBefore = geom.attributes.position.array.slice();
  resizeModel({ y: 2.5 }, root);
  assert.deepEqual(Array.from(geom.attributes.position.array), Array.from(posBefore));
  assert.equal(root.children[0].material.type, 'MeshStandardMaterial');
  assert.ok(Math.abs(root.children[1].scale.y - 1) < 1e-9);
});

test('resizeModel ignores missing or invalid targets', () => {
  const root = buildModel();
  const before = modelSize(root).clone();
  resizeModel({ x: 0, y: -3, z: 'nope' }, root);
  const after = modelSize(root);
  assert.ok(Math.abs(after.x - before.x) < 1e-9);
  assert.ok(Math.abs(after.y - before.y) < 1e-9);
  assert.ok(Math.abs(after.z - before.z) < 1e-9);
});

test('resizeModelUniform makes the largest dimension the requested size', () => {
  const root = buildModel();
  resizeModelUniform(2, root);
  const size = modelSize(root);
  assert.ok(Math.abs(size.z - 2) < 1e-6);
  assert.ok(Math.abs(size.x - 1) < 1e-6);
  assert.ok(Math.abs(size.y - 0.7) < 1e-6);
});

test('resetModelScale returns to the authored size', () => {
  const root = buildModel();
  const before = modelSize(root).clone();
  resizeModel({ x: 9, y: 9, z: 9 }, root);
  resetModelScale(root);
  const after = modelSize(root);
  assert.ok(Math.abs(after.x - before.x) < 1e-6);
  assert.ok(Math.abs(after.y - before.y) < 1e-6);
  assert.ok(Math.abs(after.z - before.z) < 1e-6);
});

test('formatSize prints two decimals for small sizes and one for large', () => {
  assert.equal(formatSize(new THREE.Vector3(1.2, 0.5, 12.345)), '1.20 × 0.50 × 12.35');
  assert.equal(formatSize(new THREE.Vector3(123.456, 0.5, 0)), '123.5 × 0.50 × 0.00');
});
