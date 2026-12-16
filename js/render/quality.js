// Graphics settings: presets + fine controls, persisted in localStorage.
import * as THREE from 'three';
import {
  renderer, composer, rt, bloomPass, keyLight, tuning, ENV_ORDER, ENV_PRESETS, view, applyEnv, handleResize, gradePass, webglPass, requestRender,
} from './stage.js';

const STORE = 'bench.graphics.v1';
const COARSE = window.matchMedia?.('(pointer: coarse)').matches;

export const TONE_MAPS = {
  aces: ['ACES Filmic', THREE.ACESFilmicToneMapping],
  agx: ['AgX', THREE.AgXToneMapping],
  neutral: ['Neutral', THREE.NeutralToneMapping],
  linear: ['Linear', THREE.LinearToneMapping],
};

/** Every preset lists every value, so switching presets always lands in a known state. */
export const PRESETS = {
  performance: { label: 'Performance', note: 'Smooth on older devices', resolution: 1, msaa: 0, shadows: 1024, bloom: true, bloomStrength: 0.12, bloomRadius: 0.3, bloomThreshold: 1.7, transmission: 0.5, toneMap: 'aces', exposure: 1, environment: 1, gridOpacity: 1, grade: 0 },
  balanced: { label: 'Balanced', note: 'Default for tablets and laptops', resolution: 1.5, msaa: 2, shadows: 2048, bloom: true, bloomStrength: 0.14, bloomRadius: 0.35, bloomThreshold: 1.6, transmission: 0.75, toneMap: 'aces', exposure: 1, environment: 1, gridOpacity: 1, grade: 0 },
  quality: { label: 'Quality', note: 'Sharp edges, crisp shadows', resolution: 2, msaa: 4, shadows: 4096, bloom: true, bloomStrength: 0.14, bloomRadius: 0.35, bloomThreshold: 1.6, transmission: 1, toneMap: 'aces', exposure: 1, environment: 1, gridOpacity: 1, grade: 0 },
  studio: { label: 'Studio', note: 'Maximum fidelity for stills', resolution: 2, msaa: 4, shadows: 4096, bloom: true, bloomStrength: 0.1, bloomRadius: 0.3, bloomThreshold: 1.8, transmission: 1, toneMap: 'neutral', exposure: 1.05, environment: 1.05, gridOpacity: 0.8, grade: 0 },
  ultra: { label: 'Ultra', note: 'Cinematic realism: physically graded film response, lens vignette, ultra-crisp shadows', resolution: 2, msaa: 4, shadows: 4096, bloom: true, bloomStrength: 0.075, bloomRadius: 0.26, bloomThreshold: 2.05, transmission: 1, toneMap: 'agx', exposure: 1.04, environment: 1.18, gridOpacity: 0.55, grade: 0.8 },
};
export const DEFAULT_PRESET = COARSE ? 'balanced' : 'quality';

// Advanced WebGL effects are independent of the quality presets: switching presets keeps the
// lab on, while Reset to default turns it off. One extra fullscreen pass, no new targets.
const WEBGL_DEFAULTS = { webgl: false, webglEdge: 0.6, webglSplit: 0.3, webglScan: 0.15, webglPoster: 0.2 };

export const settings = { preset: DEFAULT_PRESET, ...PRESETS[DEFAULT_PRESET], ...WEBGL_DEFAULTS };
const listeners = new Set();
export const onSettings = (fn) => listeners.add(fn);

const clamp = (v, a, b, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };

