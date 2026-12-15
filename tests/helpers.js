import { createScriptAPI, resetPrefabs } from '../js/engine/script-api.js';
import { modelRoot } from '../js/engine/scene-graph.js';

export const logs = [];

/** Headless stand-in for the viewport host. */
export const stubHost = {
  clear: () => clearAll(),
  env: () => {},
  graphics: () => true,
  camera: () => {},
  frameAll: () => {},
  light: () => ({}),
  view: () => {},
  log: (m) => logs.push(m),
};

export function clearAll() {
  while (modelRoot.children.length) modelRoot.remove(modelRoot.children[0]);
  resetPrefabs();
}

export function freshApi() {
  clearAll();
  return createScriptAPI(stubHost);
}

export const approx = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;
export const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
