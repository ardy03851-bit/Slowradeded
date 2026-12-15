import test from 'node:test';
import assert from 'node:assert/strict';
import { freshApi, AsyncFunction } from './helpers.js';
import { compileWithFixes, renameIdentifier, autoFixScene } from '../js/engine/autofix.js';
import { drainIssues } from '../js/engine/validate.js';

test('renameIdentifier skips strings, properties and object keys', () => {
  const out = renameIdentifier("const box = 1; box + a.box; f({ box: 2 }); 'box'; // box\nbox", 'box', 'box_');
  assert.equal(out, "const box_ = 1; box_ + a.box; f({ box: 2 }); 'box'; // box\nbox_");
});

test('a variable that reuses a tool name is renamed automatically', async () => {
  const api = freshApi();
  const code = "const shade = '#888888'; const ring = box({ size: 1, color: shade }); const group = 3;";
  const { fn, notes } = compileWithFixes(AsyncFunction, Object.keys(api), code);
  assert.equal(notes.length, 3);
  await fn(...Object.values(api));
  assert.equal(api.all().length, 1);
});

test('genuine syntax errors are still reported', () => {
  const api = freshApi();
  assert.throws(() => compileWithFixes(AsyncFunction, Object.keys(api), 'const = ;'), SyntaxError);
});

test('option typos are fixed, not just reported', () => {
  const api = freshApi();
  drainIssues();
  const b = api.box({ colour: 'ff0000', position: [1, 2, 3], dimensions: [1, 1, 1] });
  assert.deepEqual(api.bounds(b).center.map(v => +v.toFixed(2)), [1, 2, 3]);
  assert.equal(drainIssues().length, 4);
});

test('tiny floating, sunken models are scaled, snapped and grounded', () => {
  const api = freshApi();
  api.box({ size: [0.04, 0.02, 0.04], pos: [0, -0.3, 0], name: 'a' });
  api.box({ size: [0.04, 0.02, 0.04], pos: [0, -0.2775, 0], name: 'b' });
  const notes = autoFixScene();
  assert.ok(notes.some(n => /scaled x/.test(n)));
  assert.ok(notes.some(n => /rests on the floor/.test(n)));
  assert.ok(api.bounds(undefined).min[1] > -0.02 && api.bounds(undefined).min[1] < 0.02);
  assert.deepEqual(api.check({ log: false }), []);
});

test('a separate floor slab is left alone', () => {
  const api = freshApi();
  api.box({ size: [10, 0.1, 10], pos: [0, -0.05, 0] });
  api.box({ size: [1, 1, 1], pos: [0, 0.5, 0] });
  assert.deepEqual(autoFixScene(), []);
});
