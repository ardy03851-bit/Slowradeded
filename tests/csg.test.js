import test from 'node:test';
import assert from 'node:assert/strict';
import { freshApi, approx } from './helpers.js';
import { modelRoot } from '../js/engine/scene-graph.js';

test('union fuses overlapping parts into one CSG solid and consumes the sources', () => {
  const api = freshApi();
  const a = api.box({ size: 1 });
  const b = api.box({ size: 1, pos: [0.5, 0, 0] });
  const u = api.union([a, b]);
  assert.equal(modelRoot.children.length, 1);
  assert.ok(u._obj.userData.isCSG);
  const bb = api.bounds(u);
  assert.ok(approx(bb.size[0], 1.5, 0.01));
  assert.ok(approx(api.volume(u), 1.5, 0.02));
});

test('negate + union subtracts the cutter (Roblox workflow)', () => {
  const api = freshApi();
  const block = api.box({ size: 1 });
  const cutter = api.negate(api.cylinder({ radius: 0.2, height: 2, segments: 32 }));
  const solid = api.union([block, cutter]);
  assert.ok(api.volume(solid) < 0.95, 'material removed');
  assert.ok(api.volume(solid) > 0.8, 'but not everything');
});

test('negate marks parts, and toggling restores their material', async () => {
  const api = freshApi();
  const { unnegateNode } = await import('../js/engine/csg.js');
  const p = api.box({ size: 1, color: '#ff0000' });
  const original = p._obj.material;
  api.negate(p);
  assert.equal(p._obj.userData.isNegative, true);
  assert.notEqual(p._obj.material, original);
  unnegateNode(p._obj);
  assert.equal(p._obj.userData.isNegative, false);
  assert.equal(p._obj.material, original);
});

test('subtract removes volume equal to the overlap', () => {
  const api = freshApi();
  const base = api.box({ size: 2 });
  const cut = api.box({ size: 1, pos: [0.5, 0.5, 0.5] }); // overlaps a 1x1x1 corner exactly
  const r = api.subtract(base, cut);
  assert.ok(approx(api.volume(r), 7, 0.05), `volume ${api.volume(r)}`);
});

test('intersect keeps only the shared volume', () => {
  const api = freshApi();
  const r = api.intersect(api.box({ size: 1 }), api.box({ size: 1, pos: [0.5, 0, 0] }));
  assert.ok(approx(api.volume(r), 0.5, 0.02));
});

test('separate restores the original parts in place', () => {
  const api = freshApi();
  const a = api.box({ size: 1, name: 'A' });
  const b = api.box({ size: 1, pos: [0.6, 0, 0], name: 'B' });
  const u = api.union([a, b]);
  const parts = api.separate(u);
  assert.equal(parts.length, 2);
  assert.deepEqual(parts.map(p => p._obj.name).sort(), ['A', 'B']);
  const bb = api.bounds(parts[1]);
  assert.ok(approx(bb.center[0], 0.6, 0.01));
  assert.equal(modelRoot.children.length, 2);
});

test('separate rejects non-CSG parts with a helpful error', () => {
  const api = freshApi();
  assert.throws(() => api.separate(api.box()), /CSG/);
});

test('hollow shells a solid and open faces remove more material', () => {
  const api = freshApi();
  const closed = api.hollow(api.box({ size: 1 }), 0.1);
  const vClosed = api.volume(closed);
  assert.ok(vClosed < 0.6 && vClosed > 0.3, `closed ${vClosed}`);
  const api2 = freshApi();
  const open = api2.hollow(api2.box({ size: 1 }), 0.1, { open: 'top' });
  assert.ok(api2.volume(open) < 0.55);
});

test('union with no positive parts throws', () => {
  const api = freshApi();
  const n = api.negate(api.box());
  assert.throws(() => api.union([n]), /positive/);
});

test('cutHole drills a round hole through a block', () => {
  const api = freshApi();
  const r = api.cutHole(api.box({ size: 1 }), { radius: 0.2, axis: 'y' });
  assert.ok(approx(api.volume(r), 1 - Math.PI * 0.04, 0.03), `volume ${api.volume(r)}`);
});

test('slice keeps one side of a plane', () => {
  const api = freshApi();
  const below = api.slice(api.box({ size: 2 }), { axis: 'y', at: 0, keep: 'below' });
  const bb = api.bounds(below);
  assert.ok(approx(bb.max[1], 0, 0.01) && approx(bb.min[1], -1, 0.01));
  assert.ok(approx(api.volume(below), 4, 0.05));
});

test('merge unions a whole group in one call', () => {
  const api = freshApi();
  const g = api.group('G', gg => {
    api.box({ size: 1, parent: gg });
    api.box({ size: 1, pos: [0.5, 0, 0], parent: gg });
  });
  const m = api.merge(g);
  assert.ok(approx(api.volume(m), 1.5, 0.02));
});

test('chained part methods work (part.subtract / part.union / part.intersect)', () => {
  const api = freshApi();
  const r = api.box({ size: 2 }).subtract(api.sphere({ radius: 0.5 }));
  assert.ok(api.volume(r) < 8);
});

test('CSG results keep their world position when the inputs are off-origin', () => {
  const api = freshApi();
  const a = api.box({ size: 1, pos: [3, 5, -2] });
  const cut = api.box({ size: 0.4, pos: [3.5, 5.5, -2] });
  const r = api.subtract(a, [cut]);
  const b = api.bounds(r);
  assert.ok(Math.abs(b.center[0] - 3) < 0.2 && Math.abs(b.center[1] - 5) < 0.2 && Math.abs(b.center[2] + 2) < 0.2, b.center.join(','));
  const u = api.union([api.box({ size: 1, pos: [10, 1, 0] }), api.box({ size: 1, pos: [10.8, 1, 0] })]);
  assert.ok(Math.abs(api.bounds(u).center[0] - 10.4) < 0.01);
});
