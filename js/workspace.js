// Bench workspace: keep the scene as it was left, not just the script that built it.
//
// A script rebuild plus restored imports cannot represent hand edits, deleted parts or edited
// imported models. This module snapshots the real scene graph (including saved-import metadata and
// any script-added lights) and puts it back on the next visit. Autosave is debounced so dragging a
// handle does not serialise the scene on every pointer move, and it also runs when the page hides.
import * as THREE from 'three';
import { modelRoot, NodeHandle } from './engine/scene-graph.js';
import { userLightsRoot, frameObject } from './render/stage.js';
import { clearScene, refreshAll } from './scene-ops.js';
import { saveWorkspace, loadWorkspace } from './engine/workspace-store.js';

const KEY = 'bench';
const SAVE_DELAY = 650;
let active = false;
let timer = 0;
let warned = false;
let writing = null;

function serialize() {
  return {
    version: 1,
    scene: modelRoot.toJSON(),
    lights: userLightsRoot.toJSON(),
  };
}

function addLoaded(json, parent) {
  if (!json) return 0;
  const loaded = new THREE.ObjectLoader().parse(json);
  let count = 0;
  while (loaded.children.length) {
    const child = loaded.children[0];
    parent.add(child);
    child.traverse((node) => new NodeHandle(node));
    count++;
  }
  return count;
}

/**
 * Put a saved workspace back. Returns false when there is nothing saved, which lets the bench fall
 * back to building from the script. An empty saved scene is still a workspace: it restores blank.
 */
export async function restoreWorkspace() {
  let record = null;
  try {
    record = await loadWorkspace(KEY);
  } catch (err) {
    console.warn('Could not read the saved workspace', err);
    return false;
  }
  const snapshot = record?.value;
  if (!snapshot || !snapshot.scene) return false;
  clearScene();
  try {
    addLoaded(snapshot.scene, modelRoot);
    addLoaded(snapshot.lights, userLightsRoot);
    refreshAll();
    if (modelRoot.children.length) frameObject(modelRoot);
    return true;
  } catch (err) {
    console.warn('Could not restore the saved workspace', err);
    clearScene();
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
    console.warn('Could not capture the workspace', err);
    return false;
  }
  try {
    const ok = await saveWorkspace(KEY, snapshot);
    if (!ok && !warned) {
      warned = true;
      console.warn('The workspace is too large to save on this device');
    }
    return ok;
  } catch (err) {
    console.warn('Could not save the workspace', err);
    return false;
  }
}

function scheduleSave() {
  if (!active) return;
  window.clearTimeout(timer);
  timer = window.setTimeout(saveNow, SAVE_DELAY);
}

/** Start autosaving the bench workspace, and save once straight away. */
export function initWorkspacePersistence() {
  if (active) return;
  active = true;
  document.addEventListener('bench-workspace-change', scheduleSave);
  window.addEventListener('pagehide', () => { void saveNow(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void saveNow();
  });
  scheduleSave();
}

/** Flush any pending save, used by tests and by actions that want a guaranteed write. */
export function flushWorkspace() {
  writing = saveNow();
  return writing;
}
