// Graphics settings: presets, fine controls and the composable WebGL Lab, saved per device.
import * as THREE from 'three';
import {
  renderer, composer, rt, bloomPass, keyLight, tuning, ENV_ORDER, ENV_PRESETS, view, applyEnv, handleResize, gradePass, webglPass, requestRender,
  setWebGLShader, validateWebGLShader,
} from './stage.js';
import {
  MAX_EFFECTS, MAX_LOOKS, MAX_CODE, FX_TYPES, DEFAULT_CUSTOM_CODE, LOOKS,
  createEffect, defaultStack, normalizeStack, normalizeLooks, cloneStack, stackSignature,
  buildWebGLLook, lookStack,
} from './webgl-lab.js';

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

// WebGL Lab state stays independent of the quality presets: switching presets keeps the look,
// while Reset to default turns effects off and restores the starting stack. One pass, no targets.
export const settings = {
  preset: DEFAULT_PRESET,
  ...PRESETS[DEFAULT_PRESET],
  webgl: false,
  webglStack: defaultStack(),
  webglLooks: [],
};
const listeners = new Set();
export const onSettings = (fn) => listeners.add(fn);

const clamp = (v, a, b, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
const clone = (v) => JSON.parse(JSON.stringify(v));
const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch { /* private mode */ } };

function syncWebGLPass(s) {
  webglPass.enabled = false;
  if (!s.webgl) return;
  const look = buildWebGLLook(normalizeStack(s.webglStack));
  if (!look.active) return;
  if (look.fragmentShader !== webglShaderSource) {
    const check = validateWebGLShader(look.fragmentShader);
    if (!check.ok) {
      console.warn('Advanced WebGL shader rejected', check.log);
      return;
    }
    const uniforms = {
      tDiffuse: { value: null },
      uTexel: { value: new THREE.Vector2(1 / Math.max(1, renderer.domElement.width), 1 / Math.max(1, renderer.domElement.height)) },
    };
    for (const slot of look.slots) {
      uniforms[`uA${slot.index}`] = { value: slot.a };
      uniforms[`uB${slot.index}`] = { value: slot.b };
    }
    setWebGLShader(look.fragmentShader, uniforms);
    webglShaderSource = look.fragmentShader;
  } else {
    for (const slot of look.slots) {
      if (webglPass.uniforms[`uA${slot.index}`]) webglPass.uniforms[`uA${slot.index}`].value = slot.a;
      if (webglPass.uniforms[`uB${slot.index}`]) webglPass.uniforms[`uB${slot.index}`].value = slot.b;
    }
  }
  webglPass.enabled = true;
}
let webglShaderSource = '';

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
  syncWebGLPass(s);
  applyEnv(view.env);
  handleResize();
  requestRender();
  const bloomBtn = document.getElementById('btnBloom');
  if (bloomBtn) {
    bloomBtn.classList.toggle('active', view.bloom);
    bloomBtn.setAttribute('aria-pressed', String(view.bloom));
  }
  for (const fn of listeners) fn(settings);
}

/** Apply a preset name and/or individual values. Unknown preset names are ignored (returns false). */
export function setGraphics(opts = {}) {
  if (typeof opts === 'string') opts = { preset: opts };
  // The history listener captures the pre-change state synchronously. Slider drags coalesce.
  document.dispatchEvent(new CustomEvent('bench-graphics-before', { detail: { coalesce: opts.coalesce === true } }));
  let ok = true;
  if (opts.preset !== undefined) {
    const p = PRESETS[String(opts.preset).toLowerCase()];
    if (p) Object.assign(settings, p, { preset: String(opts.preset).toLowerCase() }); else ok = false;
  }
  let custom = false;
  const defaults = { ...PRESETS.balanced, webgl: false };
  for (const k of Object.keys(defaults)) {
    if (k === 'label' || k === 'note') continue;
    if (opts[k] !== undefined) {
      settings[k] = k === 'toneMap' ? String(opts[k]).toLowerCase() : (typeof defaults[k] === 'boolean' ? Boolean(opts[k]) : Number(opts[k]));
      if (k !== 'webgl') custom = true;
    }
  }
  if (opts.webglStack !== undefined) settings.webglStack = normalizeStack(opts.webglStack);
  if (opts.webglLooks !== undefined) settings.webglLooks = normalizeLooks(opts.webglLooks);
  if (custom && opts.preset === undefined) settings.preset = 'custom';
  if (opts.bloom !== undefined) view.bloom = settings.bloom;
  applyAll();
  persist();
  return ok;
}

