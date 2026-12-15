// Bridge between the bench and the Studio editor window.
//
// Handing a model over through localStorage is fragile for big scenes, so the bench answers a
// "studio:ready" message from the Studio window directly. The storage keys stay as a fallback.
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { modelRoot } from '../engine/scene-graph.js';
import { toBase64, fromBase64 } from '../engine/import-store.js';
import { showToast } from './toast.js';
import { importFiles } from './io.js';

const HANDOFF_KEY = 'bench.studio.handoff';
const RESULT_KEY = 'bench.studio.result';
const MAX_BASE64 = 6_000_000;

let prepared = null;
let preparing = null;
const bootAt = Date.now();

function exportScene() {
  return new Promise((resolve, reject) => {
    new GLTFExporter().parse(modelRoot, (res) => resolve(res), reject, { binary: true, includeCustomExtensions: false });
  });
}

async function buildPayload() {
  if (!modelRoot.children.length) return null;
  const glb = await exportScene();
  const glb64 = toBase64(new Uint8Array(glb));
  if (glb64.length > MAX_BASE64) {
    throw new Error('This model is too big to hand over. Export a GLB and import it in Studio instead.');
  }
  return { glb: glb64, name: 'Bench model', at: Date.now() };
}

function prepare() {
  if (prepared) return Promise.resolve(prepared);
  if (!preparing) {
    preparing = buildPayload()
      .then((payload) => { prepared = payload; return payload; })
      .finally(() => { preparing = null; });
  }
  return preparing;
}

/** Open the Studio editor, carrying the current bench model across. */
export async function openStudio() {
  // The marker tells Studio this launch may consume a bench hand-off. Opening Studio on its own
  // must restore the saved workspace instead of picking up a stale payload from an earlier launch.
  const url = new URL('studio.html?handoff=1', window.location.href).href;
  let win = null;
  try {
    win = window.open(url, '_blank');
  } catch {
    win = null;
  }
  if (win) {
    try { win.focus(); } catch { /* the browser may hand focus straight to the new window */ }
    showToast('Opening Studio…');
    try {
      const payload = await prepare();
      if (payload) {
        try { localStorage.setItem(HANDOFF_KEY, JSON.stringify(payload)); } catch { /* too large, the message carries it */ }
      }
    } catch (err) {
      console.warn('Could not prepare the Studio hand-off', err);
      showToast(err.message || 'Could not prepare the model for Studio');
    }
    return;
  }
  // Pop-ups are blocked in some installed-app and private windows. Open Studio here instead.
  showToast('Opening Studio in this tab…');
  try {
    const payload = await prepare();
    if (payload) {
      try { localStorage.setItem(HANDOFF_KEY, JSON.stringify(payload)); } catch { /* the editor still opens */ }
    }
  } catch (err) {
    console.warn('Could not prepare the Studio hand-off', err);
  }
  window.location.href = url;
}

async function ingest(base64, name) {
  if (!base64) return;
  try {
    const bytes = fromBase64(base64);
    const file = new File([bytes], `${String(name || 'Studio model').replace(/[\\/:*?"<>|]+/g, '-')}.glb`, { type: 'model/gltf-binary' });
    const count = await importFiles([file]);
    showToast(count ? `Studio sent ${name || 'your model'} to the bench` : 'Studio sent a model, but it was empty');
    try { localStorage.removeItem(RESULT_KEY); } catch { /* ignore */ }
  } catch (err) {
    console.warn('Could not import the Studio model', err);
    showToast('Could not bring the Studio model back');
  }
}

/** Pick up a model left in storage, in case the message never arrived. */
function flushStoredResult() {
  try {
    const raw = localStorage.getItem(RESULT_KEY);
    if (!raw) return;
    localStorage.removeItem(RESULT_KEY);
    const payload = JSON.parse(raw);
    // Only a result written after this page opened is meant for it; older ones are leftovers.
    if (payload && payload.glb && Number(payload.at) >= bootAt) ingest(payload.glb, payload.name);
  } catch { /* corrupt payload: drop it */ }
}

/** Listen for the Studio window asking for the model, and for models coming back. */
export function initStudioBridge() {
  window.addEventListener('message', async (event) => {
    if (event.origin !== window.location.origin) return;
    const data = event.data || {};
    if (data.type === 'studio:ready') {
      let payload = null;
      try {
        payload = await prepare();
      } catch (err) {
        console.warn('Could not prepare the Studio hand-off', err);
      }
      try {
        if (payload) event.source?.postMessage({ type: 'studio:model', ...payload }, window.location.origin);
        else event.source?.postMessage({ type: 'studio:none' }, window.location.origin);
      } catch (err) {
        console.warn('Could not answer the Studio window', err);
      }
    } else if (data.type === 'studio:model' && data.glb) {
      ingest(data.glb, data.name);
    }
  });
  window.addEventListener('focus', flushStoredResult);
  flushStoredResult();
}
