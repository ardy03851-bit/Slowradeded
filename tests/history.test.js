import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createHistory } from '../js/history.js';

const mk = (name) => { const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()); m.name = name; return m; };

test('undo/redo restores deletion, transforms and names', () => {
  const root = new THREE.Group();
  const a = mk('a'), b = mk('b');
  root.add(a, b);
  const h = createHistory(root);
  h.push(); root.remove(b);
  h.push(); a.position.set(3, 0, 0); a.name = 'moved';
  assert.equal(h.undo(), true);
  assert.equal(a.position.x, 0); assert.equal(a.name, 'a');
  assert.equal(root.children.length, 1);
  assert.equal(h.undo(), true);
  assert.deepEqual(root.children.map(c => c.name), ['a', 'b']);
  assert.equal(h.redo(), true); assert.equal(root.children.length, 1);
  assert.equal(h.redo(), true); assert.equal(a.name, 'moved');
  assert.equal(h.redo(), false);
});

test('detached objects stay alive while undoable and are disposed on reset', () => {
  const root = new THREE.Group();
  const a = mk('a'); root.add(a);
  let disposed = 0; a.geometry.addEventListener('dispose', () => disposed++);
  const h = createHistory(root);
  h.push(); root.remove(a);
  assert.equal(disposed, 0);
  h.reset();
  assert.equal(disposed, 1);
  assert.equal(h.canUndo(), false);
});

test('coalesced pushes collapse slider drags into one step', () => {
  const root = new THREE.Group(); const a = mk('a'); root.add(a);
  const h = createHistory(root);
  h.push(true); a.position.x = 1; h.push(true); a.position.x = 2;
  assert.equal(h.undo(), true); assert.equal(a.position.x, 0);
  assert.equal(h.undo(), false);
});

test('restoring a snapshot brings back replaced materials', () => {
  const root = new THREE.Group(); const a = mk('a'); root.add(a);
  const h = createHistory(root);
  const original = a.material;
  h.push(); a.material = new THREE.MeshStandardMaterial({ color: 0xff0000 });
  h.undo();
  assert.equal(a.material, original);
});

test('undo restores deep surface edits such as metalness and clearcoat', () => {
  const root = new THREE.Group();
  const m = new THREE.MeshPhysicalMaterial({ metalness: 0.2, roughness: 0.4, clearcoat: 0, thickness: 0.4, dispersion: 0, anisotropy: 0 });
  const a = new THREE.Mesh(new THREE.BoxGeometry(), m);
  root.add(a);
  const h = createHistory(root);
  h.push();
  m.metalness = 1; m.clearcoat = 0.8; m.flatShading = true; m.userData.roughness = 0.05;
  m.thickness = 2.5; m.dispersion = 1.2; m.anisotropy = 0.6; m.sheenRoughness = 0.3;
  m.iridescenceIOR = 2; m.specularIntensity = 0.4;
  h.undo();
  assert.equal(m.metalness, 0.2);
  assert.equal(m.clearcoat, 0);
  assert.equal(m.flatShading, false);
  assert.equal(m.userData.roughness, undefined);
  assert.equal(m.thickness, 0.4);
  assert.equal(m.dispersion, 0);
  assert.equal(m.anisotropy, 0);
  assert.equal(m.sheenRoughness, 1);
  assert.equal(m.iridescenceIOR, 1.3);
  assert.equal(m.specularIntensity, 1);
});

test('undo restores material colours and emissive changes', () => {
  const root = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x224466 });
  root.add(new THREE.Mesh(new THREE.BoxGeometry(), m));
  const h = createHistory(root);
  h.push();
  m.color.set(0xff0000);
  m.emissive.set(0x00ff00);
  m.emissiveIntensity = 2;
  h.undo();
  assert.equal(m.color.getHex(), 0x224466);
  assert.equal(m.emissive.getHex(), 0x000000);
  assert.equal(m.emissiveIntensity, 1);
});

test('undo restores whole-model scale on the scene root', () => {
  const root = new THREE.Group();
  root.add(mk('part'));
  const h = createHistory(root);
  h.push();
  root.scale.set(2.5, 2.5, 2.5);
  assert.equal(h.undo(), true);
  assert.deepEqual(root.scale.toArray(), [1, 1, 1]);
  assert.equal(h.redo(), true);
  assert.deepEqual(root.scale.toArray(), [2.5, 2.5, 2.5]);
});

test('extra graphics state travels with every snapshot and restores on undo', () => {
  const root = new THREE.Group(); root.add(mk('part'));
  let extras = { webgl: false, stack: ['edge'] };
  const h = createHistory(root, {
    captureExtra: () => JSON.parse(JSON.stringify(extras)),
    restoreExtra: (value) => { extras = value; },
  });
  h.push();
  extras = { webgl: true, stack: ['scan', 'custom'] };
  assert.equal(h.undo(), true);
  assert.deepEqual(extras, { webgl: false, stack: ['edge'] });
  assert.equal(h.redo(), true);
  assert.deepEqual(extras, { webgl: true, stack: ['scan', 'custom'] });
});
