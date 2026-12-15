import test from 'node:test';
import assert from 'node:assert/strict';
import { freshApi, approx } from './helpers.js';
import { PALETTES } from '../js/engine/tools.js';

test('stack places parts end to end and centres the other axes', () => {
  const api = freshApi();
  const parts = [api.box({ size: [1, 1, 1] }), api.box({ size: [2, 2, 2], pos: [5, 5, 5] }), api.box({ size: [1, 0.5, 1] })];
  api.stack(parts, { axis: 'y', gap: 0.1 });
  assert.ok(approx(api.bounds(parts[1]).min[1], api.bounds(parts[0]).max[1] + 0.1));
  assert.ok(approx(api.bounds(parts[2]).min[1], api.bounds(parts[1]).max[1] + 0.1));
  assert.ok(approx(api.bounds(parts[1]).center[0], api.bounds(parts[0]).center[0]));
});

test('distribute spreads parts evenly', () => {
  const api = freshApi();
  const parts = [api.box({ size: 0.1 }), api.box({ size: 0.1 }), api.box({ size: 0.1 })];
  api.distribute(parts, { axis: 'x', from: 0, to: 4 });
  assert.deepEqual(parts.map(p => Math.round(api.bounds(p).center[0])), [0, 2, 4]);
});

test('scaleTo fits a target dimension', () => {
  const api = freshApi();
  const p = api.box({ size: [1, 2, 1] });
  api.scaleTo(p, { height: 4 });
  assert.ok(approx(api.bounds(p).size[1], 4));
  api.scaleTo(p, 1);
  assert.ok(approx(Math.max(...api.bounds(p).size), 1));
});

test('centerAt moves a bounding box centre to a point', () => {
  const api = freshApi();
  const p = api.box({ size: 1, pos: [3, 3, 3] });
  api.centerAt(p, [0, 0, 0], 'xz');
  const c = api.bounds(p).center;
  assert.ok(approx(c[0], 0) && approx(c[1], 3) && approx(c[2], 0));
});

test('find, findAll, all, measure', () => {
  const api = freshApi();
  api.box({ name: 'Wheel_L', pos: [-1, 0, 0] });
  api.box({ name: 'Wheel_R', pos: [1, 0, 0] });
  assert.equal(api.find('Wheel_L')._obj.name, 'Wheel_L');
  assert.equal(api.find('Missing'), null);
  assert.equal(api.findAll('Wheel').length, 2);
  assert.equal(api.findAll(/_R$/).length, 1);
  assert.equal(api.all().length, 2);
  assert.ok(approx(api.measure(api.find('Wheel_L'), api.find('Wheel_R')).distance, 2));
});

test('volume and info report real geometry numbers', () => {
  const api = freshApi();
  const p = api.box({ size: [1, 2, 3], name: 'Slab' });
  assert.ok(approx(api.volume(p), 6));
  const i = api.info(p);
  assert.equal(i.name, 'Slab');
  assert.equal(i.triangles, 12);
  p.scale(2);
  assert.ok(approx(api.volume(p), 48));
});

test('bolt returns a group with a head and a shank', () => {
  const api = freshApi();
  const b = api.bolt({ radius: 0.1, length: 0.6 });
  assert.equal(b._obj.children.length, 2);
  assert.ok(api.bounds(b).size[1] > 0.6);
});

test('stairs rise by steps * rise and floor sits below y = 0', () => {
  const api = freshApi();
  const s = api.stairs({ steps: 5, rise: 0.2, run: 0.3, width: 2 });
  const b = api.bounds(s);
  assert.ok(approx(b.size[1], 1.0, 0.01) && approx(b.size[0], 2, 0.01) && approx(b.size[2], 1.5, 0.01));
  const f = api.floor({ size: 10 });
  assert.ok(api.bounds(f).max[1] <= 1e-6);
});

test('helix coils upward by turns * pitch (plus tube)', () => {
  const api = freshApi();
  const h = api.helix({ radius: 0.5, pitch: 0.3, turns: 4, tube: 0.05 });
  assert.ok(approx(api.bounds(h).size[1], 1.2 + 0.1, 0.1));
});

test('star has the right number of tips', () => {
  const api = freshApi();
  const s = api.star({ points: 6, outerRadius: 1, innerRadius: 0.4, depth: 0.2 });
  assert.ok(approx(api.bounds(s).size[2], 0.2, 0.01));
});

test('gradient, palette and snap', () => {
  const api = freshApi();
  const g = api.gradient('#000000', '#ffffff', 3);
  assert.equal(g.length, 3);
  assert.equal(g[0], '#000000');
  assert.equal(g[2], '#ffffff');
  for (const name of Object.keys(PALETTES)) assert.equal(api.palette(name).length, 5);
  assert.throws(() => api.palette('nope'), /unknown palette/);
  assert.ok(approx(api.snap(0.37, 0.25), 0.25));
});
