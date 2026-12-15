// Studio geometry and material library: pure modules, so they can be exercised without a browser.
import test from 'node:test';
import * as THREE from 'three';
import assert from 'node:assert/strict';
import { SHAPES, SHAPE_GROUPS, SHAPE_IDS, shapeById, makeShapeGeometry } from '../js/studio/shapes.js';
import {
  MATERIAL_PRESETS, MATERIAL_GROUPS, PRESET_IDS, presetById, materialFromPreset,
  applyPreset, tuneMaterial, readMaterial, DEFAULT_PRESET,
} from '../js/studio/materials.js';

test('the shape palette covers every group with unique ids and icons', () => {
  assert.ok(SHAPES.length >= 24);
  assert.equal(SHAPE_IDS.length, new Set(SHAPE_IDS).size);
  for (const group of SHAPE_GROUPS) {
    const members = SHAPES.filter(s => s.group === group.id);
    assert.ok(members.length >= 3, `${group.id} needs shapes`);
  }
  for (const shape of SHAPES) {
    assert.ok(shape.name && shape.icon, shape.id);
    assert.equal(shapeById(shape.id), shape);
  }
  assert.ok(!shapeById('nope'));
});

test('every shape builds clean geometry at every detail level', () => {
  for (const id of SHAPE_IDS) {
    for (const detail of [0, 1, 2]) {
      const geo = makeShapeGeometry(id, detail);
      const pos = geo.getAttribute('position');
      assert.ok(pos && pos.count > 0, `${id} has no vertices`);
      const tris = geo.index ? geo.index.count / 3 : pos.count / 3;
      assert.ok(tris >= 4, `${id} at detail ${detail} is too simple (${tris} tris)`);
      const array = pos.array;
      for (let i = 0; i < array.length; i++) assert.ok(Number.isFinite(array[i]), `${id} had a bad vertex`);
      if (geo.index) {
        for (let i = 0; i < geo.index.count; i++) assert.ok(geo.index.getX(i) < pos.count, `${id} index out of range`);
      }
      geo.computeBoundingBox();
      const box = geo.boundingBox;
      const dims = [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z];
      assert.ok(dims.some(d => d > 0.01), `${id} is flat`);
      geo.dispose();
    }
  }
});

test('higher detail adds triangles instead of removing them', () => {
  for (const id of ['sphere', 'torus', 'cylinder', 'cone', 'arch']) {
    const low = makeShapeGeometry(id, 0);
    const high = makeShapeGeometry(id, 2);
    const count = g => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    assert.ok(count(high) > count(low), `${id} did not gain detail`);
    low.dispose();
    high.dispose();
  }
});

test('the material library is complete and grouped', () => {
  assert.ok(MATERIAL_PRESETS.length >= 24);
  assert.equal(PRESET_IDS.length, new Set(PRESET_IDS).size);
  for (const group of MATERIAL_GROUPS) {
    assert.ok(MATERIAL_PRESETS.some(p => p.group === group.id), group.id);
  }
  for (const preset of MATERIAL_PRESETS) {
    assert.ok(preset.name && /^#[0-9a-f]{6}$/i.test(preset.color), preset.id);
    assert.equal(presetById(preset.id), preset);
  }
  assert.ok(PRESET_IDS.includes(DEFAULT_PRESET));
  assert.equal(presetById('nope'), MATERIAL_PRESETS[0]);
});

test('presets build materials that read back the same look', () => {
  for (const preset of MATERIAL_PRESETS) {
    const mat = materialFromPreset(preset.id);
    assert.ok(mat && mat.isMaterial, preset.id);
    const read = readMaterial(mat);
    assert.equal(read.color.toLowerCase(), preset.color.toLowerCase(), preset.id);
    assert.ok(read.roughness >= 0 && read.roughness <= 1, preset.id);
    assert.ok(read.metalness >= 0 && read.metalness <= 1, preset.id);
    assert.ok(read.opacity > 0 && read.opacity <= 1, preset.id);
    mat.dispose();
  }
});

test('tuning a material clamps values and survives a round trip', () => {
  const mat = materialFromPreset('studio-white');
  tuneMaterial(mat, 'roughness', 4);
  tuneMaterial(mat, 'metalness', -2);
  tuneMaterial(mat, 'opacity', 0.4);
  tuneMaterial(mat, 'glow', 2.5);
  tuneMaterial(mat, 'color', '#336699');
  const read = readMaterial(mat);
  assert.equal(read.roughness, 1);
  assert.equal(read.metalness, 0);
  assert.equal(read.opacity, 0.4);
  assert.equal(read.color, '#336699');
  assert.ok(read.glow > 0);
  mat.dispose();
});

test('applying a preset swaps the mesh material and keeps one material per preset', () => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), materialFromPreset('studio-white'));
  applyPreset(mesh, 'chrome');
  assert.equal(readMaterial(mesh.material).color.toLowerCase(), presetById('chrome').color.toLowerCase());
  const again = materialFromPreset('chrome');
  assert.equal(readMaterial(again).metalness, readMaterial(mesh.material).metalness);
  mesh.material.dispose();
  mesh.geometry.dispose();
  again.dispose();
});
