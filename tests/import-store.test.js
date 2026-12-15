import test from 'node:test';
import assert from 'node:assert/strict';

// A tiny in-memory localStorage so the store can be exercised without a browser.
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
};

const {
  listImports, addImport, removeImport, clearImports, replaceImports,
  importsBytes, toBase64, fromBase64, IMPORT_STORE_KEY, IMPORT_STORE_LIMIT,
} = await import('../js/engine/import-store.js');

const bytes = (n) => new Uint8Array(n).fill(7);

test('starts empty and reports no usage', () => {
  clearImports();
  assert.deepEqual(listImports(), []);
  assert.equal(importsBytes(), 0);
});

test('saves, lists and removes an import', () => {
  clearImports();
  const rec = addImport({ id: 'a1', name: 'chair.glb', glb: 'AAAA', size: 3 });
  assert.equal(rec.id, 'a1');
  assert.equal(listImports().length, 1);
  assert.ok(importsBytes() > 0);

  addImport({ id: 'b2', name: 'lamp.glb', glb: 'BBBB' });
  assert.deepEqual(listImports().map((r) => r.id), ['a1', 'b2']);

  removeImport('a1');
  assert.deepEqual(listImports().map((r) => r.id), ['b2']);
});

test('adding the same id replaces instead of duplicating', () => {
  clearImports();
  addImport({ id: 'x', name: 'old', glb: 'AAAA' });
  addImport({ id: 'x', name: 'new', glb: 'BBBB' });
  assert.deepEqual(listImports().map((r) => r.name), ['new']);
});

test('ignores records without an id or payload, and tolerates junk', () => {
  clearImports();
  assert.equal(addImport({ name: 'nope' }), null);
  assert.equal(addImport({ id: 'nope' }), null);
  replaceImports([{ id: 'ok', glb: 'AAAA' }, { nope: true }, null]);
  assert.deepEqual(listImports().map((r) => r.id), ['ok']);

  localStorage.setItem(IMPORT_STORE_KEY, 'not json');
  // A fresh module would re-read; the cache keeps the last good copy, so this must not throw.
  assert.ok(Array.isArray(listImports()));
});

test('refuses an import that would blow the storage budget', () => {
  clearImports();
  const huge = 'A'.repeat(Math.ceil(IMPORT_STORE_LIMIT / 0.75) + 8);
  assert.equal(addImport({ id: 'huge', name: 'huge', glb: huge }), null);
  assert.deepEqual(listImports(), []);
});

test('base64 helpers round-trip binary safely', () => {
  const src = bytes(70000);
  src[0] = 0;
  src[src.length - 1] = 255;
  const back = fromBase64(toBase64(src));
  assert.equal(back.length, src.length);
  assert.deepEqual(Array.from(back.slice(0, 4)), [0, 7, 7, 7]);
  assert.equal(back[back.length - 1], 255);
});

test('survives a device with no usable storage', async () => {
  const saved = globalThis.localStorage;
  delete globalThis.localStorage;
  const fresh = await import('../js/engine/import-store.js?nostore');
  assert.deepEqual(fresh.listImports(), []);
  assert.equal(fresh.addImport({ id: 'z', glb: 'AAAA' }), null);
  globalThis.localStorage = saved;
});
