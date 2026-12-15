// Studio workspace persistence.
//
// The editor is a document, not a single imported model: shapes, imports, boolean results, material
// edits and transforms all need to come back. Snapshots store the real Studio document, including
// an intentionally empty one, so reopening Studio never silently replaces your work with a seed shape.
import * as THREE from 'three';
import { root, docState, onChange, emitChange, resetHistory, reassignIds } from './doc.js';
import { saveWorkspace, loadWorkspace } from '../engine/workspace-store.js';

const KEY = 'studio';
const SAVE_DELAY = 650;
let active = false;
let timer = 0;
let warned = false;

function serialize() {
  return {
    version: 1,
    scene: root.toJSON(),
    name: docState.name,
    detail: docState.detail,
    snap: docState.snap,
    snapStep: docState.snapStep,
  };
}

function disposeObject(object) {
  object.traverse((node) => {
    if (!node.isMesh) return;
    node.geometry?.dispose?.();
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) material?.dispose?.();
  });
}

function clearDocument() {
  for (const mesh of docState.objects) {
    root.remove(mesh);
    disposeObject(mesh);
  }
  docState.objects = [];
  docState.selection = [];
}

/**
 * Restore the saved Studio document. Returns false when there is nothing saved, so the caller can
 * seed a new document. A saved document with zero objects restores an empty workspace on purpose.
 */
export async function restoreStudioWorkspace() {
  let record = null;
  try {
    record = await loadWorkspace(KEY);
  } catch (err) {
    console.warn('Could not read the saved Studio workspace', err);
    return false;
  }
  const saved = record?.value;
  if (!saved || !saved.scene) return false;
  try {
    const loaded = new THREE.ObjectLoader().parse(saved.scene);
    clearDocument();
    while (loaded.children.length) root.add(loaded.children[0]);
    docState.objects = root.children.slice();
    docState.name = String(saved.name || 'Untitled model').slice(0, 60);
    docState.detail = Math.max(0.4, Math.min(2, Number(saved.detail) || 1));
    docState.snap = saved.snap !== false;
    docState.snapStep = Number(saved.snapStep) > 0 ? Number(saved.snapStep) : 0.25;
    reassignIds();
    resetHistory();
    emitChange('restore');
    return true;
  } catch (err) {
    console.warn('Could not restore the saved Studio workspace', err);
    clearDocument();
    emitChange('restore');
    return false;
  }
}

async function saveNow() {
  if (!active) return false;
  window.clearTimeout(timer);
  timer = 0;
  let snapshot;
  try {
    snapshot = serialize();
  } catch (err) {
    console.warn('Could not capture the Studio document', err);
    return false;
  }
  try {
    const ok = await saveWorkspace(KEY, snapshot);
    if (!ok && !warned) {
      warned = true;
      console.warn('The Studio document is too large to save on this device');
    }
    return ok;
  } catch (err) {
    console.warn('Could not save the Studio document', err);
    return false;
  }
}

function scheduleSave() {
  if (!active) return;
  window.clearTimeout(timer);
  timer = window.setTimeout(saveNow, SAVE_DELAY);
}

/** Start autosaving Studio. Selection changes do not alter the document, so they are skipped. */
export function initStudioWorkspace() {
  if (active) return;
  active = true;
  onChange((reason) => { if (reason !== 'select') scheduleSave(); });
  window.addEventListener('pagehide', () => { void saveNow(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void saveNow();
  });
  scheduleSave();
}

/** Flush any pending save, used by tests and by actions that want a guaranteed write. */
export function flushStudioWorkspace() {
  return saveNow();
}