function applyAll() {
  const s = settings;
  // Cap total pixels so large HDR + MSAA targets can't exhaust GPU memory (context loss shows up as black frames).
  const budget = COARSE ? 5.5e6 : 16e6;
  const area = Math.max(1, window.innerWidth * window.innerHeight);
  const dpr = Math.max(0.5, Math.min(clamp(s.resolution, 0.5, 3, 1.5), Math.sqrt(budget / area)));
  renderer.setPixelRatio(dpr);
  composer.setPixelRatio(dpr);
  // 4x MSAA is the sweet spot: 8x costs a lot more memory for almost no visible gain and some drivers
  // silently fail to allocate the target, which shows up as a black viewport. Hard-cap it at 4.
  const maxS = Math.min(4, renderer.capabilities.maxSamples ?? 4);
  const samples = Math.min(maxS, Math.round(clamp(s.msaa, 0, 4, 4)));
  for (const t of [composer.renderTarget1, composer.renderTarget2, rt]) {
    if (t && t.samples !== samples) { t.samples = samples; t.dispose(); }
  }
  const size = Math.round(clamp(s.shadows, 0, 8192, 2048));
  keyLight.castShadow = size > 0;
  if (size > 0 && keyLight.shadow.mapSize.x !== size) {
    keyLight.shadow.mapSize.set(size, size);
    keyLight.shadow.map?.dispose();
    keyLight.shadow.map = null;
  }
  bloomPass.strength = clamp(s.bloomStrength, 0, 1.5, 0.14);
  bloomPass.radius = clamp(s.bloomRadius, 0, 1, 0.35);
  bloomPass.threshold = clamp(s.bloomThreshold, 0.5, 4, 1.6);
  renderer.transmissionResolutionScale = clamp(s.transmission, 0.25, 1, 1);
  renderer.toneMapping = (TONE_MAPS[s.toneMap] || TONE_MAPS.aces)[1];
  tuning.exposure = clamp(s.exposure, 0.5, 1.6, 1);
  tuning.env = clamp(s.environment, 0, 1.6, 1);
  tuning.gridOpacity = clamp(s.gridOpacity, 0, 3, 1);
  const grade = clamp(s.grade, 0, 1, 0);
  gradePass.uniforms.uAmount.value = grade;
  gradePass.enabled = grade > 0.001;
  const edge = clamp(s.webglEdge, 0, 1, 0.6);
  const split = clamp(s.webglSplit, 0, 1, 0.3);
  const scan = clamp(s.webglScan, 0, 1, 0.15);
  const poster = clamp(s.webglPoster, 0, 1, 0.2);
  webglPass.uniforms.uEdge.value = edge;
  webglPass.uniforms.uSplit.value = split;
  webglPass.uniforms.uScan.value = scan;
  webglPass.uniforms.uPoster.value = poster;
  webglPass.enabled = !!s.webgl && (edge + split + scan + poster > 0.005);
  applyEnv(view.env);
  handleResize();
  requestRender();
  for (const fn of listeners) fn(settings);
}

/** Apply a preset name and/or individual values. Unknown names are ignored (returns false). */
export function setGraphics(opts = {}) {
  if (typeof opts === 'string') opts = { preset: opts };
  let ok = true;
  if (opts.preset !== undefined) {
    const p = PRESETS[String(opts.preset).toLowerCase()];
    if (p) Object.assign(settings, p, { preset: String(opts.preset).toLowerCase() }); else ok = false;
  }
  let custom = false;
  const defaults = { ...PRESETS.balanced, ...WEBGL_DEFAULTS };
  for (const k of Object.keys(defaults)) {
    if (k === 'label' || k === 'note') continue;
    if (opts[k] !== undefined) {
      settings[k] = k === 'toneMap' ? String(opts[k]).toLowerCase() : (typeof defaults[k] === 'boolean' ? Boolean(opts[k]) : Number(opts[k]));
      if (!(k in WEBGL_DEFAULTS)) custom = true;
    }
  }
  if (custom && opts.preset === undefined) settings.preset = 'custom';
  if (opts.bloom !== undefined) { view.bloom = settings.bloom; document.getElementById('btnBloom')?.classList.toggle('active', view.bloom); }
  applyAll();
  try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch { /* private mode */ }
  return ok;
}

export function loadGraphics() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (saved && typeof saved === 'object') Object.assign(settings, saved);
  } catch { /* ignore corrupt data */ }
  view.bloom = settings.bloom !== false;
  applyAll();
}

/* ---------- Modal UI ---------- */
const SLIDERS = [
  ['resolution', 'Resolution', 0.5, 2.5, 0.25, v => `${v}x`],
  ['shadows', 'Shadow map', 0, 4096, 1024, v => (v ? `${v}` : 'off')],
  ['msaa', 'Antialiasing', 0, 4, 2, v => (v ? `${v}x` : 'off')],
  ['transmission', 'Glass quality', 0.25, 1, 0.25, v => `${Math.round(v * 100)}%`],
  ['bloomStrength', 'Bloom', 0, 0.6, 0.02, v => v.toFixed(2)],
  ['bloomRadius', 'Bloom radius', 0, 1, 0.05, v => v.toFixed(2)],
  ['bloomThreshold', 'Bloom threshold', 0.8, 3, 0.1, v => v.toFixed(1)],
  ['exposure', 'Exposure', 0.6, 1.5, 0.05, v => v.toFixed(2)],
  ['environment', 'Reflections', 0, 1.5, 0.05, v => v.toFixed(2)],
  ['gridOpacity', 'Grid strength', 0, 2.5, 0.1, v => v.toFixed(1)],
  ['grade', 'Cinematic grade', 0, 1, 0.05, v => v.toFixed(2)],
];
const WEBGL_SLIDERS = [
  ['webglEdge', 'Edge glow', 0, 1, 0.05, v => v.toFixed(2)],
  ['webglSplit', 'Colour split', 0, 1, 0.05, v => v.toFixed(2)],
  ['webglScan', 'Scanlines', 0, 1, 0.05, v => v.toFixed(2)],
  ['webglPoster', 'Posterise', 0, 1, 0.05, v => v.toFixed(2)],
];

