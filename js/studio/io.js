// Studio import / export.
//
// Reads the same mainstream formats as the bench, writes GLB / OBJ / STL for round-tripping, and
// keeps the "send to bench" hand-off in one place so both windows agree on the payload.
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { ensureCSGReady } from '../engine/geometry.js';
import { createMaterial } from '../engine/materials.js';
import { root, addMesh } from './doc.js';
import { toBase64, fromBase64 } from '../engine/import-store.js';
import { toast } from './toast.js';

export const HANDOFF_KEY = 'bench.studio.handoff';
export const RESULT_KEY = 'bench.studio.result';
export const MAX_HANDOFF = 4_000_000;
// Storage hand-offs are only meaningful right after the bench opens Studio. Older payloads are
// leftovers from a previous launch and must not replace the workspace saved since then.
const HANDOFF_MAX_AGE = 5 * 60 * 1000;

const extOf = (name) => String(name).toLowerCase().split('.').pop();

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Whole document as a binary glTF (ArrayBuffer). */
export function exportSceneGLB() {
  return new Promise((resolve, reject) => {
    new GLTFExporter().parse(root, (res) => resolve(res), reject, { binary: true });
  });
}

export function exportBase64() {
  return exportSceneGLB().then((buf) => toBase64(new Uint8Array(buf)));
}

/** Store a payload for the other window and tell it we are done. */
export function sendToBench(base64, name) {
  const payload = { glb: base64, name: name || 'Studio model', at: Date.now() };
  try { localStorage.setItem(RESULT_KEY, JSON.stringify(payload)); } catch { /* too large: postMessage still works */ }
  try {
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage({ type: 'studio:model', ...payload }, window.location.origin);
    }
  } catch (err) {
    console.warn('Could not reach the bench window', err);
  }
  return payload;
}

export async function sendCurrentToBench(name) {
  const base64 = await exportBase64();
  if (base64.length > MAX_HANDOFF) throw new Error('This model is too large to hand over — export a GLB instead');
  sendToBench(base64, name);
  return base64.length;
}

/** Read a model handed over by the bench (once), returning the file name. */
export async function consumeHandoff() {
  // Only a bench launch carries the marker. A plain Studio visit restores its saved workspace and
  // drops any hand-off left behind by an earlier bench session.
  const fromBench = new URLSearchParams(window.location.search).has('handoff');
  if (!fromBench) {
    try { localStorage.removeItem(HANDOFF_KEY); } catch { /* ignore */ }
    return null;
  }
  let payload = null;
  try {
    const raw = localStorage.getItem(HANDOFF_KEY);
    if (raw) {
      payload = JSON.parse(raw);
      localStorage.removeItem(HANDOFF_KEY);
      const at = Number(payload?.at);
      if (!Number.isFinite(at) || Math.abs(Date.now() - at) > HANDOFF_MAX_AGE) payload = null;
    }
    if (!payload) {
      const res = localStorage.getItem(RESULT_KEY);
      // Only treat a stale result as an import when this window was opened by the bench.
      if (res && window.opener) payload = JSON.parse(res);
    }
  } catch {
    payload = null;
  }
  if (!payload || !payload.glb) return null;
  const count = await loadBase64(payload.glb, payload.name);
  return { name: payload.name || 'Bench model', count };
}

/** Put a base64 GLB payload into the document, one object per top-level node. */
export async function loadBase64(base64, name) {
  const buffer = fromBase64(base64).buffer;
  const gltf = await new Promise((ok, bad) => new GLTFLoader().parse(buffer, '', ok, bad));
  const group = gltf.scene;
  let count = 0;
  for (const child of [...group.children]) {
    group.remove(child);
    count += addNode(child, child.name || name || 'Bench model');
  }
  if (!count) count = addNode(group, name || 'Bench model');
  return Math.max(1, count);
}

/**
 * Add a loaded node to the document. Wrapper groups are walked through so every object ends up as
 * an editable mesh, which is what the tools, booleans and history all expect.
 */
function addNode(node, fallbackName) {
  if (node.isMesh || node.geometry) {
    addMesh(node, node.name || fallbackName);
    return 1;
  }
  let added = 0;
  for (const child of [...node.children]) {
    node.remove(child);
    added += addNode(child, node.name || fallbackName);
  }
  if (!added) {
    addMesh(node, fallbackName);
    return 1;
  }
  return added;
}

/** Load a payload handed over in a message from the bench. */
export async function loadModelPayload(payload) {
  if (!payload || !payload.glb) return null;
  const count = await loadBase64(payload.glb, payload.name);
  return { name: payload.name || 'Bench model', count };
}

/**
 * Ask the bench window for the model it wants to open here. The bench answers with either a model
 * payload or a "none" marker, so opening Studio on its own never waits on an empty promise.
 */
export function requestHandoff(timeout = 5000) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('message', onMessage);
      clearTimeout(timer);
      resolve(value);
    };
    const onMessage = (event) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data || {};
      if (data.type === 'studio:none') done(null);
      else if (data.type === 'studio:model' && data.glb) done(data);
    };
    window.addEventListener('message', onMessage);
    const timer = setTimeout(() => done(null), timeout);
    try {
      if (!window.opener || window.opener.closed) { done(null); return; }
      window.opener.postMessage({ type: 'studio:ready' }, window.location.origin);
    } catch {
      done(null);
    }
  });
}

export async function importFiles(files) {
  const list = Array.from(files || []);
  if (!list.length) return 0;
  let added = 0;
  for (const file of list) {
    const ext = extOf(file.name);
    try {
      if (ext === 'glb' || ext === 'gltf') {
        const buf = await file.arrayBuffer();
        const gltf = await new Promise((ok, bad) => new GLTFLoader().parse(buf, '', ok, bad));
        const children = [...gltf.scene.children];
        if (!children.length) added += addNode(gltf.scene, file.name);
        for (const child of children) {
          gltf.scene.remove(child);
          added += addNode(child, child.name || file.name);
        }
      } else if (ext === 'obj') {
        const obj = new OBJLoader().parse(await file.text());
        for (const child of [...obj.children]) {
          obj.remove(child);
          added += addNode(child, child.name || file.name);
        }
      } else if (ext === 'stl' || ext === 'ply') {
        const buf = await file.arrayBuffer();
        const geom = ensureCSGReady(ext === 'stl' ? new STLLoader().parse(buf) : new PLYLoader().parse(buf));
        const mesh = new THREE.Mesh(geom, createMaterial('plastic', '#dce2ec'));
        mesh.name = file.name.replace(/\.[^.]+$/, '');
        addMesh(mesh, file.name);
        added++;
      } else {
        toast(`Unsupported format: .${ext}`);
      }
    } catch (err) {
      console.error(err);
      toast(`Could not read ${file.name}`);
    }
  }
  return added;
}

export async function exportGLB(name) {
  const buf = await exportSceneGLB();
  downloadBlob(new Blob([buf], { type: 'model/gltf-binary' }), `${name || 'studio-model'}.glb`);
}

export function exportOBJ(name) {
  const text = new OBJExporter().parse(root);
  downloadBlob(new Blob([text], { type: 'text/plain' }), `${name || 'studio-model'}.obj`);
}

export function exportSTL(name) {
  const data = new STLExporter().parse(root, { binary: true });
  downloadBlob(new Blob([data], { type: 'application/octet-stream' }), `${name || 'studio-model'}.stl`);
}
