import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as G from '../js/engine/geometry.js';
import { createMaterial, normalizeMatType, clampGlow, DEFAULT_GLOW, settings } from '../js/engine/materials.js';

const generators = {
  roundBox: () => G.makeRoundedBoxGeometry(1, 1, 1, 0.1, 3),
  wedge: () => G.makeWedgeGeometry(1, 1, 1),
  cornerWedge: () => G.makeCornerWedgeGeometry(1, 1, 1),
  dome: () => G.makeDomeGeometry(0.5, null, 16),
  ring: () => G.makeRingGeometry(0.6, 0.4, 0.2, 24),
  arch: () => G.makeArchGeometry(2, 1.5, 0.4, 0.3, 12),
  gear: () => G.makeGearGeometry(12, 0.6, 0.1, 0.15, 0.15),
  pipe: () => G.makePipeGeometry([[0, 0, 0], [0, 1, 0], [1, 1, 0]], 0.05, 16, 8),
  truss: () => G.makeTrussGeometry(0.5, 2, 0.5, 0.05),
};

for (const [name, make] of Object.entries(generators)) {
  test(`geometry: ${name} is a valid CSG-ready mesh`, () => {
    const g = make();
    assert.ok(g.attributes.position.count >= 12, 'has vertices');
    assert.ok(g.attributes.normal, 'has normals');
    assert.ok(g.attributes.uv, 'has uvs');
    for (const v of g.attributes.position.array) assert.ok(Number.isFinite(v), 'finite coordinates');
  });
}

test('geometry: roundBox matches the requested size exactly (bevels must not grow it)', () => {
  for (const [size, r] of [[[1, 1, 1], 0.08], [[2, 0.5, 1], 0.1], [[0.1, 0.1, 0.1], 5]]) {
    const g = G.makeRoundedBoxGeometry(...size, r, 3);
    g.computeBoundingBox();
    const s = new THREE.Vector3();
    g.boundingBox.getSize(s);
    assert.ok(Math.abs(s.x - size[0]) < 1e-4 && Math.abs(s.y - size[1]) < 1e-4 && Math.abs(s.z - size[2]) < 1e-4, `${size} -> ${s.toArray()}`);
  }
});

test('geometry: loft with a single section falls back to a box instead of crashing', () => {
  assert.ok(G.makeLoftGeometry([[[0, 0, 0]]]).attributes.position.count > 0);
});

test('materials: aliases normalise to the four valid types', () => {
  assert.equal(normalizeMatType('Chrome'), 'metal');
  assert.equal(normalizeMatType('emissive'), 'neon');
  assert.equal(normalizeMatType('crystal'), 'glass');
  assert.equal(normalizeMatType('???'), 'plastic');
  assert.equal(normalizeMatType(undefined), 'plastic');
});

test('materials: neon glow is clamped and defaults to a soft value', () => {
  assert.equal(clampGlow(99), 4);
  assert.equal(clampGlow(-3), 0.2);
  assert.equal(clampGlow(undefined), DEFAULT_GLOW);
  assert.equal(createMaterial('neon', '#22d3ee', { glow: 50 }).userData.glow, 4);
  assert.equal(createMaterial('neon', '#22d3ee').userData.glow, DEFAULT_GLOW);
  assert.ok(createMaterial('neon', '#22d3ee').emissiveIntensity > DEFAULT_GLOW, 'emissive gain lets neon clear the bloom threshold');
});

test('materials: every type records metadata used by the inspector', () => {
  for (const t of ['plastic', 'metal', 'neon', 'glass']) {
    const m = createMaterial(t, '#336699');
    assert.equal(m.userData.matType, t);
    assert.equal(m.userData.baseColor, '#336699');
  }
});

test('materials: wireframe setting is honoured for new materials', () => {
  settings.wireframe = true;
  assert.equal(createMaterial('metal').wireframe, true);
  settings.wireframe = false;
});
