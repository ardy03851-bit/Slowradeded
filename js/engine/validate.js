// Option validation: catches the silent mistakes AI-written scripts make
// (misspelled options, unknown materials, malformed vectors) and reports them
// after a run with "did you mean" hints. Nothing here throws.
import * as THREE from 'three';
import { isKnownMaterial, VALID_MATERIALS } from './materials.js';

const KNOWN_KEYS = new Set([
  'name', 'pos', 'rot', 'scale', 'size', 'mat', 'material', 'color', 'roughness', 'opacity', 'glow', 'parent',
  'anchor', 'negate', 'castShadow', 'receiveShadow', 'axis', 'radius', 'height', 'width', 'depth', 'length',
  'segments', 'radialSegments', 'heightSegments', 'bevel', 'bevelSegments', 'tube', 'arc', 'outerRadius', 'innerRadius',
  'sides', 'points', 'holes', 'type', 'thickness', 'teeth', 'toothDepth', 'bore', 'hole', 'steps', 'rise', 'run',
  'turns', 'pitch', 'spokes', 'rimRadius', 'rimColor', 'tireColor', 'columnRadius', 'columnColor', 'angle', 'border',
  'arm', 'headLength', 'headWidth', 'headHeight', 'headSides', 'rings', 'path', 'closed', 'profile', 'topRadius',
  'bottomRadius', 'radiusTop', 'radiusBottom', 'detail', 'sections', 'inset', 'taper', 'twist', 'count', 'center',
  'startAngle', 'endAngle', 'alignToCenter', 'gap', 'spacing', 'cols', 'rows', 'layers', 'jitter', 'seed', 'shape',
  'wireframe', 'log', 'tolerance', 'keep', 'normalize', 'points', 'curve', 'rotate', 'offset', 'ground', 'dx', 'dy', 'dz',
  'innerColor', 'outerColor', 'from', 'to', 'by', 'mirror', 'copies', 'flat', 'cap', 'caps', 'capped', 'top', 'bottom',
  'blend', 'uSteps', 'vSteps', 'closeU', 'closeV', 'res', 'level', 'bounds', 'base', 'double', 'vertices', 'triangles', 'maxTriangles', 'levels', 'iterations', 'amount',
  'face', 'faces', 'diameter', 'major', 'minor', 'sweep', 'edge', 'edges', 'chamfer', 'fillet', 'smooth', 'lift',
]);

const ALIASES = { colour: 'color', position: 'pos', rotation: 'rot', dimensions: 'size', materialType: 'mat' };

/** Issues collected since the last drainIssues() call. */
const issues = [];
const seen = new Set();
export function drainIssues() { seen.clear(); return issues.splice(0, issues.length); }
export function reportIssue(msg) {
  if (seen.has(msg) || issues.length >= 25) return;
  seen.add(msg);
  issues.push(msg);
}

function edit(a, b) {
  const m = a.length, n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1].toLowerCase() === b[j - 1].toLowerCase() ? 0 : 1));
  }
  return d[m][n];
}
export function suggest(word, list) {
  let best = null, bd = 3;
  for (const k of list) { const dist = edit(word, k); if (dist < bd) { bd = dist; best = k; } }
  return best;
}

const isVec = (v, n) => Array.isArray(v) && v.length === n && v.every(x => Number.isFinite(Number(x)));

/** Check one shape-creation call. `kind` is the shape name used in messages. */
export function validateOptions(kind, opts) {
  if (!opts || typeof opts !== 'object' || Array.isArray(opts)) return;
  for (const [bad, good] of Object.entries(ALIASES)) {
    if (opts[bad] !== undefined && opts[good] === undefined) { opts[good] = opts[bad]; delete opts[bad]; reportIssue(`${kind}: auto-fixed option "${bad}" to "${good}".`); }
  }
  if (typeof opts.color === 'string' && /^[0-9a-f]{6}$/i.test(opts.color)) { reportIssue(`${kind}: auto-fixed color "${opts.color}" to "#${opts.color}".`); opts.color = '#' + opts.color; }
  for (const key of Object.keys(opts)) {
    if (KNOWN_KEYS.has(key) || opts[key] === undefined) continue;
    const s = suggest(key, KNOWN_KEYS);
    reportIssue(`${kind}: unknown option "${key}" is ignored${s ? ` (did you mean "${s}"?)` : ''}.`);
  }
  const m = opts.mat ?? opts.material;
  if (m !== undefined && !isKnownMaterial(m)) {
    const s = suggest(String(m).toLowerCase(), VALID_MATERIALS);
    reportIssue(`${kind}: unknown material "${m}" became plastic${s ? ` (did you mean "${s}"?)` : `; valid: ${VALID_MATERIALS.join(', ')}`}.`);
  }
  if (opts.color !== undefined && typeof opts.color !== 'number') {
    try { new THREE.Color(opts.color); } catch { reportIssue(`${kind}: color "${opts.color}" is not valid; use '#rrggbb'.`); }
    if (typeof opts.color === 'string' && !/^#|^rgb|^hsl/i.test(opts.color) && /^[0-9a-f]{6}$/i.test(opts.color)) {
      reportIssue(`${kind}: color "${opts.color}" is missing the leading '#'.`);
    }
  }
  for (const k of ['pos', 'rot']) {
    if (opts[k] !== undefined && !isVec(opts[k], 3)) reportIssue(`${kind}: ${k} must be [x, y, z] numbers, got ${JSON.stringify(opts[k])}.`);
  }
  if (opts.size !== undefined && !(Number.isFinite(Number(opts.size)) || (Array.isArray(opts.size) && opts.size.length >= 2 && opts.size.every(x => Number.isFinite(Number(x)))))) {
    reportIssue(`${kind}: size must be a number or [w, h, d], got ${JSON.stringify(opts.size)}.`);
  }
  for (const k of ['radius', 'height', 'width', 'depth', 'length']) {
    if (opts[k] !== undefined && (!Number.isFinite(Number(opts[k])) || Number(opts[k]) <= 0)) reportIssue(`${kind}: ${k} must be a positive number, got ${JSON.stringify(opts[k])}.`);
  }
  if (opts.opacity !== undefined && (Number(opts.opacity) < 0 || Number(opts.opacity) > 1)) reportIssue(`${kind}: opacity must be between 0 and 1.`);
  if (opts.roughness !== undefined && (Number(opts.roughness) < 0 || Number(opts.roughness) > 1)) reportIssue(`${kind}: roughness must be between 0 and 1.`);
  if (opts.parent !== undefined && opts.parent !== null && typeof opts.parent !== 'object') reportIssue(`${kind}: parent must be a group handle.`);
}

/** AI chats often wrap code in a markdown fence or add a language label: strip both so pasting just works. */
export function cleanScript(code) {
  let t = String(code).replace(/^\uFEFF/, '').trim();
  const fence = t.match(/```[a-zA-Z]*\n([\s\S]*?)```/);
  if (fence) t = fence[1].trim();
  t = t.replace(/^(?:javascript|js)\s*\n/i, '');
  return t;
}
