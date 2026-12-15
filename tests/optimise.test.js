import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { optimiseScene, autoOptimise, optimiseSummary, setOptimise, optimiseState, simplifyScene, optimiseModel, optimiseReport, optimiseTotals } from '../js/engine/optimise.js';

/** Two triangles sharing an edge, authored with duplicated vertices (6 vertices, 4 unique). */
function duplicatedQuad() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0, 1, 0, 0, 1, 1, 0,
    0, 0, 0, 1, 1, 0, 0, 1, 0,
  ], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(18).fill(0).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(12).fill(0), 2));
  return g;
}

test('welding merges duplicate vertices and keeps triangles and bounds identical', () => {
  const geom = duplicatedQuad();
  geom.computeBoundingBox();
  const before = geom.boundingBox.clone();
  const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial());
  const root = new THREE.Group();
  root.add(mesh);

  const trisBefore = geom.attributes.position.count / 3;
  const stats = optimiseScene(root);

  assert.equal(stats.meshes, 1);
  assert.equal(stats.before, 6);
  assert.equal(stats.after, 4);
  assert.equal(mesh.geometry.attributes.position.count, 4);
  assert.equal(mesh.geometry.index.count / 3, trisBefore, 'triangle count is unchanged');
  assert.ok(mesh.geometry.boundingBox.equals(before), 'bounds are unchanged');

  // Running again is a no-op because the geometry is already welded.
  const again = optimiseScene(root);
  assert.equal(again.meshes, 0);
});

test('optimisation leaves multi-material and skinned meshes alone', () => {
  const root = new THREE.Group();
  const multi = new THREE.Mesh(duplicatedQuad(), [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial()]);
  multi.geometry.addGroup(0, 3, 0);
  multi.geometry.addGroup(3, 3, 1);
  const skinned = new THREE.SkinnedMesh(duplicatedQuad(), new THREE.MeshStandardMaterial());
  root.add(multi, skinned);
  const stats = optimiseScene(root);
  assert.equal(stats.meshes, 0);
  assert.equal(multi.geometry.attributes.position.count, 6);
});

test('the toggle gates the automatic pass and produces a summary', () => {
  const root = new THREE.Group();
  root.add(new THREE.Mesh(duplicatedQuad(), new THREE.MeshStandardMaterial()));
  setOptimise(false);
  assert.equal(optimiseState.enabled, false);
  assert.equal(autoOptimise(root), null);
  assert.equal(root.children[0].geometry.attributes.position.count, 6, 'untouched while off');
  setOptimise(true);
  const stats = autoOptimise(root);
  assert.ok(stats && stats.meshes === 1);
  assert.match(optimiseSummary(stats), /Optimised 1 mesh/);
});

test('single-material geometry with per-face groups is optimised and keeps its groups', () => {
  const root = new THREE.Group();
  const geom = duplicatedQuad();
  geom.addGroup(0, 3, 0);
  geom.addGroup(3, 3, 0);
  const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial());
  root.add(mesh);

  const stats = optimiseScene(root);
  assert.equal(stats.meshes, 1, 'groups alone must not block welding');
  assert.equal(mesh.geometry.attributes.position.count, 4);
  assert.equal(mesh.geometry.groups.length, 2, 'draw groups survive the rebuild');
  assert.equal(mesh.geometry.groups[1].start, 3);
});

test('simplifyScene reduces triangles on a dense mesh without moving its silhouette', async () => {
  const geom = new THREE.SphereGeometry(1, 48, 32);
  const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial());
  mesh.castShadow = true;
  const root = new THREE.Group();
  root.add(mesh);
  root.updateMatrixWorld(true);

  const before = optimiseTotals(root);
  const boxBefore = new THREE.Box3().setFromObject(root);
  const res = await simplifyScene(root, { target: 0.5, minTris: 200, maxTris: 90000 });
  const after = optimiseTotals(root);
  const boxAfter = new THREE.Box3().setFromObject(root);

  assert.ok(res.trisAfter < res.trisBefore, `expected a simplification pass, got ${JSON.stringify(res)}`);
  assert.ok(after.tris < before.tris * 0.85, 'triangles dropped noticeably');

  // The look must survive: bounds stay within a fraction of a percent of the original.
  const diag = boxBefore.getSize(new THREE.Vector3()).length();
  const shift = boxBefore.getCenter(new THREE.Vector3()).distanceTo(boxAfter.getCenter(new THREE.Vector3()));
  const grow = Math.max(
    boxAfter.max.distanceTo(boxBefore.max),
    boxAfter.min.distanceTo(boxBefore.min),
  );
  assert.ok(shift <= diag * 0.01, `centre moved ${shift}`);
  assert.ok(grow <= diag * 0.012, `bounds moved ${grow}`);
});

test('optimiseModel reports a finished state when there is nothing left to save', async () => {
  const root = new THREE.Group();
  root.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()));
  await optimiseModel(root);
  const second = await optimiseModel(root);
  const line = optimiseReport(second);
  assert.match(line, /optimised/i);
});
