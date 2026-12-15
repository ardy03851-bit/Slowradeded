import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { freshApi, AsyncFunction } from './helpers.js';
import { drainIssues } from '../js/engine/validate.js';

const spec = readFileSync(join(import.meta.dirname, '..', 'assets', 'ai-3d-modeling-spec.txt'), 'utf8');
const examples = [...spec.matchAll(/\/\/ ---- EXAMPLE: ([^\n]+?) ----\n([\s\S]*?)\/\/ ---- END EXAMPLE ----/g)]
  .map(m => ({ name: m[1], code: m[2] }));

test('the spec ships at least two runnable examples', () => {
  assert.ok(examples.length >= 2);
});

for (const ex of examples) {
  test(`spec example "${ex.name}" runs cleanly and passes check()`, async () => {
    const api = freshApi();
    drainIssues();
    const fn = new AsyncFunction(...Object.keys(api), ex.code);
    await fn(...Object.values(api));
    const warnings = api.check({ log: false });
    assert.deepEqual(warnings, [], warnings.join('\n'));
    assert.deepEqual(drainIssues(), []);
    assert.ok(api.all().length > 0);
  });
}

test('every documented helper exists in the script API', () => {
  const api = freshApi();
  const names = ['place', 'groundAll', 'vents', 'rivets', 'check', 'outline', 'bounds', 'info', 'measure', 'volume',
    'union', 'subtract', 'intersect', 'hollow', 'negate', 'separate', 'mirror', 'array', 'radial', 'grid', 'alongPath', 'scatter',
    'connect', 'def', 'use', 'group', 'ground', 'camera', 'frameAll', 'env', 'palette', 'gradient', 'cutHole', 'slice', 'merge'];
  for (const n of names) assert.equal(typeof api[n], 'function', n);
  for (const n of names) assert.ok(spec.includes(n), `spec should document ${n}`);
});

test('spec states the key placement and colour rules', () => {
  for (const phrase of ['READ FIRST', 'place(part', 'neon is a light source', 'check()', 'anchor: \'bottom\'', 'autofix: off', 'MESH SCULPTING']) {
    assert.ok(spec.includes(phrase), phrase);
  }
});

test('every public script function and node method is documented in the spec', () => {
  const api = freshApi();
  const missing = Object.keys(api).filter(n => typeof api[n] === 'function' && !new RegExp('\\b' + n + '\\b').test(spec));
  const h = api.box({});
  const protoMissing = Object.getOwnPropertyNames(Object.getPrototypeOf(h))
    .filter(n => n !== 'constructor' && !n.startsWith('_') && !new RegExp('\\b' + n + '\\b').test(spec));
  assert.deepEqual([...missing, ...protoMissing], []);
});

test('spec documents all nine materials and the new shapes', () => {
  for (const w of ['brushed', 'rubber', 'fabric', 'pearl', 'frosted', 'frame(', 'bracket(', 'arrow(', 'cross(', 'wheel(', 'spiralStairs(']) {
    assert.ok(spec.includes(w), w);
  }
});
