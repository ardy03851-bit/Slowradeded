// Undo / redo for hand edits. Snapshots record structure, transforms, visibility, names and materials;
// geometry is never copied, so objects removed by an edit stay alive until the history lets go of them.
const LIMIT = 50;

// Material properties captured on every snapshot, so surface edits from the inspector and Deep
// Inspect both undo cleanly. Only properties the material actually has are recorded.
const MAT_SCALARS = [
  'metalness', 'roughness', 'clearcoat', 'clearcoatRoughness', 'sheen', 'sheenRoughness',
  'iridescence', 'iridescenceIOR', 'transmission', 'ior', 'thickness', 'dispersion', 'anisotropy',
  'envMapIntensity', 'specularIntensity', 'reflectivity', 'emissiveIntensity', 'opacity', 'wireframe',
  'flatShading', 'toneMapped', 'transparent', 'depthWrite', 'alphaTest',
];
const MAT_RECOMPILE = ['flatShading', 'side', 'transparent', 'wireframe', 'alphaTest'];

function snapshotMaterial(m) {
  if (!m) return null;
  const s = { userData: m.userData ? { ...m.userData } : null };
  for (const k of MAT_SCALARS) if (k in m) s[k] = m[k];
  if (m.color?.getHex) s.color = m.color.getHex();
  if (m.emissive?.getHex) s.emissive = m.emissive.getHex();
  if (m.side !== undefined) s.side = m.side;
  return s;
}

function restoreMaterial(m, s) {
  if (!m || !s) return;
  let recompile = false;
  for (const k of MAT_SCALARS) {
    if (!(k in s) || !(k in m) || m[k] === s[k]) continue;
    m[k] = s[k];
    if (MAT_RECOMPILE.includes(k)) recompile = true;
  }
  if (s.color !== undefined && m.color?.setHex) m.color.setHex(s.color);
  if (s.emissive !== undefined && m.emissive?.setHex) m.emissive.setHex(s.emissive);
  if (s.side !== undefined && 'side' in m && m.side !== s.side) { m.side = s.side; recompile = true; }
  if (s.userData) m.userData = { ...s.userData };
  if (recompile) m.needsUpdate = true;
}

function walk(root, fn) { for (const c of root.children) { fn(c); walk(c, fn); } }

function disposeNode(o) {
  o.traverse(n => {
    if (!n.isMesh) return;
    n.geometry?.dispose?.();
    for (const m of [].concat(n.material, n.userData?.savedMaterial)) m?.dispose?.();
  });
}

export function createHistory(root, { onRestore = () => {}, onUpdate = () => {}, captureExtra, restoreExtra } = {}) {
  let undoStack = [];
  let redoStack = [];
  let lastPush = 0;
  let lastCoalesceKey = null;

  function capture() {
    const nodes = new Map();
    const parents = new Map([[root, root.children.slice()]]);
    const record = (o) => {
      const mat = o.isMesh ? (Array.isArray(o.material) ? o.material.slice() : o.material) : null;
      const m0 = Array.isArray(mat) ? mat[0] : mat;
      nodes.set(o, {
        pos: o.position.clone(), quat: o.quaternion.clone(), scale: o.scale.clone(),
        visible: o.visible, name: o.name, userData: { ...o.userData }, mat,
        color: m0?.color?.getHex?.(), rough: m0 && 'roughness' in m0 ? m0.roughness : undefined,
        base: m0?.userData?.baseColor, roughData: m0?.userData?.roughness,
        matStates: mat ? (Array.isArray(mat) ? mat : [mat]).map(snapshotMaterial) : null,
      });
      parents.set(o, o.children.slice());
    };
    // The root is part of the snapshot too: whole-model resizing scales it directly.
    record(root);
    walk(root, record);
    return { nodes, parents, extra: captureExtra ? captureExtra() : undefined };
  }

  const liveSet = () => { const s = new Set([root]); walk(root, o => s.add(o)); return s; };

  function apply(snap) {
    for (const [parent, kids] of snap.parents) {
      for (const c of parent.children) if (!kids.includes(c)) c.parent = null;
      parent.children = kids.slice();
      for (const c of kids) c.parent = parent;
    }
    for (const [o, r] of snap.nodes) {
      o.position.copy(r.pos); o.quaternion.copy(r.quat); o.scale.copy(r.scale);
      o.visible = r.visible; o.name = r.name; o.userData = { ...r.userData };
      if (o.isMesh && r.mat) {
        o.material = Array.isArray(r.mat) ? r.mat.slice() : r.mat;
        const m0 = Array.isArray(r.mat) ? r.mat[0] : r.mat;
        if (m0?.color && r.color !== undefined) m0.color.setHex(r.color);
        if (m0 && r.rough !== undefined) m0.roughness = r.rough;
        if (m0?.userData) { if (r.base !== undefined) m0.userData.baseColor = r.base; if (r.roughData !== undefined) m0.userData.roughness = r.roughData; }
        if (r.matStates) {
          const live = Array.isArray(r.mat) ? r.mat : [r.mat];
          r.matStates.forEach((state, i) => restoreMaterial(live[i], state));
        }
      }
    }
    root.updateMatrixWorld(true);
    if (restoreExtra && snap.extra !== undefined) restoreExtra(snap.extra);
    onRestore();
  }

  /** Objects referenced by any retained snapshot or the live scene. */
  function referenced() {
    const s = liveSet();
    for (const snap of [...undoStack, ...redoStack]) for (const o of snap.nodes.keys()) s.add(o);
    return s;
  }
  function sweep(candidates) {
    const keep = referenced();
    for (const o of candidates) if (!keep.has(o)) disposeNode(o);
  }

  return {
    /** Call immediately before a user edit. Rapid repeat calls (slider drags) coalesce when `coalesce` is set. */
    push(coalesce = false, coalesceKey = 'default') {
      const now = Date.now();
      if (coalesce && now - lastPush < 700 && lastCoalesceKey === coalesceKey) return;
      lastPush = now;
      lastCoalesceKey = coalesce ? coalesceKey : null;
      undoStack.push(capture());
      const dropped = redoStack; redoStack = [];
      let evicted = [];
      if (undoStack.length > LIMIT) evicted = [...undoStack.shift().nodes.keys()];
      sweep([...evicted, ...dropped.flatMap(s => [...s.nodes.keys()])]);
      onUpdate();
    },
    undo() {
      const snap = undoStack.pop();
      if (!snap) return false;
      redoStack.push(capture());
      apply(snap);
      onUpdate();
      return true;
    },
    redo() {
      const snap = redoStack.pop();
      if (!snap) return false;
      undoStack.push(capture());
      apply(snap);
      onUpdate();
      return true;
    },
    /** Forget everything (scene replaced by a script run). Detached objects are disposed. */
    reset() {
      const all = new Set();
      for (const snap of [...undoStack, ...redoStack]) for (const o of snap.nodes.keys()) all.add(o);
      undoStack = []; redoStack = [];
      sweep(all);
      onUpdate();
    },
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,
  };
}
