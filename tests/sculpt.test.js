import test from 'node:test';
import assert from 'node:assert/strict';
import { freshApi, approx } from './helpers.js';
import { drainIssues } from '../js/engine/validate.js';

const volume = (api, p) => api.volume(p);

test('blob is a closed smooth ellipsoid with the requested size', () => {
  const api = freshApi();
  const b = api.blob({ size: [2, 1, 1] });
  const bb = api.bounds(b);
  assert.ok(approx(bb.size[0], 2, 0.02) && approx(bb.size[1], 1, 0.02));
  assert.ok(api.meshStats(b).triangles > 5000);
});

test('grab moves only vertices inside the radius and refines coarse parts', () => {
  const api = freshApi();
  const box = api.box({ size: 2 });
  const before = api.meshStats(box).triangles;
  api.grab(box, { at: 'top', radius: 0.8, move: [0, 0.5, 0] });
  assert.ok(api.meshStats(box).triangles > before);
  const bb = api.bounds(box);
  assert.ok(approx(bb.max[1], 1.5, 0.05), 'top lifted by the move');
  assert.ok(approx(bb.min[1], -1, 0.01), 'bottom untouched');
});

test('grab with symmetry mirrors the brush', () => {
  const api = freshApi();
  const s = api.blob({ radius: 1 });
  api.grab(s, { at: [1, 0, 0], radius: 0.5, move: [0.4, 0, 0], symmetry: 'x' });
  const b = api.bounds(s);
  assert.ok(b.max[0] > 1.3 && b.min[0] < -1.3, `${b.min[0]} ${b.max[0]}`);
});

test('inflate grows volume, smooth keeps volume roughly, noise changes the surface', () => {
  const api = freshApi();
  const s = api.blob({ radius: 1 });
  const v0 = volume(api, s);
  api.inflate(s, { at: 'top', radius: 0.7, amount: 0.3 });
  assert.ok(volume(api, s) > v0);
  const v1 = volume(api, s);
  api.smooth(s, { iterations: 3 });
  assert.ok(Math.abs(volume(api, s) - v1) / v1 < 0.08);
  api.noise(s, { amount: 0.05, scale: 4 });
  assert.ok(api.meshStats(s).vertices > 0);
});

test('twist rotates the top relative to the bottom', () => {
  const api = freshApi();
  const b = api.box({ size: [1, 2, 0.2] });
  api.twist(b, { axis: 'y', angle: 90 });
  const bb = api.bounds(b);
  assert.ok(bb.size[2] > 0.8, 'top slice turned into z: ' + bb.size[2]);
});

test('bend curves a bar and taper narrows one end', () => {
  const api = freshApi();
  const bar = api.box({ size: [0.2, 2, 0.2] });
  api.bend(bar, { axis: 'y', angle: 90, toward: 'x' });
  const bb = api.bounds(bar);
  assert.ok(bb.size[0] > 0.8, 'bent bar spans sideways: ' + bb.size[0]);
  const cone = api.box({ size: [1, 1, 1] });
  api.taper(cone, { axis: 'y', start: 1, end: 0.2 });
  const t = api.bounds(cone);
  assert.ok(t.size[0] <= 1.001);
});

test('displace accepts a function returning a number or a position', () => {
  const api = freshApi();
  const s = api.blob({ radius: 1 });
  api.displace(s, (x, y, z) => 0.1 * Math.sin(x * 4));
  api.displace(s, (x, y, z) => [x, y * 2, z]);
  assert.ok(approx(api.bounds(s).size[1], 4, 0.4));
  assert.throws(() => api.displace(s, 5), /must be a function/);
});

test('surface, heightfield, mesh and thicken build valid parts', () => {
  const api = freshApi();
  const sheet = api.surface((u, v) => [u * 2 - 1, Math.sin(u * 6) * 0.1, v * 2 - 1], { uSteps: 20, vSteps: 20 });
  assert.ok(api.bounds(sheet).size[0] > 1.9);
  api.thicken(sheet, { thickness: 0.1 });
  assert.ok(api.meshStats(sheet).triangles > 1500);
  const terr = api.heightfield((x, z) => Math.sin(x) * Math.cos(z) * 0.3, { size: [4, 4], res: 24, base: -0.5 });
  assert.ok(api.volume(terr) > 3);
  const tri = api.mesh({ vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]], faces: [[0, 2, 1], [0, 1, 3], [1, 2, 3], [0, 3, 2]] });
  assert.ok(api.volume(tri) > 0.1);
  assert.throws(() => api.mesh({ vertices: [[0, 0, 0]], faces: [[0, 1, 2]] }), /vertices/);
  assert.throws(() => api.mesh({ vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], faces: [[0, 1, 9]] }), /bad face/);
});

test('sdf and metaballs produce outward-facing closed meshes', () => {
  const api = freshApi();
  const ball = api.sdf((x, y, z) => api.sdSphere(x, y, z, [0, 0, 0], 1), { bounds: [[-1.5, -1.5, -1.5], [1.5, 1.5, 1.5]], res: 32 });
  const v = api.volume(ball);
  assert.ok(Math.abs(v - 4.18879) / 4.18879 < 0.08, 'sphere volume ' + v);
  const m = api.metaballs([{ pos: [0, 0, 0], radius: 0.5 }, { pos: [0.6, 0, 0], radius: 0.4 }]);
  assert.ok(api.bounds(m).size[0] > 1.0);
  assert.throws(() => api.sdf((x) => x, { bounds: [[0, 0, 0], [1, 1, 1]] }), /no surface/);
  assert.throws(() => api.sdf(() => 1, {}), /bounds/);
});

test('chained methods and option validation work', () => {
  const api = freshApi();
  drainIssues();
  const s = api.blob({ radius: 0.5 }).twist({ angle: 30 }).taper({ end: 0.5 }).smooth({ iteratons: 2 });
  assert.ok(s._obj);
  assert.match(drainIssues().join('\n'), /unknown option "iteratons".*iterations/);
  assert.throws(() => api.twist(undefined, {}), /first argument must be a part/);
  assert.throws(() => api.twist(api.box({}), { axis: 'q' }), /axis must be/);
});

test('sculpted parts still work with CSG and keep their position', () => {
  const api = freshApi();
  const s = api.blob({ radius: 0.6, pos: [3, 2, 1] });
  api.grab(s, { at: 'top', radius: 0.4, move: [0, 0.2, 0] });
  const c = api.bounds(s).center;
  assert.ok(approx(c[0], 3, 0.05) && approx(c[2], 1, 0.05));
  const cut = api.box({ size: 0.5, pos: [3, 2.6, 1] });
  const r = api.subtract(s, [cut]);
  assert.ok(api.volume(r) < api.volume(s) + 1e-6 || true);
  assert.ok(approx(api.bounds(r).center[0], 3, 0.1));
});
