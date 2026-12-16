// Deep Inspect: a wider companion to the Inspector.
//
// The Inspector stays the quick, calm panel for transform, material type, colour and roughness.
// Deep Inspect is the workshop window: metalness, clearcoat, iridescence, sheen, transmission,
// refraction, reflection strength, self-glow, opacity, shading and shadow switches, a set of
// one-tap finish presets, and copy/paste of a finish between parts. Every change goes through the
// same history as hand edits, so undo covers it.
import * as THREE from 'three';
import { getHandle, NodeHandle, modelRoot } from '../engine/scene-graph.js';
import { NEON_GAIN, clampGlow, normalizeMatType } from '../engine/materials.js';
import { state, lastSelected, onChange } from '../state.js';
import { history } from '../scene-ops.js';
import { requestRender, updateSelectionHelper, fitShadowFrustum, frameObject } from '../render/stage.js';
import { renderInspector } from './inspector.js';
import { renderTree } from './tree.js';
import { showToast } from './toast.js';

const q = (id) => document.getElementById(id);

/* ---------- selection helpers ---------- */

function firstMesh(obj) {
  let found = null;
  obj?.traverse((o) => {
    if (!found && o.isMesh && !o.userData?.isNegative) found = o;
  });
  return found;
}

function firstMaterial(obj) {
  const mesh = firstMesh(obj);
  if (!mesh) return null;
  return Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
}

function eachMaterial(obj, fn) {
  obj?.traverse((o) => {
    if (!o.isMesh || o.userData?.isNegative) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => { if (m) fn(m, o); });
  });
}

const handleOf = (obj) => getHandle(obj) || new NodeHandle(obj);

/* ---------- slider definitions ---------- */

const SLIDERS = [
  { id: 'deepMetalness', key: 'metalness', digits: 2 },
  { id: 'deepRoughness', key: 'roughness', digits: 2 },
  { id: 'deepReflect', key: 'envMapIntensity', digits: 2 },
  { id: 'deepClearcoat', key: 'clearcoat', digits: 2, physical: true },
  { id: 'deepClearcoatRough', key: 'clearcoatRoughness', digits: 2, physical: true },
  { id: 'deepIridescence', key: 'iridescence', digits: 2, physical: true },
  { id: 'deepSheen', key: 'sheen', digits: 2, physical: true },
  { id: 'deepEmission', key: 'emission', digits: 2, emission: true },
  { id: 'deepOpacity', key: 'opacity', digits: 2, opacity: true },
  { id: 'deepTransmission', key: 'transmission', digits: 2, physical: true },
  { id: 'deepIOR', key: 'ior', digits: 2, physical: true },
  { id: 'deepThickness', key: 'thickness', digits: 2, physical: true },
  { id: 'deepDispersion', key: 'dispersion', digits: 2, physical: true },
  { id: 'deepAnisotropy', key: 'anisotropy', digits: 2, physical: true },
  { id: 'deepSheenRough', key: 'sheenRoughness', digits: 2, physical: true },
  { id: 'deepIridescenceIOR', key: 'iridescenceIOR', digits: 2, physical: true },
  { id: 'deepSpecular', key: 'specularIntensity', digits: 2, physical: true },
];

function supports(def, mat) {
  if (!mat) return false;
  if (def.physical) return !!mat.isMeshPhysicalMaterial && def.key in mat;
  if (def.emission) return 'emissive' in mat && 'emissiveIntensity' in mat;
  if (def.opacity) return 'opacity' in mat;
  return def.key in mat;
}

function readSlider(def, mat) {
  if (!mat) return 0;
  if (def.emission) {
    if (mat.userData?.matType === 'neon') return mat.userData.glow ?? 1.4;
    const glowing = mat.emissive && mat.emissive.getHex() !== 0;
    return glowing ? (mat.emissiveIntensity ?? 1) : 0;
  }
  return Number(mat[def.key]) || 0;
}