/** Snapshot for app-wide undo: graphics settings travel with every history step. */
export function getGraphicsState() {
  return { settings: clone(settings), env: view.env };
}

/** Restore a graphics snapshot without recording another history step. */
export function applyGraphicsState(state) {
  if (!state || typeof state !== 'object') return;
  const src = state.settings && typeof state.settings === 'object' ? state.settings : state;
  const next = clone(src);
  next.webglStack = normalizeStack(next.webglStack);
  next.webglLooks = normalizeLooks(next.webglLooks);
  next.webgl = !!next.webgl;
  Object.assign(settings, next);
  view.bloom = settings.bloom !== false;
  applyAll();
  if (state.env) {
    applyEnv(state.env);
    try { localStorage.setItem('bench.env', view.env); } catch { /* private mode */ }
  }
  persist();
}

/** Compile-check the whole stack, used before committing a custom effect. */
export function validateWebGLStack(stack) {
  const look = buildWebGLLook(normalizeStack(stack));
  if (!look.active) return { ok: true, log: '' };
  return validateWebGLShader(look.fragmentShader);
}

const LEGACY_KEYS = ['webglEdge', 'webglSplit', 'webglScan', 'webglPoster'];
function migrateLegacyWebGL(saved) {
  if (Array.isArray(saved.webglStack)) return normalizeStack(saved.webglStack);
  if (LEGACY_KEYS.some(k => saved[k] !== undefined)) {
    return normalizeStack([
      { type: 'edge', a: saved.webglEdge ?? 0.6, b: 0.5 },
      { type: 'split', a: saved.webglSplit ?? 0.3, b: 0.3 },
      { type: 'scan', a: saved.webglScan ?? 0.15, b: 0.25 },
      { type: 'poster', a: saved.webglPoster ?? 0.2, b: 0.2 },
    ]);
  }
  return defaultStack();
}

export function loadGraphics() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (saved && typeof saved === 'object') {
      Object.assign(settings, saved);
      settings.webglStack = migrateLegacyWebGL(saved);
      settings.webglLooks = normalizeLooks(saved.webglLooks);
      settings.webgl = !!saved.webgl;
      for (const k of LEGACY_KEYS) delete settings[k];
    }
  } catch { /* ignore corrupt data */ }
  view.bloom = settings.bloom !== false;
  applyAll();
  persist();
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

const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v) => Number(v).toFixed(2);

