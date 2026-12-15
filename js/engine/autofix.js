// Automatic repairs for the mistakes AI-written scripts make most often.
// Source fixes run before/while compiling; scene fixes run after the script finished.
// Every change is returned as a plain-English note so the console can show "Auto-fix: ...".
import { modelRoot, computeWorldBounds } from './scene-graph.js';

/** Split code into code / string / comment segments so renames never touch text inside quotes. */
function segments(code) {
  const out = [];
  let i = 0, start = 0, code0 = true;
  const push = (end, isCode) => { if (end > start) out.push({ text: code.slice(start, end), isCode }); start = end; };
  while (i < code.length) {
    const c = code[i], n = code[i + 1];
    if (c === '/' && n === '/') { push(i, true); const e = code.indexOf('\n', i); i = e < 0 ? code.length : e; push(i, false); continue; }
    if (c === '/' && n === '*') { push(i, true); const e = code.indexOf('*/', i + 2); i = e < 0 ? code.length : e + 2; push(i, false); continue; }
    if (c === '"' || c === "'" || c === '`') {
      push(i, true);
      i++;
      while (i < code.length && code[i] !== c) { if (code[i] === '\\') i++; i++; }
      i++;
      push(Math.min(i, code.length), false);
      continue;
    }
    i++;
  }
  void code0;
  push(code.length, true);
  return out;
}

/** Rename identifier `name` everywhere it is code (not a property access or an object key). */
export function renameIdentifier(code, name, to) {
  const re = new RegExp(`(^|[^\\w$.])${name.replace(/\$/g, '\\$')}(?![\\w$])`, 'g');
  return segments(code).map(s => {
    if (!s.isCode) return s.text;
    return s.text.replace(re, (m, pre, off, str) => {
      const after = str.slice(off + m.length);
      const before = str.slice(0, off + pre.length);
      const isKey = /[{,]\s*$/.test(before) && /^\s*:/.test(after);
      return isKey ? m : `${pre}${to}`;
    });
  }).join('');
}

/** Extract the identifier from a "has already been declared" style SyntaxError message. */
export function declaredName(message) {
  const m = String(message).match(/['"`]([A-Za-z_$][\w$]*)['"`]/);
  return m ? m[1] : null;
}

/**
 * Compile `code` with the API names as parameters. If a variable reuses an API name
 * (const box = ..., let shade = ...) rename it and try again. Returns { fn, code, notes }.
 */
export function compileWithFixes(AsyncFunction, names, code) {
  const notes = [];
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      return { fn: new AsyncFunction(...names, code), code, notes };
    } catch (err) {
      const id = err instanceof SyntaxError && /declared|declare|duplicate/i.test(err.message) ? declaredName(err.message) : null;
      if (!id) throw err;
      const to = `${id}_`;
      const next = renameIdentifier(code, id, to);
      if (next === code) throw err;
      notes.push(`renamed your variable "${id}" to "${to}" because "${id}" is a built-in tool name.`);
      code = next;
    }
  }
  return { fn: new AsyncFunction(...names, code), code, notes };
}

const tops = () => modelRoot.children.filter(c => !c.userData?.isNegative);

function shiftAll(dx, dy, dz) {
  for (const c of modelRoot.children) { c.position.x += dx; c.position.y += dy; c.position.z += dz; c.updateMatrixWorld(true); }
}

function isGroundSlab(b, whole) {
  return b.size[1] < whole.size[1] * 0.12 && b.size[0] >= whole.size[0] * 0.85 && b.size[2] >= whole.size[2] * 0.85;
}

/** Repair the finished scene. Returns an array of notes. Safe to call on an empty scene. */
export function autoFixScene() {
  const notes = [];
  let rows = tops();
  if (!rows.length) return notes;
  let whole = computeWorldBounds(modelRoot);
  let span = Math.max(...whole.size);
  if (!Number.isFinite(span) || span <= 0) return notes;

  // 1. Tiny models: scale up so details stay visible and booleans stay reliable.
  if (span < 0.5 && span > 0.005) {
    let f = 1;
    while (span * f < 1 && f < 1000) f *= 10;
    for (const c of modelRoot.children) { c.position.multiplyScalar(f); c.scale.multiplyScalar(f); c.updateMatrixWorld(true); }
    notes.push(`the model was only ${span.toFixed(3)} units across, so it was scaled x${f} (use \`const S = ${f}\` to size it yourself).`);
    whole = computeWorldBounds(modelRoot);
    span *= f;
    notes.scaled = true;
  }

  // 2. Snap tiny gaps: a part that floats just off its neighbours is moved to touch the nearest one.
  rows = tops().map(c => ({ c, b: computeWorldBounds(c) }));
  if (rows.length > 1) {
    const eps = Math.min(0.03, Math.max(0.0005, span * 0.004));
    const touches = (a, b) => [0, 1, 2].every(k => a.min[k] <= b.max[k] + eps && a.max[k] >= b.min[k] - eps);
    for (const r of rows) {
      if (rows.some(q => q !== r && touches(r.b, q.b))) continue;
      let best = null;
      for (const q of rows) {
        if (q === r) continue;
        const gap = [0, 1, 2].map(k => r.b.min[k] > q.b.max[k] ? q.b.max[k] - r.b.min[k] : r.b.max[k] < q.b.min[k] ? q.b.min[k] - r.b.max[k] : 0);
        const d = Math.hypot(...gap);
        if (!best || d < best.d) best = { d, gap, q };
      }
      if (best && best.d > 0 && best.d <= span * 0.08) {
        r.c.position.x += best.gap[0]; r.c.position.y += best.gap[1]; r.c.position.z += best.gap[2];
        r.c.updateMatrixWorld(true);
        r.b = computeWorldBounds(r.c);
        notes.push(`moved "${r.c.name || r.c.userData?.kind}" ${best.d.toFixed(3)} to touch "${best.q.c.name || best.q.c.userData?.kind}".`);
      }
    }
  }

  // 3. Put the whole model on the floor (unless a floor slab is part of it).
  whole = computeWorldBounds(modelRoot);
  const tol = Math.max(0.02, span * 0.004);
  const low = tops().map(c => computeWorldBounds(c)).sort((a, b) => a.min[1] - b.min[1])[0];
  if (low && Math.abs(whole.min[1]) > tol && !(low && isGroundSlab(low, whole) && whole.min[1] < 0)) {
    shiftAll(0, -whole.min[1], 0);
    notes.push(`moved the model ${whole.min[1] < 0 ? 'up' : 'down'} ${Math.abs(whole.min[1]).toFixed(2)} so it rests on the floor.`);
  }
  return notes;
}