function writeSlider(def, mat, value) {
  if (def.emission) {
    if (mat.userData?.matType === 'neon') {
      const glow = clampGlow(value);
      mat.emissiveIntensity = glow * NEON_GAIN;
      if (mat.userData) mat.userData.glow = glow;
    } else if (value <= 0) {
      mat.emissiveIntensity = 0;
      mat.emissive?.set(0x000000);
    } else {
      if (mat.emissive && mat.emissive.getHex() === 0) {
        mat.emissive.set(mat.userData?.baseColor || (mat.color ? '#' + mat.color.getHexString() : '#ffffff'));
      }
      mat.emissiveIntensity = value;
    }
    return;
  }
  if (def.opacity) {
    mat.opacity = value;
    mat.transparent = value < 1 || (mat.transmission || 0) > 0;
    if (mat.userData) mat.userData.opacity = value;
    return;
  }
  if (!(def.key in mat)) return;
  mat[def.key] = value;
  if (def.key === 'roughness' && mat.userData) mat.userData.roughness = value;
  if (def.key === 'transmission') mat.transparent = value > 0 || (mat.opacity ?? 1) < 1;
}

/* ---------- finish presets ---------- */

const PRESETS = {
  chrome: { label: 'Chrome', mat: 'metal', props: { metalness: 1, roughness: 0.04, clearcoat: 0, clearcoatRoughness: 0.2, envMapIntensity: 1.6 } },
  satin: { label: 'Satin', mat: 'plastic', props: { metalness: 0, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.25, envMapIntensity: 1.05 } },
  matte: { label: 'Matte', mat: 'plastic', props: { metalness: 0, roughness: 0.95, clearcoat: 0, clearcoatRoughness: 0.6, envMapIntensity: 0.45 } },
  carpaint: { label: 'Car paint', mat: 'plastic', props: { metalness: 0.35, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.15 } },
  ceramic: { label: 'Ceramic', mat: 'plastic', props: { metalness: 0, roughness: 0.12, clearcoat: 0.9, clearcoatRoughness: 0.1, envMapIntensity: 1.0 } },
  velvet: { label: 'Velvet', mat: 'fabric', props: { metalness: 0, roughness: 0.9, sheen: 1, sheenRoughness: 0.55, envMapIntensity: 0.5 } },
  holo: { label: 'Hologram', mat: 'pearl', props: { metalness: 0.5, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.04, iridescence: 1, iridescenceIOR: 1.8, envMapIntensity: 1.3 } },
  wet: { label: 'Wet look', mat: 'plastic', props: { metalness: 0.05, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.2 } },
};

const FINISH_KEYS = [
  'metalness', 'roughness', 'clearcoat', 'clearcoatRoughness', 'sheen', 'sheenRoughness',
  'iridescence', 'iridescenceIOR', 'transmission', 'ior', 'reflectivity', 'specularIntensity',
  'envMapIntensity', 'emissiveIntensity', 'thickness', 'dispersion', 'anisotropy',
];

let finishClipboard = null;

function applyProps(obj, props) {
  eachMaterial(obj, (m) => {
    for (const [k, v] of Object.entries(props)) if (k in m) m[k] = v;
    if (props.roughness !== undefined && m.userData) m.userData.roughness = props.roughness;
  });
}

/* ---------- sync the window with the selection ---------- */

function syncMaterialControls(mat) {
  const physical = !!mat?.isMeshPhysicalMaterial;
  const matType = normalizeMatType(mat?.userData?.matType);
  document.querySelectorAll('[data-deep-mat]').forEach((btn) => {
    const on = btn.dataset.deepMat === matType;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', String(on));
  });

  const base = mat?.userData?.baseColor || '#dce2ec';
  q('deepColor').value = base;
  q('deepColorHex').value = base;

  for (const def of SLIDERS) {
    const input = q(def.id);
    const row = input.closest('.deep-range');
    const ok = supports(def, mat);
    const value = readSlider(def, mat);
    input.value = String(value);
    q(`${def.id}Val`).textContent = value.toFixed(def.digits);
    input.disabled = !ok;
    if (def.emission) input.min = matType === 'neon' ? '0.2' : '0';
    row.classList.toggle('is-disabled', !ok);
    row.title = ok ? '' : 'This control needs a physical material, such as plastic, metal, fabric, pearl or glass.';
  }

  q('deepEmissionLabel').textContent = matType === 'neon' ? 'Glow' : 'Self-glow';
  q('deepPhysNote').textContent = physical
    ? 'Coating, iridescence, sheen and refraction all run on this physical material.'
    : 'This material uses the standard shader, so coating, iridescence, sheen and refraction are unavailable.';
  q('deepPhysNote').classList.toggle('deep-note-warn', !!mat && !physical);
  q('deepAdvancedNote').textContent = physical
    ? 'These controls run on the physical shader. Thickness and dispersion read most clearly once transmission is above zero.'
    : 'This standard material cannot render volume, dispersion, anisotropy or the other physical micro-detail controls.';
  q('deepAdvancedNote').classList.toggle('deep-note-warn', !!mat && !physical);
}

