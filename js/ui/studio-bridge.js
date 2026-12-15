// Bridge between the bench and the Studio editor window.
//
// Handing a model over through localStorage is fragile for big scenes, so the bench answers a
// "studio:ready" message from the Studio window directly. The storage keys stay as a fallback.
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { modelRoot } from '../engine/scene-graph.js';
import { toBase64, fromBase64 } from '../engine/import-store.js';
import { showToast } from './toast.js';
import { importFiles } from './io.js';
import { saveWorkspace, loadWorkspace, clearWorkspace } from '../engine/workspace-store.js';

const HANDOFF_KEY = 'bench.studio.handoff';
const HANDOFF_META_KEY = 'bench.studio.handoff.meta';
const HANDOFF_STORE_KEY = 'studio.handoff';
const RESULT_KEY = 'bench.studio.result';
const RESULT_META_KEY = 'bench.studio.result.meta';
const RESULT_STORE_KEY = 'studio.result';
// A model sent from Studio is an explicit action, so it stays valid long enough for the user to
// return to the bench, even when Studio had to open in the same tab.
const RESULT_MAX_AGE = 10 * 60 * 1000;

let prepared = null;
let preparing = null;

function exportScene() {
  return new Promise((resolve, reject) => {
    new GLTFExporter().parse(modelRoot, (res) => resolve(res), reject, { binary: true, includeCustomExtensions: false });
  });
}

async function buildPayload() {
  if (!modelRoot.children.length) return null;
  const glb = await exportScene();
  return { glb: toBase64(new Uint8Array(glb)), name: 'Bench model', at: Date.now() };
}

/** Park a hand-off where Studio can read it even when it is too big for localStorage. */
async function storeHandoff(payload) {
  if (!payload) return;
  const stored = await saveWorkspace(HANDOFF_STORE_KEY, payload);
  if (stored) {
    try {
      localStorage.setItem(HANDOFF_META_KEY, JSON.stringify({ at: payload.at, stored: true }));
    } catch { /* the message still carries the model */ }
  } else {
    try { localStorage.setItem(HANDOFF_KEY, JSON.stringify(payload)); } catch { /* the message still carries it */ }
  }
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
      await storeHandoff(await prepare());
    } catch (err) {
      console.warn('Could not prepare the Studio hand-off', err);
      showToast(err.message || 'Could not prepare the model for Studio');
    }
    return;
  }
  // Pop-ups are blocked in some installed-app and private windows. Open Studio here instead.
  showToast('Opening Studio in this tab…');
  try {
    await storeHandoff(await prepare());
  } catch (err) {
    console.warn('Could not prepare the Studio hand-off', err);
  }
  window.location.href = url;
}

async function ingest(base64, name) {
  if (!base64) return;
  // Claim the payload before importing so a focus-triggered flush cannot import the same model twice.
  try {
    localStorage.removeItem(RESULT_KEY);
    localStorage.removeItem(RESULT_META_KEY);
  } catch { /* ignore */ }
  await clearWorkspace(RESULT_STORE_KEY);
  try {
    const bytes = fromBase64(base64);
    const file = new File([bytes], `${String(name || 'Studio model').replace(/[\\/:*?"<>|]+/g, '-')}.glb`, { type: 'model/gltf-binary' });
    const count = await importFiles([file]);
    showToast(count ? `Studio sent ${name || 'your model'} to the bench` : 'Studio sent a model, but it was empty');
  } catch (err) {
    console.warn('Could not import the Studio model', err);
    showToast('Could not bring the Studio model back');
  }
}

let flushingResult = false;

/** Pick up a model left in storage, in case the message never arrived. */
async function flushStoredResult() {
  if (flushingResult) return;
  flushingResult = true;
  try {
    let payload = null;
    let meta = null;
    try {
      const rawMeta = localStorage.getItem(RESULT_META_KEY);
      if (rawMeta) {
        localStorage.removeItem(RESULT_META_KEY);
        meta = JSON.parse(rawMeta);
      }
    } catch { /* corrupt pointer: fall through to the inline record */ }
    if (meta && meta.stored) {
      const record = await loadWorkspace(RESULT_STORE_KEY);
      payload = record?.value || null;
      await clearWorkspace(RESULT_STORE_KEY);
    } else {
      const raw = localStorage.getItem(RESULT_KEY);
      if (raw) {
        localStorage.removeItem(RESULT_KEY);
        payload = JSON.parse(raw);
      }
    }
    // Accept a recent, explicitly sent model even if it arrived just before the bench opened;
    // anything older is a leftover and should not surprise the user.
    const at = Number(payload?.at);
    if (payload && payload.glb && Number.isFinite(at) && Math.abs(Date.now() - at) <= RESULT_MAX_AGE) {
      ingest(payload.glb, payload.name);
    }
  } catch { /* corrupt payload: drop it */ }
  finally { flushingResult = false; }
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
