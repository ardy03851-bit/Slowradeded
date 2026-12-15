// Undo / redo for hand edits. Snapshots record structure, transforms, visibility, names and materials;
// geometry is never copied, so objects removed by an edit stay alive until the history lets go of them.
const LIMIT = 50;

function walk(root, fn) { for (const c of root.children) { fn(c); walk(c, fn); } }

function disposeNode(o) {
  o.traverse(n => {
    if (!n.isMesh) return;
    n.geometry?.dispose?.();
    for (const m of [].concat(n.material, n.userData?.savedMaterial)) m?.dispose?.();
  });
}

export function createHistory(root, { onRestore = () => {}, onUpdate = () => {} } = {}) {
  let undoStack = [];
  let redoStack = [];
  let lastPush = 0;

  function capture() {
    const nodes = new Map();
    const parents = new Map([[root, root.children.slice()]]);
    walk(root, (o) => {
      const mat = o.isMesh ? (Array.isArray(o.material) ? o.material.slice() : o.material) : null;
      const m0 = Array.isArray(mat) ? mat[0] : mat;
      nodes.set(o, {
        pos: o.position.clone(), quat: o.quaternion.clone(), scale: o.scale.clone(),
        visible: o.visible, name: o.name, userData: { ...o.userData }, mat,
        color: m0?.color?.getHex?.(), rough: m0 && 'roughness' in m0 ? m0.roughness : undefined,
        base: m0?.userData?.baseColor, roughData: m0?.userData?.roughness,
      });
      parents.set(o, o.children.slice());
    });
    return { nodes, parents };
  }

  const liveSet = () => { const s = new Set(); walk(root, o => s.add(o)); return s; };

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
      }
    }
    root.updateMatrixWorld(true);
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
    push(coalesce = false) {
      const now = Date.now();
      if (coalesce && now - lastPush < 700) return;
      lastPush = now;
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