export function buildGraphicsUI(root) {
  const sceneChips = ENV_ORDER.map(k => `<button class="mat-btn" data-scene="${k}">${ENV_PRESETS[k].label}</button>`).join('');
  const presetCards = Object.entries(PRESETS).map(([k, p]) => `<button class="io-card" data-preset="${k}"><strong>${p.label}</strong><span>${p.note}</span></button>`).join('');
  const sliders = SLIDERS.map(([k, label, min, max, step]) => `<div class="range-row"><label for="gfx_${k}">${label}</label><input type="range" id="gfx_${k}" data-key="${k}" min="${min}" max="${max}" step="${step}"><span class="range-val" id="gfxv_${k}"></span></div>`).join('');
  const tones = Object.entries(TONE_MAPS).map(([k, [l]]) => `<button class="mat-btn" data-tone="${k}">${l}</button>`).join('');
  const lookChips = Object.entries(LOOKS).map(([k, l]) => `<button class="mat-btn" data-look="${k}">${l.label}</button>`).join('');
  const addChips = Object.entries(FX_TYPES).map(([k, f]) => `<button class="mat-btn gfx-add-btn" data-fx-add="${k}">${f.label}</button>`).join('');
  root.innerHTML = `
    <p class="modal-note">Pick a preset, then fine-tune against the live scene beside this panel. Changes apply immediately and are saved on this device. Higher values look better but use more battery.</p>
    <div class="io-grid" id="gfxPresets">${presetCards}</div>
    <h4 class="gfx-h">Scene</h4><div class="mat-grid gfx-scenes" id="gfxScenes">${sceneChips}</div>
    <h4 class="gfx-h">Rendering</h4>${sliders}
    <div class="gfx-adv-head">
      <div class="gfx-adv-copy">
        <h4 class="gfx-h">Advanced WebGL</h4>
        <p>Build a look from a stack of effects. Start with a look, then add, bypass, reorder or write your own GLSL. Everything compiles into one extra pass with no extra render targets.</p>
      </div>
      <label class="gfx-switch"><input type="checkbox" id="gfxWebGLOn" aria-label="Enable Advanced WebGL effects"><span aria-hidden="true"></span></label>
    </div>
    <div class="gfx-adv-panel" id="gfxWebGLControls" hidden>
      <h5 class="gfx-lab-h">Looks</h5>
      <div class="mat-grid gfx-looks" id="gfxLooks">${lookChips}</div>
      <h5 class="gfx-lab-h">Effect stack <span class="gfx-lab-count" id="gfxFxCount"></span></h5>
      <div class="gfx-fx-list" id="gfxFxList"></div>
      <h5 class="gfx-lab-h">Add effect</h5>
      <div class="gfx-add-grid" id="gfxFxAdd">${addChips}</div>
      <h5 class="gfx-lab-h">Saved looks</h5>
      <div class="gfx-saved" id="gfxSavedLooks"></div>
      <div class="gfx-save-row">
        <input class="text-input" id="gfxLookName" maxlength="24" placeholder="Name this look" aria-label="Name this WebGL look">
        <button class="btn" data-look-save="1">Save look</button>
      </div>
      <p class="gfx-lab-status" id="gfxLabStatus" role="status"></p>
      <p class="gfx-lab-note">Custom code can use uv, c, col, uTexel, luma(), a and b. Changes are undoable with the rest of the app.</p>
    </div>
    <h4 class="gfx-h">Tone mapping</h4><div class="mat-grid gfx-tones" id="gfxTones">${tones}</div>
    <div class="range-row"><label for="gfxBloomOn">Neon bloom</label><input type="checkbox" id="gfxBloomOn"></div>
    <button class="btn gfx-reset" data-gfx-reset="1">Reset to default</button>`;

  let labShape = '';
  const labStatus = (text, error = false) => {
    const el = root.querySelector('#gfxLabStatus');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('is-error', error);
  };
  const updateLab = () => {
    const stack = normalizeStack(settings.webglStack);
    const looks = normalizeLooks(settings.webglLooks);
    const shape = stackSignature(settings.webglStack, settings.webglLooks);
    if (shape !== labShape) {
      labShape = shape;
      root.querySelector('#gfxFxList').innerHTML = stack.length ? stack.map((f, i) => {
        const meta = FX_TYPES[f.type];
        const custom = meta.custom ? `
          <div class="gfx-fx-code">
            <label class="gfx-code-label" for="gfxCode_${f.id}">GLSL block</label>
            <textarea class="gfx-code" id="gfxCode_${f.id}" data-fx-code="${f.id}" maxlength="${MAX_CODE}" spellcheck="false" aria-label="Custom GLSL for ${esc(meta.label)}">${esc(f.code || DEFAULT_CUSTOM_CODE)}</textarea>
            <button class="btn gfx-compile" data-fx-apply="${f.id}">Compile effect</button>
          </div>` : '';
        return `<div class="gfx-fx${f.on ? '' : ' is-off'}" data-fx-row="${f.id}">
          <div class="gfx-fx-head">
            <label class="gfx-fx-name"><input type="checkbox" data-fx-on="${f.id}" ${f.on ? 'checked' : ''}><span>${esc(meta.label)}</span></label>
            <div class="gfx-fx-tools">
              <button class="gfx-fx-tool" data-fx-move="-1" data-fx-id="${f.id}" aria-label="Move ${esc(meta.label)} up" title="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
              <button class="gfx-fx-tool" data-fx-move="1" data-fx-id="${f.id}" aria-label="Move ${esc(meta.label)} down" title="Move down" ${i === stack.length - 1 ? 'disabled' : ''}>↓</button>
              <button class="gfx-fx-tool gfx-fx-remove" data-fx-remove="${f.id}" aria-label="Remove ${esc(meta.label)}" title="Remove">×</button>
            </div>
          </div>
          <p class="gfx-fx-note">${esc(meta.note)}</p>
          <div class="gfx-fx-range range-row"><label for="gfxFx_${f.id}_a">${esc(meta.aLabel)}</label><input type="range" id="gfxFx_${f.id}_a" data-fx-param="a" data-fx-id="${f.id}" min="0" max="1" step="0.05" value="${f.a}"><span class="range-val" data-fx-val="a">${fmt(f.a)}</span></div>
          <div class="gfx-fx-range range-row"><label for="gfxFx_${f.id}_b">${esc(meta.bLabel)}</label><input type="range" id="gfxFx_${f.id}_b" data-fx-param="b" data-fx-id="${f.id}" min="0" max="1" step="0.05" value="${f.b}"><span class="range-val" data-fx-val="b">${fmt(f.b)}</span></div>
          ${custom}
        </div>`;
      }).join('') : '<p class="gfx-empty">No effects yet. Add one below or load a look.</p>';
      root.querySelector('#gfxSavedLooks').innerHTML = looks.length ? looks.map(l => `<span class="gfx-saved-look"><button class="gfx-saved-load" data-look-load="${esc(l.name)}">${esc(l.name)}</button><button class="gfx-saved-del" data-look-del="${esc(l.name)}" aria-label="Delete look ${esc(l.name)}" title="Delete">×</button></span>`).join('') : '<p class="gfx-empty">Saved looks appear here.</p>';
    }
    root.querySelector('#gfxFxCount').textContent = `${stack.length} / ${MAX_EFFECTS}`;
    for (const f of stack) {
      const row = root.querySelector(`[data-fx-row="${f.id}"]`);
      if (!row) continue;
      row.classList.toggle('is-off', !f.on);
      const on = row.querySelector('[data-fx-on]');
      if (on && on.checked !== f.on) on.checked = f.on;
      for (const key of ['a', 'b']) {
        const input = row.querySelector(`[data-fx-param="${key}"]`);
        const val = row.querySelector(`[data-fx-val="${key}"]`);
        if (input && document.activeElement !== input) input.value = f[key];
        if (val) val.textContent = fmt(f[key]);
      }
      const code = row.querySelector('[data-fx-code]');
      if (code && document.activeElement !== code && code.value !== (f.code || DEFAULT_CUSTOM_CODE)) code.value = f.code || DEFAULT_CUSTOM_CODE;
    }
    root.querySelectorAll('[data-fx-add]').forEach(b => { b.disabled = stack.length >= MAX_EFFECTS; });
  };

  const sync = () => {
    root.querySelectorAll('[data-preset]').forEach(b => b.classList.toggle('active', b.dataset.preset === settings.preset));
    root.querySelectorAll('[data-tone]').forEach(b => b.classList.toggle('active', b.dataset.tone === settings.toneMap));
    root.querySelectorAll('[data-scene]').forEach(b => b.classList.toggle('active', b.dataset.scene === view.env));
    for (const [k, , , , , formatter] of SLIDERS) {
      const el = root.querySelector(`#gfx_${k}`);
      el.value = settings[k];
      root.querySelector(`#gfxv_${k}`).textContent = formatter(Number(settings[k]));
    }
    root.querySelector('#gfxWebGLOn').checked = !!settings.webgl;
    root.querySelector('#gfxWebGLControls').hidden = !settings.webgl;
    updateLab();
    root.querySelector('#gfxBloomOn').checked = view.bloom;
  };

  const stackNow = () => cloneStack(settings.webglStack);
  const applyStack = (next, message) => {
    if (message) labStatus(message);
    setGraphics({ webglStack: next, webgl: true });
  };

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.preset) setGraphics({ preset: b.dataset.preset });
    else if (b.dataset.gfxReset) setGraphics({ preset: DEFAULT_PRESET, webgl: false, webglStack: defaultStack() });
    else if (b.dataset.tone) setGraphics({ toneMap: b.dataset.tone });
    else if (b.dataset.scene) {
      document.dispatchEvent(new CustomEvent('bench-graphics-before'));
      applyEnv(b.dataset.scene);
      try { localStorage.setItem('bench.env', view.env); } catch { /* private mode */ }
      sync();
      persist();
    }
    else if (b.dataset.look) {
      const next = lookStack(b.dataset.look);
      if (next) { setGraphics({ webgl: true, webglStack: next }); labStatus(`${LOOKS[b.dataset.look].label} loaded.`); }
    } else if (b.dataset.fxAdd) {
      const stack = stackNow();
      if (stack.length >= MAX_EFFECTS) { labStatus(`Stack is full at ${MAX_EFFECTS} effects.`, true); return; }
      const fx = createEffect(b.dataset.fxAdd);
      if (!fx) return;
      applyStack([...stack, fx], `${FX_TYPES[fx.type].label} added.`);
    } else if (b.dataset.fxMove) {
      const stack = stackNow();
      const i = stack.findIndex(f => f.id === b.dataset.fxId);
      const to = i + Number(b.dataset.fxMove);
      if (i < 0 || to < 0 || to >= stack.length) return;
      [stack[i], stack[to]] = [stack[to], stack[i]];
      applyStack(stack, 'Effect order changed.');
    } else if (b.dataset.fxRemove) {
      const stack = stackNow().filter(f => f.id !== b.dataset.fxRemove);
      applyStack(stack, 'Effect removed.');
    } else if (b.dataset.fxApply) {
      const row = root.querySelector(`[data-fx-row="${b.dataset.fxApply}"]`);
      const area = row?.querySelector('[data-fx-code]');
      const stack = stackNow();
      const fx = stack.find(f => f.id === b.dataset.fxApply);
      if (!area || !fx) return;
      fx.code = area.value.slice(0, MAX_CODE);
      const check = validateWebGLStack(stack);
      if (!check.ok) { labStatus(`Shader error: ${String(check.log).split('\n')[0].slice(0, 180)}`, true); return; }
      applyStack(stack, 'Custom effect compiled.');
    } else if (b.dataset.lookSave) {
      const input = root.querySelector('#gfxLookName');
      const name = input.value.trim().replace(/\s+/g, ' ').slice(0, 24);
      if (!name) { labStatus('Name the look first.', true); return; }
      const stack = stackNow();
      if (!stack.length) { labStatus('Add at least one effect first.', true); return; }
      const looks = normalizeLooks(settings.webglLooks);
      const i = looks.findIndex(l => l.name.toLowerCase() === name.toLowerCase());
      if (i < 0 && looks.length >= MAX_LOOKS) { labStatus(`Saved looks are full at ${MAX_LOOKS}. Delete one first.`, true); return; }
      if (i >= 0) looks[i] = { name, stack }; else looks.push({ name, stack });
      setGraphics({ webglLooks: looks });
      input.value = '';
      labStatus(i >= 0 ? `Updated ${name}.` : `Saved ${name}.`);
    } else if (b.dataset.lookLoad) {
      const look = normalizeLooks(settings.webglLooks).find(l => l.name === b.dataset.lookLoad);
      if (look) { setGraphics({ webgl: true, webglStack: cloneStack(look.stack) }); labStatus(`${look.name} loaded.`); }
    } else if (b.dataset.lookDel) {
      const looks = normalizeLooks(settings.webglLooks).filter(l => l.name !== b.dataset.lookDel);
      setGraphics({ webglLooks: looks });
      labStatus(`${b.dataset.lookDel} deleted.`);
    }
  });

  root.addEventListener('input', (e) => {
    const el = e.target;
    if (el.id === 'gfxWebGLOn') setGraphics({ webgl: el.checked });
    else if (el.dataset?.fxOn) {
      const stack = stackNow();
      const fx = stack.find(f => f.id === el.dataset.fxOn);
      if (fx) { fx.on = el.checked; setGraphics({ webglStack: stack, webgl: true }); }
    } else if (el.dataset?.fxParam) {
      const stack = stackNow();
      const fx = stack.find(f => f.id === el.dataset.fxId);
      if (fx) { fx[el.dataset.fxParam] = Number(el.value); setGraphics({ webglStack: stack, webgl: true, coalesce: true }); }
    } else if (el.dataset?.key) setGraphics({ [el.dataset.key]: el.value, coalesce: true });
    else if (el.id === 'gfxBloomOn') setGraphics({ bloom: el.checked });
  });

  root.addEventListener('keydown', (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.key !== 'Enter') return;
    const area = e.target.closest?.('[data-fx-code]');
    if (!area) return;
    e.preventDefault();
    root.querySelector(`[data-fx-apply="${area.dataset.fxCode}"]`)?.click();
  });

  onSettings(sync);
  sync();
  return sync;
}