export function buildGraphicsUI(root) {
  const sceneChips = ENV_ORDER.map(k => `<button class="mat-btn" data-scene="${k}">${ENV_PRESETS[k].label}</button>`).join('');
  const presetCards = Object.entries(PRESETS).map(([k, p]) => `<button class="io-card" data-preset="${k}"><strong>${p.label}</strong><span>${p.note}</span></button>`).join('');
  const sliders = SLIDERS.map(([k, label, min, max, step]) => `<div class="range-row"><label for="gfx_${k}">${label}</label><input type="range" id="gfx_${k}" data-key="${k}" min="${min}" max="${max}" step="${step}"><span class="range-val" id="gfxv_${k}"></span></div>`).join('');
  const webglSliders = WEBGL_SLIDERS.map(([k, label, min, max, step]) => `<div class="range-row"><label for="gfx_${k}">${label}</label><input type="range" id="gfx_${k}" data-key="${k}" min="${min}" max="${max}" step="${step}"><span class="range-val" id="gfxv_${k}"></span></div>`).join('');
  const tones = Object.entries(TONE_MAPS).map(([k, [l]]) => `<button class="mat-btn" data-tone="${k}">${l}</button>`).join('');
  root.innerHTML = `
    <p class="modal-note">Pick a preset, then fine-tune against the live scene beside this panel. Changes apply immediately and are saved on this device. Higher values look better but use more battery.</p>
    <div class="io-grid" id="gfxPresets">${presetCards}</div>
    <h4 class="gfx-h">Scene</h4><div class="mat-grid gfx-scenes" id="gfxScenes">${sceneChips}</div>
    <h4 class="gfx-h">Rendering</h4>${sliders}
    <div class="gfx-adv-head">
      <div class="gfx-adv-copy">
        <h4 class="gfx-h">Advanced WebGL</h4>
        <p>Neon edges, lens split, scanlines and posterise in one extra pass, with no extra render targets. Turn it off if older hardware runs warm.</p>
      </div>
      <label class="gfx-switch"><input type="checkbox" id="gfxWebGLOn" aria-label="Enable Advanced WebGL effects"><span aria-hidden="true"></span></label>
    </div>
    <div class="gfx-adv-panel" id="gfxWebGLControls" hidden>${webglSliders}</div>
    <h4 class="gfx-h">Tone mapping</h4><div class="mat-grid gfx-tones" id="gfxTones">${tones}</div>
    <div class="range-row"><label for="gfxBloomOn">Neon bloom</label><input type="checkbox" id="gfxBloomOn"></div>
    <button class="btn gfx-reset" data-gfx-reset="1">Reset to default</button>`;
  const sync = () => {
    root.querySelectorAll('[data-preset]').forEach(b => b.classList.toggle('active', b.dataset.preset === settings.preset));
    root.querySelectorAll('[data-tone]').forEach(b => b.classList.toggle('active', b.dataset.tone === settings.toneMap));
    root.querySelectorAll('[data-scene]').forEach(b => b.classList.toggle('active', b.dataset.scene === view.env));
    for (const [k, , , , , fmt] of SLIDERS) {
      const el = root.querySelector(`#gfx_${k}`);
      el.value = settings[k];
      root.querySelector(`#gfxv_${k}`).textContent = fmt(Number(settings[k]));
    }
    root.querySelector('#gfxWebGLOn').checked = !!settings.webgl;
    root.querySelector('#gfxWebGLControls').hidden = !settings.webgl;
    for (const [k, , , , , fmt] of WEBGL_SLIDERS) {
      const el = root.querySelector(`#gfx_${k}`);
      el.value = settings[k];
      root.querySelector(`#gfxv_${k}`).textContent = fmt(Number(settings[k]));
    }
    root.querySelector('#gfxBloomOn').checked = view.bloom;
  };
  root.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.preset) setGraphics({ preset: t.dataset.preset });
    else if (t.dataset.gfxReset) setGraphics({ preset: DEFAULT_PRESET, ...WEBGL_DEFAULTS });
    else if (t.dataset.tone) setGraphics({ toneMap: t.dataset.tone });
    else if (t.dataset.scene) { applyEnv(t.dataset.scene); sync(); }
  });
  root.addEventListener('input', (e) => {
    const el = e.target;
    if (el.id === 'gfxWebGLOn') setGraphics({ webgl: el.checked });
    else if (el.dataset?.key) setGraphics({ [el.dataset.key]: el.value });
    else if (el.id === 'gfxBloomOn') { view.bloom = el.checked; settings.bloom = el.checked; document.getElementById('btnBloom')?.classList.toggle('active', view.bloom); try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch { /* ignore */ } }
  });
  onSettings(sync);
  sync();
  return sync;
}
