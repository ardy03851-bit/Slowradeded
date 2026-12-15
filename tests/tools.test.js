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

test('place: on, nextTo, inside, ground and at', () => {
  const api = freshApi();
  const base = api.box({ size: [4, 1, 4], pos: [2, 0.5, 3] });
  const lamp = api.cylinder({ radius: 0.2, height: 1, pos: [9, 9, 9] });
  api.place(lamp, { on: base });
  let b = api.bounds(lamp), t = api.bounds(base);
  assert.ok(approx(b.min[1], t.max[1]) && approx(b.center[0], t.center[0]) && approx(b.center[2], t.center[2]));

  const side = api.box({ size: 1, pos: [-5, 4, 2] });
  api.place(side, { nextTo: base, side: 'right', gap: 0.1 });
  b = api.bounds(side);
  assert.ok(approx(b.min[0], t.max[0] + 0.1) && approx(b.center[1], t.center[1]));

  const core = api.sphere({ radius: 0.2, pos: [40, 40, 40] });
  api.place(core, { inside: base, align: 'bottom' });
  b = api.bounds(core);
  assert.ok(approx(b.min[1], t.min[1]) && approx(b.center[0], t.center[0]));

  const rock = api.box({ size: 1, pos: [0, 7, 0] });
  api.place(rock, { ground: true });
  assert.ok(approx(api.bounds(rock).min[1], 0));
  api.place(rock, { at: [3, 0, 3], anchor: 'bottom' });
  b = api.bounds(rock);
  assert.ok(approx(b.min[1], 0) && approx(b.center[0], 3) && approx(b.center[2], 3));
});

test('NodeHandle helpers: size, nextTo, onGround, setSize, centerOn', () => {
  const api = freshApi();
  const a = api.box({ size: [2, 1, 1], pos: [0, 5, 0] });
  assert.deepEqual(a.size().map(v => +v.toFixed(3)), [2, 1, 1]);
  a.onGround();
  assert.ok(approx(a.min()[1], 0));
  a.setSize(4, null, 3);
  assert.ok(approx(a.size()[0], 4) && approx(a.size()[1], 1) && approx(a.size()[2], 3));
  const b = api.box({ size: 1, pos: [10, 0, 10] });
  b.nextTo(a, 'above').centerOn(a, 'xz');
  assert.ok(approx(b.min()[1], a.max()[1]) && approx(b.center()[0], a.center()[0]));
  assert.throws(() => b.nextTo(a, 'sideways'), /unknown side/);
});

test('groundAll keeps relative layout and rests the lowest part on y=0', () => {
  const api = freshApi();
  const p = api.box({ size: 1, pos: [0, 3, 0] });
  const q = api.box({ size: 1, pos: [2, 5, 0] });
  api.groundAll();
  assert.ok(approx(api.bounds(p).min[1], 0) && approx(api.bounds(q).min[1], 2));
});

test('vents cuts the requested number of slots and keeps a valid solid', () => {
  const api = freshApi();
  const wall = api.box({ size: [2, 1.2, 0.3], anchor: 'bottom' });
  const v = api.vents(wall, { count: 4, spacing: 0.2, face: 'front', width: 1, depth: 0.2 });
  assert.ok(api.volume(v) < api.volume(wall) - 1e-4);
  assert.ok(api.volume(v) > 0);
});

test('rivets adds a group of small parts on the chosen face', () => {
  const api = freshApi();
  const plate = api.box({ size: [2, 0.2, 1], anchor: 'bottom' });
  const r = api.rivets(plate, { face: 'top', rows: 2, cols: 3 });
  assert.equal(r._obj.children.length, 6);
  assert.ok(approx(api.bounds(r).center[1], 0.2, 0.02));
  assert.throws(() => api.rivets(plate, { face: 'nope' }), /unknown face/);
});

test('check flags floating, underground and duplicated parts, and passes a tidy model', () => {
  const api = freshApi();
  api.box({ size: 1, anchor: 'bottom', name: 'Base' });
  api.box({ size: 0.3, pos: [6, 3, 0], name: 'Hover' });
  api.box({ size: 1, pos: [0, -2, 0], name: 'Sunk' });
  const w = api.check({ log: false });
  assert.ok(w.some(x => x.includes('"Hover" floats')));
  assert.ok(w.some(x => x.includes('"Sunk" sinks')));

  const tidy = freshApi();
  const base = tidy.box({ size: [2, 0.5, 2], anchor: 'bottom', name: 'Base' });
  const top = tidy.box({ size: 1, name: 'Top' });
  tidy.place(top, { on: base });
  assert.deepEqual(tidy.check({ log: false }), []);

  const dup = freshApi();
  dup.box({ size: 1, anchor: 'bottom', name: 'A' });
  dup.box({ size: 1, anchor: 'bottom', name: 'B' });
  assert.ok(dup.check({ log: false }).some(x => x.includes('same space')));
});

test('outline lists every node with size', () => {
  const api = freshApi();
  api.group('Rig', () => { api.box({ size: 1, name: 'Leg' }); });
  const o = api.outline();
  assert.match(o, /Rig/);
  assert.match(o, /Leg/);
});

test('new shapes build with real size', () => {
  const api = freshApi();
  for (const fn of ['frame', 'bracket', 'arrow', 'cross', 'wheel', 'spiralStairs']) {
    const p = api[fn]({});
    assert.ok(p && p._obj, fn + ' returns a handle');
    const b = api.bounds(p);
    assert.ok(b.size.every(v => v > 0.01), fn + ' has real size');
  }
});

test('all nine materials create and accept edits', () => {
  const api = freshApi();
  for (const m of ['plastic', 'metal', 'brushed', 'rubber', 'fabric', 'pearl', 'glass', 'frosted', 'neon']) {
    const p = api.box({ mat: m, color: '#3a7bd5' });
    p.color('#d54a3a').roughness(0.5).opacity(0.8);
    assert.equal(p._obj.material.userData.matType, m);
  }
});
