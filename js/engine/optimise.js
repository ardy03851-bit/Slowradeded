// Automatic model optimisation.
//
// Every mesh is welded with mergeVertices(), which only merges vertices whose
// position, normal and uv are all identical. Rendering is therefore byte-for-byte
// the same silhouette and shading, but the GPU receives an indexed buffer with
// far fewer vertices to transform, and the duplicated attribute data disappears.
//
// The pass is deliberately conservative: grouped CSG solids (more than one
// material), skinned meshes and anything without a position attribute are left
// alone so nothing can change appearance or break.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const STORE = 'bench.optimise.v1';

export const optimiseState = { enabled: true };

/** Read the saved preference. Defaults to on; storage failures keep the default. */
export function loadOptimise() {
  try {
    const saved = localStorage.getItem(STORE);
    if (saved === '0') optimiseState.enabled = false;
    else if (saved === '1') optimiseState.enabled = true;
  } catch { /* private mode: keep default */ }
  return optimiseState.enabled;
}

/** Turn automatic optimisation on or off and remember the choice. */
export function setOptimise(enabled) {
  optimiseState.enabled = Boolean(enabled);
  try { localStorage.setItem(STORE, optimiseState.enabled ? '1' : '0'); } catch { /* private mode */ }
  return optimiseState.enabled;
}

const triangleCount = (g) => Math.round((g.index ? g.index.count : (g.attributes.position?.count || 0)) / 3);

/** Summed area of every triangle, used as a cheap proxy for "does this still look the same". */
function surfaceArea(geom) {
  const pos = geom.attributes.position;
  if (!pos) return 0;
  const idx = geom.index;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const count = idx ? idx.count : pos.count;
  let area = 0;
  for (let i = 0; i + 2 < count; i += 3) {
    const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    area += b.sub(a).cross(c.sub(a)).length() * 0.5;
  }
  return area;
}

function shapeSignature(geom) {
  geom.computeBoundingBox();
  const box = geom.boundingBox;
  return {
    size: box ? box.getSize(new THREE.Vector3()) : new THREE.Vector3(),
    center: box ? box.getCenter(new THREE.Vector3()) : new THREE.Vector3(),
    area: surfaceArea(geom),
  };
}

/**
 * Reject a decimation that moved the silhouette, the bounds or the surface area beyond a
 * tolerance. Cheap and conservative: a simplification that changes how a part reads is discarded
 * and the original geometry kept, so "optimise" can never quietly wreck a model.
 */
function preservesShape(before, after) {
  const a = shapeSignature(before), b = shapeSignature(after);
  const diag = a.size.length() || 1;
  if (a.center.distanceTo(b.center) > diag * 0.01) return false;
  for (const k of ['x', 'y', 'z']) {
    if (Math.abs(a.size[k] - b.size[k]) > Math.max(a.size[k] * 0.012, diag * 0.006)) return false;
  }
  if (a.area > 1e-6 && Math.abs(a.area - b.area) / a.area > 0.04) return false;
  return true;
}

/** Whole-scene vertex/triangle totals. */
export function optimiseTotals(root) {
  const totals = { meshes: 0, verts: 0, tris: 0 };
  root.traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    totals.meshes++;
    totals.verts += o.geometry.attributes.position?.count || 0;
    totals.tris += triangleCount(o.geometry);
  });
  return totals;
}

/** True when a geometry can be welded without any visible change. */
function canWeld(mesh, geom, shared) {
  if (!geom?.attributes?.position) return false;
  if (geom.userData?.optimised) return false;
  // Only genuinely multi-material meshes depend on group ranges; primitives like BoxGeometry carry
  // one group per face even with a single material, and those are safe (groups are copied over).
  if (Array.isArray(mesh.material) && mesh.material.length > 1) return false;
  if (mesh.isSkinnedMesh) return false;
  if (geom.attributes.skinIndex || geom.attributes.skinWeight) return false;
  if (geom.morphAttributes && Object.keys(geom.morphAttributes).length) return false;
  if (shared.get(geom) > 1) return false; // shared buffers: leave the first owner alone too
  return true;
}

/**
 * Optimise every mesh under `root` in place.
 * @returns {{meshes:number, before:number, after:number, saved:number}}
 */
export function optimiseScene(root) {
  const shared = new Map();
  root.traverse(o => {
    if (o.isMesh && o.geometry) shared.set(o.geometry, (shared.get(o.geometry) || 0) + 1);
  });

  const stats = { meshes: 0, before: 0, after: 0, saved: 0 };
  root.traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    const geom = o.geometry;
    if (!canWeld(o, geom, shared)) return;
    const before = geom.attributes.position.count;
    let welded;
    try { welded = mergeVertices(geom); } catch { return; }
    if (!welded || !welded.attributes?.position) return;
    welded.userData = { ...geom.userData, optimised: true };
    // Groups index into the same triangle order (welding never changes topology), so carry them over.
    if (geom.groups.length) {
      welded.clearGroups();
      for (const grp of geom.groups) welded.addGroup(grp.start, grp.count, grp.materialIndex);
    }
    welded.computeBoundingBox();
    welded.computeBoundingSphere();
    if (triangleCount(welded) !== triangleCount(geom)) return; // never alter topology, only vertex reuse
    o.geometry = welded;
    if ((shared.get(geom) || 0) === 1) geom.dispose();
    shared.delete(geom);
    stats.meshes++;
    stats.before += before;
    stats.after += welded.attributes.position.count;
    stats.saved += Math.max(0, before - welded.attributes.position.count);
    o.frustumCulled = true;
  });
  return stats;
}

