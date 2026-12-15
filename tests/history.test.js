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