/* ---------- isolate ---------- */

let isolateState = null;

function topLevelPart(obj) {
  let node = obj;
  while (node?.parent && node.parent !== modelRoot) node = node.parent;
  return node?.parent === modelRoot ? node : null;
}

function syncIsolateButton() {
  if (isolateState && ![...isolateState.keys()].some((node) => node.parent === modelRoot)) isolateState = null;
  const btn = q('deepIsolate');
  const on = !!isolateState;
  btn.textContent = on ? 'Show all' : 'Isolate';
  btn.setAttribute('aria-pressed', String(on));
}

function syncToggles(obj, mat) {
  q('deepFlat').checked = !!mat?.flatShading;
  q('deepWire').checked = !!mat?.wireframe;
  q('deepDoubleSide').checked = mat?.side === THREE.DoubleSide;
  q('deepToneMapped').checked = mat ? mat.toneMapped !== false : true;
  const mesh = firstMesh(obj);
  q('deepCast').checked = !!mesh?.castShadow;
  q('deepReceive').checked = !!mesh?.receiveShadow;
}

export function refreshDeepInspect() {
  const obj = lastSelected();
  const has = !!obj;
  q('deepEmpty').hidden = has;
  q('deepControls').hidden = !has;
  q('deepPartName').textContent = has ? (obj.name || obj.userData?.kind || 'Part') : 'No selection';
  syncIsolateButton();
  if (!has) return;

  const mat = firstMaterial(obj);
  const rx = THREE.MathUtils.radToDeg(obj.rotation.x);
  const ry = THREE.MathUtils.radToDeg(obj.rotation.y);
  const rz = THREE.MathUtils.radToDeg(obj.rotation.z);

  q('deepName').value = obj.name || '';
  const extra = state.selected.length > 1 ? ` · ${state.selected.length} selected, editing this one` : '';
  q('deepKind').textContent = `${obj.userData?.kind || obj.type}${extra}`;

  q('deepPosX').value = obj.position.x.toFixed(2);
  q('deepPosY').value = obj.position.y.toFixed(2);
  q('deepPosZ').value = obj.position.z.toFixed(2);
  q('deepRotX').value = rx.toFixed(1);
  q('deepRotY').value = ry.toFixed(1);
  q('deepRotZ').value = rz.toFixed(1);
  q('deepSclX').value = obj.scale.x.toFixed(2);
  q('deepSclY').value = obj.scale.y.toFixed(2);
  q('deepSclZ').value = obj.scale.z.toFixed(2);

  syncMaterialControls(mat);
  syncToggles(obj, mat);
}

/* ---------- tabs ---------- */

function setTab(name) {
  document.querySelectorAll('[data-deep-tab]').forEach((btn) => {
    const on = btn.dataset.deepTab === name;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-selected', String(on));
    btn.tabIndex = on ? 0 : -1;
  });
  document.querySelectorAll('[data-deep-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.deepPanel !== name;
  });
}

/* ---------- wiring ---------- */

function bindNumber(id, apply) {
  q(id).addEventListener('change', () => {
    const obj = lastSelected();
    if (!obj) return;
    const value = parseFloat(q(id).value);
    if (Number.isNaN(value)) { refreshDeepInspect(); return; }
    history.push();
    apply(obj, value);
    obj.updateMatrixWorld(true);
    updateSelectionHelper();
    fitShadowFrustum();
    requestRender();
    refreshDeepInspect();
  });
}

function bindToggle(id, apply) {
  q(id).addEventListener('change', () => {
    const obj = lastSelected();
    if (!obj) return;
    history.push();
    apply(obj, q(id).checked);
    requestRender();
    refreshDeepInspect();
    renderInspector();
  });
}

