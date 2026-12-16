import { modelRoot } from './engine/scene-graph.js';
import { resetPrefabs } from './engine/script-api.js';
import { userLightsRoot, selectionBox, fitShadowFrustum, updateSelectionHelper, requestRender } from './render/stage.js';
import { state, notify } from './state.js';
import { createHistory } from './history.js';
import { removeImport } from './engine/import-store.js';
import { getGraphicsState, applyGraphicsState } from './render/quality.js';

/** Undo/redo for hand edits; a script run resets it. */
export const history = createHistory(modelRoot, {
  onRestore: () => { state.selected = []; refreshAll(); },
  onUpdate: () => document.dispatchEvent(new CustomEvent('history-update')),
  // Graphics and WebGL Lab settings travel with every step, so undo covers looks as well as geometry.
  captureExtra: getGraphicsState,
  restoreExtra: applyGraphicsState,
});

function disposeObject(root) {
  root.traverse(o => {
    if (!o.isMesh) return;
    o.geometry?.dispose?.();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach(m => m?.dispose?.());
    const saved = o.userData?.savedMaterial;
    (Array.isArray(saved) ? saved : [saved]).forEach(m => m?.dispose?.());
  });
}

export function clearScene() {
  history.reset();
  while (modelRoot.children.length) {
    const ch = modelRoot.children[0];
    modelRoot.remove(ch);
    disposeObject(ch);
  }
  while (userLightsRoot.children.length) userLightsRoot.remove(userLightsRoot.children[0]);
  resetPrefabs();
  state.selected = [];
  selectionBox.visible = false;
  refreshAll();
}

/** Forget the saved copy of any import that is being deleted, so it does not come back on reload. */
export function forgetSavedImports(nodes) {
  for (const node of nodes) {
    if (!node) continue;
    if (node.userData?.importId) removeImport(node.userData.importId);
    node.traverse?.(ch => { if (ch !== node && ch.userData?.importId) removeImport(ch.userData.importId); });
  }
}

/** Remove (and dispose) a node from the scene. */
export function deleteNodes(nodes) {
  history.push();
  forgetSavedImports(nodes);
  for (const o of nodes) o.parent?.remove(o); // disposed later by the history once it can no longer be undone
  state.selected = [];
  refreshAll();
}

export function sceneStats() {
  let parts = 0, tris = 0;
  modelRoot.traverse(o => {
    if (!o.isMesh) return;
    parts++;
    const g = o.geometry;
    if (g) tris += g.index ? g.index.count / 3 : (g.attributes.position ? g.attributes.position.count / 3 : 0);
  });
  return { parts, tris: Math.round(tris) };
}

/** Recompute stats, shadow frustum and notify every panel. */
export function refreshAll() {
  const { parts, tris } = sceneStats();
  document.getElementById('statParts').textContent = `${parts} ${parts === 1 ? 'part' : 'parts'}`;
  document.getElementById('statTris').textContent = `${tris.toLocaleString()} tris`;
  fitShadowFrustum();
  updateSelectionHelper();
  requestRender();
  notify();
  document.dispatchEvent(new CustomEvent('bench-workspace-change'));
}

