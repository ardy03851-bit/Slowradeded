import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ICON_NAMES } from '../js/ui/icons.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const html = read('index.html');
const studioHtml = read('studio.html');
const idsOf = (page) => new Set([...page.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
const wantedIds = (files) => {
  const wanted = new Set();
  for (const f of files) {
    for (const m of read(f).matchAll(/getElementById\('([^']+)'\)/g)) wanted.add(m[1]);
    for (const m of read(f).matchAll(/\$\('([^']+)'\)/g)) wanted.add(m[1]);
    for (const m of read(f).matchAll(/bind\('([^']+)'/g)) wanted.add(m[1]);
  }
  return wanted;
};

function walk(dir) {
  return readdirSync(join(root, dir)).flatMap(f => {
    const rel = join(dir, f);
    return statSync(join(root, rel)).isDirectory() ? walk(rel) : [rel];
  });
}
const jsFiles = walk('js').filter(f => f.endsWith('.js'));

test('index.html references only files that exist', () => {
  const refs = [...html.matchAll(/(?:href|src)="((?!https?:|#)[^"]+)"/g)].map(m => m[1]);
  assert.ok(refs.length >= 8);
  for (const r of refs) assert.ok(existsSync(join(root, r)), `missing ${r}`);
});

test('favicons and manifest are wired up', () => {
  for (const rel of ['icon', 'apple-touch-icon', 'manifest']) assert.ok(html.includes(`rel="${rel}"`), rel);
  const m = JSON.parse(read('manifest.webmanifest'));
  for (const i of m.icons) assert.ok(existsSync(join(root, i.src)), i.src);
});

test('every getElementById target exists in index.html', () => {
  const ids = idsOf(html);
  // inspector ids are generated at runtime, and the Studio editor has its own page
  const wanted = wantedIds(jsFiles.filter(f => !f.endsWith('inspector.js') && !f.includes('/studio/')));
  assert.ok(wanted.size > 40);
  assert.deepEqual([...wanted].filter(id => !ids.has(id)), []);
});

test('every Studio element id exists in studio.html', () => {
  const wanted = wantedIds(jsFiles.filter(f => f.includes('/studio/')));
  assert.ok(wanted.size > 40);
  assert.deepEqual([...wanted].filter(id => !idsOf(studioHtml).has(id)), []);
});

test('studio.html references only files that exist, with unique ids', () => {
  const refs = [...studioHtml.matchAll(/(?:href|src)="((?!https?:|#)[^"]+)"/g)].map(m => m[1]);
  assert.ok(refs.length >= 3);
  for (const r of refs) assert.ok(existsSync(join(root, r)), `missing ${r}`);
  const ids = [...studioHtml.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  const used = [...studioHtml.matchAll(/data-icon="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(used.filter(n => !ICON_NAMES.includes(n)), []);
});

test('all data-icon names resolve to a defined icon', () => {
  const used = [...html.matchAll(/data-icon="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(used.filter(n => !ICON_NAMES.includes(n)), []);
});

test('every data-action in the HTML has a handler', async () => {
  const src = read('js/ui/actions.js');
  for (const m of html.matchAll(/data-action="(\w+)"/g)) assert.ok(new RegExp(`\\b${m[1]}\\(`).test(src), m[1]);
});

test('HTML ids are unique', () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
});

test('every relative JS import resolves', () => {
  for (const f of jsFiles) {
    for (const m of read(f).matchAll(/from '(\.[^']+)'/g)) {
      assert.ok(existsSync(join(root, dirname(f), m[1])), `${f} -> ${m[1]}`);
    }
  }
});

test('importmap versions match package.json (tests run against the same libs)', () => {
  const pkg = JSON.parse(read('package.json')).devDependencies;
  const map = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  assert.ok(map.three.includes(`three@${pkg.three}`));
  assert.ok(map['three-bvh-csg'].includes(`three-bvh-csg@${pkg['three-bvh-csg']}`));
  assert.ok(map['three-mesh-bvh'].includes(`three-mesh-bvh@${pkg['three-mesh-bvh']}`));
});

test('the spec file documents the headline CSG tools', () => {
  const spec = read('assets/ai-3d-modeling-spec.txt');
  for (const w of ['union(', 'negate(', 'subtract(', 'intersect(', 'hollow(', 'separate(', 'cutHole(', 'slice(']) assert.ok(spec.includes(w), w);
});

test('motion toggle exists and reduced-motion no longer kills animations', () => {
  const css = readFileSync(join(root, 'css', 'style.css'), 'utf8');
  assert.ok(html.includes('id="btnMotion"'));
  assert.ok(html.includes('dataset.motion'));
  assert.ok(!/prefers-reduced-motion/.test(css), 'UI must keep animating with iOS Reduce Motion on');
  assert.ok(css.includes('html[data-motion="gentle"]'));
});