/** Run the pass only when the user has it switched on. */
export function autoOptimise(root) {
  if (!optimiseState.enabled) return null;
  try { return optimiseScene(root); } catch (err) { console.warn('optimise failed', err); return null; }
}

/** Human-readable summary for the console strip, or '' when nothing changed. */
export function optimiseSummary(stats) {
  if (!stats || !stats.meshes) return '';
  const pct = stats.before > 0 ? Math.round((stats.saved / stats.before) * 100) : 0;
  return `Optimised ${stats.meshes} mesh${stats.meshes === 1 ? '' : 'es'}: ${stats.before.toLocaleString()} → ${stats.after.toLocaleString()} vertices${pct > 0 ? ` (${pct}% lighter)` : ''}.`;
}

/* ---------- Triangle reduction ---------- */

// Decimation is user-triggered only: it is slower than welding and must never run per keystroke.
// Meshes outside this band are left alone — tiny ones gain nothing and huge imports would block
// the main thread for too long.
const SIMPLIFY_MIN_TRIS = 1200;
const SIMPLIFY_MAX_TRIS = 90000;

function canSimplify(mesh, geom, shared) {
  if (!geom?.attributes?.position) return false;
  if (geom.userData?.simplified) return false;
  if (shared.get(geom) > 1) return false;
  if (Array.isArray(mesh.material) && mesh.material.length > 1) return false;
  if (geom.groups && geom.groups.length > 1) return false; // group ranges would be lost
  if (mesh.isSkinnedMesh) return false;
  if (geom.attributes.skinIndex || geom.attributes.skinWeight) return false;
  if (geom.morphAttributes && Object.keys(geom.morphAttributes).length) return false;
  return true;
}

/**
 * Reduce triangle count on heavy meshes, keeping the shape within a tight tolerance.
 * Each candidate is simplified, measured against the original (bounds, centre, surface area) and
 * discarded unless it still reads as the same part.
 * @returns {Promise<{meshes:number,trisBefore:number,trisAfter:number,rejected:number}>}
 */
export async function simplifyScene(root, { target = 0.5, minTris = SIMPLIFY_MIN_TRIS, maxTris = SIMPLIFY_MAX_TRIS } = {}) {
  const { SimplifyModifier } = await import('three/addons/modifiers/SimplifyModifier.js');
  const modifier = new SimplifyModifier();

  const shared = new Map();
  root.traverse(o => { if (o.isMesh && o.geometry) shared.set(o.geometry, (shared.get(o.geometry) || 0) + 1); });

  const stats = { meshes: 0, trisBefore: 0, trisAfter: 0, rejected: 0 };
  const candidates = [];
  root.traverse(o => { if (o.isMesh && o.geometry && canSimplify(o, o.geometry, shared)) candidates.push(o); });

  for (const mesh of candidates) {
    const geom = mesh.geometry;
    const tris = triangleCount(geom);
    if (tris < minTris || tris > maxTris) continue;
    const verts = geom.attributes.position.count;
    const remove = Math.min(verts - 8, Math.floor(verts * (1 - target)));
    if (remove < 8) continue;
    let out = null;
    try { out = modifier.modify(geom, remove); } catch { continue; }
    if (!out?.attributes?.position) continue;
    const outTris = triangleCount(out);
    if (outTris >= tris * 0.94) continue;           // no meaningful gain
    if (!preservesShape(geom, out)) { stats.rejected++; continue; }
    out.userData = { ...geom.userData, simplified: true };
    out.computeBoundingBox();
    out.computeBoundingSphere();
    mesh.geometry = out;
    geom.dispose();
    shared.delete(geom);
    stats.meshes++;
    stats.trisBefore += tris;
    stats.trisAfter += outTris;
  }
  return stats;
}

/**
 * Full user-facing optimisation: weld duplicate vertices, then reduce triangles where it is safe,
 * then weld the lighter geometry so the GPU still gets an indexed buffer.
 * @returns {Promise<{before:object,after:object,weld:object,simplify:object|null}|null>}
 */
export async function optimiseModel(root, opts = {}) {
  if (!root) return null;
  const before = optimiseTotals(root);
  const weld = optimiseScene(root);
  let simplify = null;
  if (opts.simplify !== false) {
    try { simplify = await simplifyScene(root, opts); } catch (err) { console.warn('simplify failed', err); }
    if (simplify?.meshes) optimiseScene(root);
  }
  return { before, after: optimiseTotals(root), weld, simplify };
}

/** One-line result for the console strip and toasts. */
export function optimiseReport(result) {
  if (!result) return '';
  const { before, after, simplify } = result;
  const pct = before.tris > 0 ? Math.round(((before.tris - after.tris) / before.tris) * 100) : 0;
  if (!pct && before.tris === after.tris) {
    return simplify?.rejected ? 'Already optimised — further reduction would change the look.' : 'Already optimised.';
  }
  const reduced = simplify?.meshes ? ` · ${simplify.meshes} mesh${simplify.meshes === 1 ? '' : 'es'} decimated` : '';
  return `Optimised ${before.meshes} mesh${before.meshes === 1 ? '' : 'es'}: ${before.tris.toLocaleString()} → ${after.tris.toLocaleString()} triangles (${pct}% lighter)${reduced}.`;
}
