import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshApi, approx } from './helpers.js';
import { modelRoot } from '../js/engine/scene-graph.js';

const spec = readFileSync(new URL('../assets/ai-3d-modeling-spec.txt', import.meta.url), 'utf8');

test('spec: every documented function exists in the script API', () => {
  const api = freshApi();
  const names = new Set();
  for (const m of spec.matchAll(/^\s*\d+\.\s+(\w+)\(/gm)) names.add(m[1]);
  for (const m of spec.matchAll(/^\s+-\s+`(\w+)\(/gm)) names.add(m[1]);
  for (const m of spec.matchAll(/\/\s+(\w+)\(opts\)/g)) names.add(m[1]);
  for (const alias of ['cube', 'bevelBox', 'ball', 'tubeRing', 'sweep', 'model', 'unionAll']) names.add(alias);
  assert.ok(names.size > 40, `found ${names.size} names`);
  const missing = [...names].filter(n => typeof api[n] !== 'function');
  assert.deepEqual(missing, []);
});

const SHAPES = {
  box: {}, cube: {}, roundBox: {}, bevelBox: {}, wedge: {}, cornerWedge: {}, sphere: {}, ball: {}, dome: {},
  cylinder: {}, cone: {}, capsule: {}, torus: {}, ring: {}, tubeRing: {}, prism: {}, pyramid: {}, arch: {},
  extrude: {}, lathe: {}, gear: {}, truss: {},
  pipe: { points: [[0, 0, 0], [0, 1, 0], [1, 1, 0]] },
  sweep: { points: [[0, 0, 0], [0, 1, 0]] },
  loft: (api) => ({ sections: [api.ellipseRing({ rx: 0.5, rz: 0.5 }), api.ellipseRing({ center: [0, 1, 0], rx: 0.3, rz: 0.3 })] }),
  helix: {}, stairs: {}, star: {}, polyhedron: {}, floor: {},
};

for (const [name, opts] of Object.entries(SHAPES)) {
  test(`shape ${name}() builds a finite, non-empty part`, () => {
    const api = freshApi();
    const o = typeof opts === 'function' ? opts(api) : opts;
    const p = api[name](o);
    const b = api.bounds(p);
    assert.ok(b.size.every(s => Number.isFinite(s)), 'finite bounds');
    assert.ok(b.size.some(s => s > 0), 'non-zero size');
    assert.equal(modelRoot.children.length, 1);
  });
}

test('polyhedron supports every documented type and rejects unknown ones', () => {
  const api = freshApi();
  for (const type of ['tetra', 'cube', 'octa', 'dodeca', 'icosa']) assert.ok(api.polyhedron({ type }));
  assert.throws(() => api.polyhedron({ type: 'blob' }), /unknown type/);
});

test('anchor places a face on the given coordinate', () => {
  const api = freshApi();
  const b = api.bounds(api.box({ size: [2, 1, 2], anchor: 'bottom' }));
  assert.ok(approx(b.min[1], 0));
});

test('transforms use degrees', () => {
  const api = freshApi();
  const b = api.box({ size: [2, 1, 1] }).rot(0, 0, 90);
  const bb = api.bounds(b);
  assert.ok(approx(bb.size[0], 1) && approx(bb.size[1], 2));
});

test('axis option orients cylinders without manual rotation', () => {
  const api = freshApi();
  const bb = api.bounds(api.cylinder({ radius: 0.5, height: 4, axis: 'x' }));
  assert.ok(approx(bb.size[0], 4, 0.01));
});

test('placeOn, align and ground snap parts precisely', () => {
  const api = freshApi();
  const base = api.box({ size: [2, 1, 2], anchor: 'bottom' });
  const top = api.sphere({ radius: 0.25, pos: [5, 5, 5] }).placeOn(base, 'top').align(base, 'xz');
  const b = api.bounds(top);
  assert.ok(approx(b.min[1], 1) && approx(b.center[0], 0) && approx(b.center[2], 0));
  api.ground(base, 0);
  assert.ok(approx(api.bounds(base).min[1], 0));
});

test('clone produces an independent deep copy', () => {
  const api = freshApi();
  const a = api.box({ size: 1, color: '#ff0000' });
  const c = a.clone().pos(3, 0, 0).color('#00ff00');
  assert.notEqual(a._obj.material, c._obj.material);
  assert.equal(a._obj.material.userData.baseColor, '#ff0000');
  assert.equal(c._obj.material.userData.baseColor, '#00ff00');
});

test('def/use stamps prefabs and reports unknown names', () => {
  const api = freshApi();
  api.def('Post', ({ pos }) => api.cylinder({ radius: 0.1, height: 1, pos }));
  assert.ok(approx(api.bounds(api.use('Post', { pos: [2, 0, 0] })).center[0], 2));
  assert.throws(() => api.use('Nope'), /not defined/);
});

test('mirror reflects across the requested axis, multi-axis returns copies', () => {
  const api = freshApi();
  const p = api.box({ size: 1, pos: [2, 0, 0] });
  assert.ok(approx(api.bounds(api.mirror(p, 'x')).center[0], -2));
  const copies = api.mirror(api.box({ pos: [1, 0, 1] }), 'xz');
  assert.equal(copies.length, 3);
});

/* ---- Pattern tools: copies must not inherit earlier offsets (regression) ---- */
test('array(center) spaces copies symmetrically', () => {
  const api = freshApi();
  const xs = api.array(api.box({ size: 0.2 }), { count: 3, step: [1, 0, 0], center: true }).map(p => api.bounds(p).center[0]);
  assert.deepEqual(xs.map(x => Math.round(x * 100) / 100), [-1, 0, 1]);
});

test('grid(center) lays out a lattice around the origin', () => {
  const api = freshApi();
  const items = api.grid(api.box({ size: 0.1 }), { cols: 3, rows: 2, spacing: [1, 1, 1], center: true });
  assert.equal(items.length, 6);
  const cx = items.map(p => api.bounds(p).center[0]);
  assert.ok(approx(Math.min(...cx), -1) && approx(Math.max(...cx), 1));
});

test('radial places items on a circle with independent rotations', () => {
  const api = freshApi();
  const items = api.radial(api.box({ size: 0.1 }), { count: 4, radius: 2, startAngle: 90, endAngle: 450, twist: 30 });
  assert.equal(items.length, 4);
  for (const it of items) {
    const c = api.bounds(it).center;
    assert.ok(approx(Math.hypot(c[0], c[2]), 2, 0.2));
  }
  const rotY = items.map(i => i._obj.rotation.y);
  assert.ok(new Set(rotY.map(r => r.toFixed(3))).size === 4);
});

test('alongPath and scatter honour counts and bounds', () => {
  const api = freshApi();
  assert.equal(api.alongPath(api.box({ size: 0.1 }), { points: [[0, 0, 0], [0, 0, 4]], count: 5 }).length, 5);
  const sc = api.scatter(() => api.box({ size: 0.1 }), { count: 10, bounds: [[-1, 0, -1], [1, 0, 1]], seed: 7 });
  assert.equal(sc.length, 10);
  for (const p of sc) assert.ok(Math.abs(api.bounds(p).center[0]) <= 1.2);
});

test('scatter is deterministic for a given seed', () => {
  const run = () => { const api = freshApi(); return api.scatter(() => api.box({ size: 0.1 }), { count: 5, seed: 3 }).map(p => api.bounds(p).center.join(',')).join('|'); };
  assert.equal(run(), run());
});

test('pattern tools reject missing targets with a clear message', () => {
  const api = freshApi();
  assert.throws(() => api.array(undefined, { count: 2 }), /Pattern tools/);
});

test('connect builds a strut spanning two points', () => {
  const api = freshApi();
  const s = api.connect([0, 0, 0], [0, 3, 0], { radius: 0.05 });
  const b = api.bounds(s);
  assert.ok(approx(b.size[1], 3, 0.01));
  assert.throws(() => api.connect(null, [0, 0, 0]), /two/);
});

test('pipe and loft validate their inputs', () => {
  const api = freshApi();
  assert.throws(() => api.pipe({ points: [[0, 0, 0]] }), /at least 2/);
  assert.throws(() => api.loft({}), /at least 2/);
});

test('colour and math helpers', () => {
  const api = freshApi();
  assert.equal(api.hsl(0, 100, 50), '#ff0000');
  assert.equal(api.mixColor('#000000', '#ffffff', 0.5).length, 7);
  assert.ok(api.shade('#808080', 0.2) > '#808080');
  assert.ok(approx(api.remap(5, 0, 10, 0, 100), 50));
  const r1 = api.rand(5), r2 = api.rand(5);
  assert.equal(r1(), r2());
});

import { drainIssues } from '../js/engine/validate.js';
test('validator flags typos, unknown materials and bad vectors without throwing', () => {
  const api = freshApi();
  drainIssues();
  api.box({ colour: '#fff', mat: 'metall', pos: [1, 2], size: 'big' });
  const msgs = drainIssues().join('\n');
  assert.match(msgs, /unknown option "colour" is ignored \(did you mean "color"/);
  assert.match(msgs, /did you mean "metal"/);
  assert.match(msgs, /pos must be \[x, y, z\]/);
  assert.match(msgs, /size must be/);
});
test('validator is quiet on valid calls', () => {
  const api = freshApi();
  drainIssues();
  api.cylinder({ radius: 0.3, height: 1, mat: 'rubber', color: '#223344', pos: [0, 1, 0] });
  assert.deepEqual(drainIssues(), []);
});

import { cleanScript } from '../js/engine/validate.js';
test('cleanScript strips markdown fences and language labels', () => {
  assert.equal(cleanScript('```javascript\nbox({});\n```'), 'box({});');
  assert.equal(cleanScript('Here you go:\n```js\nbox({});\n```\nEnjoy'), 'box({});');
  assert.equal(cleanScript('javascript\nbox({});'), 'box({});');
  assert.equal(cleanScript('box({});'), 'box({});');
});
test('check() flags tiny models and keeps contact tolerance relative', () => {
  const api = freshApi();
  api.box({ size: [0.03, 0.03, 0.2], anchor: 'bottom' });
  api.box({ size: [0.03, 0.03, 0.05], pos: [0.1, 0, 0], anchor: 'bottom' });
  const w = api.check({ log: false }).join('\n');
  assert.match(w, /const S = 10/);
});