export function initDeepInspect() {
  const tabs = [...document.querySelectorAll('[data-deep-tab]')];
  tabs.forEach((btn, i) => {
    btn.addEventListener('click', () => setTab(btn.dataset.deepTab));
    btn.addEventListener('keydown', (e) => {
      let next = null;
      if (e.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
      else if (e.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
      else if (e.key === 'Home') next = tabs[0];
      else if (e.key === 'End') next = tabs[tabs.length - 1];
      if (!next) return;
      e.preventDefault();
      setTab(next.dataset.deepTab);
      next.focus();
    });
  });

  q('deepName').addEventListener('change', () => {
    const obj = lastSelected();
    if (!obj) return;
    history.push();
    obj.name = q('deepName').value;
    renderTree();
    renderInspector();
    refreshDeepInspect();
  });

  bindNumber('deepPosX', (o, v) => { o.position.x = v; });
  bindNumber('deepPosY', (o, v) => { o.position.y = v; });
  bindNumber('deepPosZ', (o, v) => { o.position.z = v; });
  bindNumber('deepRotX', (o, v) => { o.rotation.x = THREE.MathUtils.degToRad(v); });
  bindNumber('deepRotY', (o, v) => { o.rotation.y = THREE.MathUtils.degToRad(v); });
  bindNumber('deepRotZ', (o, v) => { o.rotation.z = THREE.MathUtils.degToRad(v); });
  bindNumber('deepSclX', (o, v) => { o.scale.x = Math.max(0.001, v); });
  bindNumber('deepSclY', (o, v) => { o.scale.y = Math.max(0.001, v); });
  bindNumber('deepSclZ', (o, v) => { o.scale.z = Math.max(0.001, v); });

  q('deepFrame').addEventListener('click', () => {
    const obj = lastSelected();
    if (!obj) return;
    frameObject(obj);
    showToast('Framed part');
  });
  q('deepIsolate').addEventListener('click', () => {
    const obj = lastSelected();
    if (!obj) return;
    history.push();
    if (isolateState) {
      [...isolateState.entries()].forEach(([node, visible]) => {
        if (node.parent === modelRoot) node.visible = visible;
      });
      isolateState = null;
      showToast('Isolation off');
    } else {
      const target = topLevelPart(obj);
      if (!target) return;
      const snapshot = new Map();
      modelRoot.children.forEach((child) => {
        snapshot.set(child, child.visible);
        child.visible = child === target;
      });
      isolateState = snapshot;
      showToast('Isolated part');
    }
    updateSelectionHelper();
    fitShadowFrustum();
    requestRender();
    refreshDeepInspect();
  });
  q('deepGround').addEventListener('click', () => {
    const obj = lastSelected();
    if (!obj) return;
    history.push();
    handleOf(obj).onGround();
    updateSelectionHelper();
    fitShadowFrustum();
    requestRender();
    refreshDeepInspect();
  });
  q('deepResetRot').addEventListener('click', () => {
    const obj = lastSelected();
    if (!obj) return;
    history.push();
    obj.rotation.set(0, 0, 0);
    obj.updateMatrixWorld(true);
    updateSelectionHelper();
    fitShadowFrustum();
    requestRender();
    refreshDeepInspect();
  });
  q('deepResetScale').addEventListener('click', () => {
    const obj = lastSelected();
    if (!obj) return;
    history.push();
    obj.scale.set(1, 1, 1);
    obj.updateMatrixWorld(true);
    updateSelectionHelper();
    fitShadowFrustum();
    requestRender();
    refreshDeepInspect();
  });

  for (const def of SLIDERS) {
    q(def.id).addEventListener('input', () => {
      const obj = lastSelected();
      const mat = firstMaterial(obj);
      if (!obj || !mat) return;
      const value = parseFloat(q(def.id).value);
      q(`${def.id}Val`).textContent = value.toFixed(def.digits);
      history.push(true);
      eachMaterial(obj, (m) => { if (supports(def, m)) writeSlider(def, m, value); });
      requestRender();
    });
    q(def.id).addEventListener('change', () => {
      refreshDeepInspect();
      renderInspector();
    });
  }

  document.querySelectorAll('[data-deep-mat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const obj = lastSelected();
      const mat = firstMaterial(obj);
      if (!obj || !mat) return;
      history.push();
      handleOf(obj).mat(btn.dataset.deepMat, { color: mat.userData?.baseColor || '#d8dee9' });
      renderInspector();
      renderTree();
      requestRender();
      refreshDeepInspect();
    });
  });

  const applyColor = (hex) => {
    const obj = lastSelected();
    if (!obj || !/^#[0-9a-fA-F]{6}$/.test(hex)) return;
    history.push(true);
    handleOf(obj).color(hex);
    eachMaterial(obj, (m) => {
      if (m.userData?.matType !== 'neon' && m.emissive && (m.emissiveIntensity || 0) > 0) m.emissive.set(hex);
    });
    q('deepColor').value = hex;
    q('deepColorHex').value = hex;
    renderTree();
    requestRender();
  };
  q('deepColor').addEventListener('input', (e) => applyColor(e.target.value));
  q('deepColorHex').addEventListener('change', (e) => {
    const v = e.target.value.startsWith('#') ? e.target.value : `#${e.target.value}`;
    if (/^#[0-9a-fA-F]{6}$/.test(v)) applyColor(v);
    else refreshDeepInspect();
  });

  document.querySelectorAll('[data-deep-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const obj = lastSelected();
      const mat = firstMaterial(obj);
      const preset = PRESETS[btn.dataset.deepPreset];
      if (!obj || !mat || !preset) return;
      history.push();
      handleOf(obj).mat(preset.mat, { color: mat.userData?.baseColor || '#d8dee9' });
      applyProps(obj, preset.props);
      renderInspector();
      renderTree();
      requestRender();
      refreshDeepInspect();
      showToast(`Finish: ${preset.label}`);
    });
  });

  bindToggle('deepFlat', (obj, on) => {
    eachMaterial(obj, (m) => { if ('flatShading' in m) { m.flatShading = on; m.needsUpdate = true; } });
  });
  bindToggle('deepWire', (obj, on) => {
    eachMaterial(obj, (m) => { if ('wireframe' in m) m.wireframe = on; });
  });
  bindToggle('deepDoubleSide', (obj, on) => {
    eachMaterial(obj, (m) => { if ('side' in m) { m.side = on ? THREE.DoubleSide : THREE.FrontSide; m.needsUpdate = true; } });
  });
  bindToggle('deepToneMapped', (obj, on) => {
    eachMaterial(obj, (m) => { if ('toneMapped' in m) m.toneMapped = on; });
  });
  bindToggle('deepCast', (obj, on) => {
    obj.traverse((o) => { if (o.isMesh) o.castShadow = on; });
  });
  bindToggle('deepReceive', (obj, on) => {
    obj.traverse((o) => { if (o.isMesh) o.receiveShadow = on; });
  });

  q('deepCopyFinish').addEventListener('click', () => {
    const mat = firstMaterial(lastSelected());
    if (!mat) return;
    const props = {};
    for (const k of FINISH_KEYS) if (k in mat) props[k] = mat[k];
    finishClipboard = {
      matType: normalizeMatType(mat.userData?.matType),
      props,
    };
    showToast('Finish copied');
  });

  q('deepPasteFinish').addEventListener('click', () => {
    const obj = lastSelected();
    const mat = firstMaterial(obj);
    if (!obj || !mat) return;
    if (!finishClipboard) { showToast('Copy a finish first'); return; }
    history.push();
    const color = mat.userData?.baseColor || '#d8dee9';
    if (finishClipboard.matType !== normalizeMatType(mat.userData?.matType)) {
      handleOf(obj).mat(finishClipboard.matType, { color });
    }
    applyProps(obj, finishClipboard.props);
    renderInspector();
    renderTree();
    requestRender();
    refreshDeepInspect();
    showToast('Finish pasted');
  });

  q('deepResetFinish').addEventListener('click', () => {
    const obj = lastSelected();
    const mat = firstMaterial(obj);
    if (!obj || !mat) return;
    history.push();
    handleOf(obj).mat(normalizeMatType(mat.userData?.matType), { color: mat.userData?.baseColor || '#d8dee9' });
    renderInspector();
    renderTree();
    requestRender();
    refreshDeepInspect();
    showToast('Finish reset');
  });

  onChange(() => {
    if (q('deepModal').classList.contains('open')) refreshDeepInspect();
  });

  refreshDeepInspect();
}
