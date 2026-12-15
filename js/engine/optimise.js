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
