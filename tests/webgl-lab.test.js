import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_EFFECTS, MAX_LOOKS, FX_TYPES, LOOKS,
  createEffect, defaultStack, normalizeStack, normalizeLooks, buildWebGLLook, lookStack,
} from '../js/render/webgl-lab.js';

test('the default look keeps the original four WebGL effects', () => {
  const stack = defaultStack();
  assert.deepEqual(stack.map(f => f.type), ['edge', 'split', 'scan', 'poster']);
  assert.ok(stack.every(f => f.on && f.id && f.a >= 0 && f.a <= 1));
});

test('stack normalisation clamps values, skips unknown types and caps the stack', () => {
  const stack = normalizeStack([
    { type: 'edge', a: 4, b: -3 },
    { type: 'nope' },
    { type: 'custom', code: 'col.r = 1.0;' },
    ...Array.from({ length: 12 }, () => ({ type: 'scan' })),
  ]);
  assert.equal(stack.length, MAX_EFFECTS);
  assert.equal(stack[0].a, 1);
  assert.equal(stack[0].b, 0);
  assert.equal(stack[1].type, 'custom');
  assert.equal(stack[1].code, 'col.r = 1.0;');
  assert.equal(new Set(stack.map(f => f.id)).size, stack.length);
});

test('every effect type can be created with its own defaults', () => {
  for (const type of Object.keys(FX_TYPES)) {
    const fx = createEffect(type);
    assert.equal(fx.type, type);
    assert.ok(fx.a >= 0 && fx.a <= 1);
    assert.ok(fx.b >= 0 && fx.b <= 1);
  }
});

test('shader generation skips bypassed effects and keeps their uniform slots distinct', () => {
  const stack = normalizeStack([
    { type: 'edge' },
    { type: 'split', on: false },
    { type: 'scan' },
  ]);
  const look = buildWebGLLook(stack);
  assert.equal(look.active, 2);
  assert.deepEqual(look.slots.map(s => s.index), [0, 2]);
  assert.match(look.fragmentShader, /uniform float uA0;/);
  assert.match(look.fragmentShader, /uniform float uA2;/);
  assert.doesNotMatch(look.fragmentShader, /uniform float uA1;/);
  assert.match(look.fragmentShader, /void main\(\)/);
});

test('custom GLSL is inserted into the generated fragment shader', () => {
  const stack = normalizeStack([{ type: 'custom', code: 'col = vec3(0.25, 0.5, 0.75);', a: 0.4 }]);
  const look = buildWebGLLook(stack);
  assert.equal(look.active, 1);
  assert.match(look.fragmentShader, /vec3\(0\.25, 0\.5, 0\.75\)/);
  assert.equal(look.slots[0].a, 0.4);
});

test('saved looks normalise names, stacks and limits', () => {
  const looks = normalizeLooks([
    { name: '  My   Look ', stack: [{ type: 'edge' }] },
    { name: 'my look', stack: [{ type: 'scan' }] },
    { name: '', stack: [{ type: 'scan' }] },
    { name: 'Empty', stack: [] },
    ...Array.from({ length: 10 }, (_, i) => ({ name: `Look ${i}`, stack: [{ type: 'poster' }] })),
  ]);
  assert.equal(looks.length, MAX_LOOKS);
  assert.equal(looks[0].name, 'My Look');
  assert.equal(looks.filter(l => l.name.toLowerCase() === 'my look').length, 1);
  assert.ok(looks.every(l => l.stack.length > 0));
});

test('named looks are fresh editable stacks', () => {
  for (const key of Object.keys(LOOKS)) {
    const a = lookStack(key);
    const b = lookStack(key);
    assert.ok(a.length > 0);
    assert.notEqual(a[0].id, b[0].id);
    a[0].a = 0;
    assert.notEqual(b[0].a, 0);
  }
  assert.equal(lookStack('missing'), null);
});
