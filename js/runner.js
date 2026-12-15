import { drainIssues, cleanScript } from './engine/validate.js';
import { compileWithFixes, autoFixScene } from './engine/autofix.js';
import * as THREE from 'three';
import { createScriptAPI } from './engine/script-api.js';
import { clearScene, refreshAll, history } from './scene-ops.js';
import { camera, controls, userLightsRoot, applyEnv, frameObject, view, cancelFly } from './render/stage.js';
import { setGraphics } from './render/quality.js';
import { modelRoot } from './engine/scene-graph.js';
import { autoOptimise, optimiseSummary } from './engine/optimise.js';

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const consoleOut = document.getElementById('consoleOut');
const statusDot = document.getElementById('statusDot');
let running = false;

export function appendConsole(msg, cls = '') {
  const line = document.createElement('div');
  line.className = `log-line ${cls}`;
  line.textContent = msg;
  consoleOut.appendChild(line);
  consoleOut.scrollTop = consoleOut.scrollHeight;
}

/** Bridge between the pure engine API and the live viewport. */
const host = {
  clear: clearScene,
  env: applyEnv,
  graphics: setGraphics,
  frameAll: () => frameObject(modelRoot, 'iso', true),
  view(o = {}) {
    const map = { bloom: ['btnBloom', 'bloom'], grid: ['btnGrid', 'grid'], wireframe: ['btnWire', 'wire'] };
    for (const [k, [id, key]] of Object.entries(map)) {
      if (o[k] !== undefined && Boolean(o[k]) !== view[key]) document.getElementById(id).click();
    }
  },
  log: (msg) => appendConsole(msg, 'info'),
  camera({ pos, target, fov } = {}) {
    cancelFly();
    if (fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    if (pos) camera.position.set(pos[0], pos[1], pos[2]);
    if (target) controls.target.set(target[0], target[1], target[2]);
    controls.update();
  },
  light({ pos = [0, 3, 0], color = '#ffffff', intensity = 2.0, distance = 14 } = {}) {
    const l = new THREE.PointLight(new THREE.Color(color), intensity, distance, 1.5);
    l.position.set(pos[0], pos[1], pos[2]);
    userLightsRoot.add(l);
    return l;
  },
};

export async function runScript(code, { append = false } = {}) {
  code = cleanScript(code);
  if (running) { appendConsole('A script is already running.', 'err'); return; }
  running = true;
  statusDot.className = 'stat-dot busy';
  if (!append) {
    consoleOut.innerHTML = '';
    clearScene();
  } else {
    history.push();
  }
  const t0 = performance.now();
  try {
    drainIssues();
    const api = createScriptAPI(host);
    await new Promise(r => requestAnimationFrame(() => r()));
    const compiled = compileWithFixes(AsyncFunction, Object.keys(api), code);
    for (const n of compiled.notes) appendConsole(`Auto-fix: ${n}`, 'warn');
    code = compiled.code;
    await compiled.fn(...Object.values(api));
    if (!/autofix:\s*off/i.test(code)) {
      const fixes = autoFixScene();
      for (const n of fixes) appendConsole(`Auto-fix: ${n}`, 'warn');
      if (fixes.scaled) host.frameAll();
    }
    // Automatic optimisation: weld duplicate vertices so the model renders identically with less GPU work.
    const opt = autoOptimise(modelRoot);
    if (opt) { const line = optimiseSummary(opt); if (line) appendConsole(line, 'info'); }
    // A rebuild cleared the scene; the app puts saved imports back after this event.
    if (!append) document.dispatchEvent(new CustomEvent('script-built'));
    statusDot.className = 'stat-dot';
    appendConsole(`Executed cleanly in ${(performance.now() - t0).toFixed(1)} ms.`, 'ok');
    // Self-check: surface the mistakes that make generated models look broken.
    try {
      if (!/\b(frameAll|camera)\s*\(/.test(code)) appendConsole('Option: the script never calls frameAll() or camera(); if the AI output was cut off, ask it to continue or to shorten the model.', 'warn');
      for (const w of drainIssues()) appendConsole(`Option: ${w}`, 'warn');
      for (const w of api.check({ log: false })) appendConsole(`Check: ${w}`, 'warn');
    } catch (e) { console.warn('check() failed', e); }
  } catch (err) {
    statusDot.className = 'stat-dot err';
    appendConsole(`Error: ${err.message}`, 'err');
    console.error(err);
  } finally {
    running = false;
    refreshAll();
  }
}

let sharedApi = null;
/** Lazily created API instance used by toolbar actions (same tools scripts get). */
export function getApi() {
  if (!sharedApi) sharedApi = createScriptAPI(host);
  return sharedApi;
}
