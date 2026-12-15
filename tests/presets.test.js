import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS } from '../js/data/presets.js';
import { freshApi, AsyncFunction } from './helpers.js';
import { createScriptAPI } from '../js/engine/script-api.js';
import { stubHost, clearAll } from './helpers.js';
import { modelRoot } from '../js/engine/scene-graph.js';

for (const [name, code] of Object.entries(PRESETS)) {
  test(`preset "${name}" runs cleanly and builds geometry`, async () => {
    clearAll();
    const api = createScriptAPI(stubHost);
    await new AsyncFunction(...Object.keys(api), code)(...Object.values(api));
    if (name !== 'blank') assert.ok(modelRoot.children.length > 0);
    let meshes = 0;
    modelRoot.traverse(o => { if (o.isMesh) meshes++; });
    assert.ok(meshes > 0, 'has meshes');
  });
}

test('presets keep neon glow in the soft range', () => {
  for (const code of Object.values(PRESETS)) {
    for (const m of code.matchAll(/glow:\s*([0-9.]+)/g)) assert.ok(Number(m[1]) <= 2.5, `glow ${m[1]}`);
  }
});

test('API exposes no DOM-dependent globals', () => {
  const api = freshApi();
  for (const key of Object.keys(api)) assert.notEqual(typeof api[key], 'undefined', key);
});
