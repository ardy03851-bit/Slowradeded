import * as THREE from 'three';
import { modelRoot } from './engine/scene-graph.js';
import { PRESETS } from './data/presets.js';
import { loadSpec, AI_SPEC } from './data/spec.js';
import {
  canvas, camera, scene, applyEnv, ENV_ORDER, view, hooks, studioGrid,
  frameObject, updateSelectionHelper, startLoop, controls, requestRender,
} from './render/stage.js';
import { settings } from './engine/materials.js';
import { loadGraphics, buildGraphicsUI, setGraphics } from './render/quality.js';
import { onChange, lastSelected, setSelection, toggleSelection, state } from './state.js';
import { clearScene, refreshAll, history } from './scene-ops.js';
import { runScript, appendConsole } from './runner.js';
import { hydrateIcons, icon } from './ui/icons.js';
import { renderTree } from './ui/tree.js';
import { renderInspector } from './ui/inspector.js';
import { initDeepInspect, refreshDeepInspect } from './ui/deep-inspect.js';
import { initIO, importFiles, restoreImports } from './ui/io.js';
import { clearImports } from './engine/import-store.js';
import { showToast } from './ui/toast.js';
import { actions, addShape, SHAPE_MENU } from './ui/actions.js';
import { computeWorldBounds } from './engine/scene-graph.js';
import { loadOptimise, optimiseModel, optimiseReport } from './engine/optimise.js';
import { initModelPanel, syncModelPanel } from './ui/model.js';
import { initResizeHandles } from './ui/resize-gizmo.js';
import { initStudioBridge, openStudio } from './ui/studio-bridge.js';
import { restoreWorkspace, initWorkspacePersistence } from './workspace.js';

const $ = (id) => document.getElementById(id);
const STORE_KEY = 'bench.script.v1';
hydrateIcons();
loadOptimise();

/* ---------- Reactive UI: any state change redraws the panels ---------- */
let syncGraphics = null;
hooks.onEnv = (label) => { $('envLabel').textContent = label; syncGraphics?.(); };
try { const e = localStorage.getItem('bench.env'); if (e && ENV_ORDER.includes(e)) view.env = e; } catch { /* private mode */ }
applyEnv(view.env);
syncGraphics = buildGraphicsUI($('graphicsBody'));
loadGraphics();
onChange(() => { renderTree(); renderInspector(); updateSelectionHelper(); updateSelStat(); });

function updateSelStat() {
  const obj = lastSelected();
  const el = $('statSel'), sep = $('statSelSep');
  if (!obj) { el.hidden = sep.hidden = true; return; }
  const b = computeWorldBounds(obj);
  const f = (n) => (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2));
  el.textContent = `${obj.name || obj.userData?.kind || 'Part'}  ${f(b.size[0])} × ${f(b.size[1])} × ${f(b.size[2])}`;
  el.hidden = sep.hidden = false;
}
function syncHistoryButtons() {
  $('btnUndo').disabled = !history.canUndo();
  $('btnRedo').disabled = !history.canRedo();
}
document.addEventListener('history-update', syncHistoryButtons);
function undo() { if (history.undo()) showToast('Undone'); else showToast('Nothing to undo'); }
function redo() { if (history.redo()) showToast('Redone'); else showToast('Nothing to redo'); }
$('btnUndo').addEventListener('click', undo);
$('btnRedo').addEventListener('click', redo);
// Graphics and lab edits capture the state before they mutate; slider drags become one step.
document.addEventListener('bench-graphics-before', (e) => history.push(e.detail?.coalesce === true, 'graphics'));

/* ---------- Panels & modals ---------- */
const panels = {
  cmd: { el: $('cmdDrawer'), btn: $('dockCmd') },
  explorer: { el: $('explorerPanel'), btn: $('dockExplorer') },
  inspector: { el: $('inspectorPanel'), btn: $('dockInspector') },
};
function togglePanel(key, force) {
  const p = panels[key];
  const next = force !== undefined ? force : !p.el.classList.contains('open');
  p.el.classList.toggle('open', next);
  p.btn.classList.toggle('active', next);
  p.btn.setAttribute('aria-expanded', String(next));
  if (!restoringUI) try { localStorage.setItem('bench.panels', JSON.stringify(Object.fromEntries(Object.entries(panels).map(([k, v]) => [k, v.el.classList.contains('open')])))); } catch { /* private mode */ }
}
let restoringUI = false;
const modals = ['ioModal', 'specModal', 'helpModal', 'graphicsModal', 'modelModal', 'deepModal'];
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
let modalReturnFocus = null;
let sheetPanelState = null;

function setModalState(id, open) {
  const el = $(id);
  if (!el) return;
  el.classList.toggle('open', open);
  el.toggleAttribute('inert', !open);
  el.setAttribute('aria-hidden', String(!open));
}

function closeModals(restoreFocus = true) {
  const wasOpen = modals.some(id => $(id).classList.contains('open'));
  modals.forEach(id => setModalState(id, false));
  closeShapeMenu();
  if (sheetPanelState && !document.querySelector('.side-modal.open')) {
    sheetPanelState.forEach(key => togglePanel(key, true));
    sheetPanelState = null;
  }
  if (wasOpen && restoreFocus && modalReturnFocus && document.contains(modalReturnFocus)) {
    modalReturnFocus.focus({ preventScroll: true });
  }
  if (wasOpen) modalReturnFocus = null;
}

function openModal(id) {
  const prior = document.activeElement;
  closeModals(false);
  modalReturnFocus = prior && prior !== document.body ? prior : null;
  const sheet = $(id).classList.contains('side-modal');
  if (sheet && !sheetPanelState && window.innerWidth <= 1200) {
    const openPanels = Object.entries(panels).filter(([, p]) => p.el.classList.contains('open')).map(([key]) => key);
    if (openPanels.length) {
      openPanels.forEach(key => togglePanel(key, false));
      sheetPanelState = openPanels;
    }
  }
  setModalState(id, true);
  const card = $(id).querySelector('.modal-card');
  if (card) {
    card.tabIndex = -1;
    requestAnimationFrame(() => card.focus({ preventScroll: true }));
  }
}

// Keep keyboard focus inside the open dialog and restore it on close.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  const open = document.querySelector('.modal-backdrop.open');
  if (!open) return;
  const card = open.querySelector('.modal-card');
  const items = [...open.querySelectorAll(FOCUSABLE)].filter(el => el.offsetWidth || el.offsetHeight || el === document.activeElement);
  if (!items.length) { e.preventDefault(); card?.focus(); return; }
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (active === card || !open.contains(active)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  } else if (e.shiftKey && active === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && active === last) {
    e.preventDefault();
    first.focus();
  }
}, true);

document.addEventListener('open-panel', e => togglePanel(e.detail, true));
document.addEventListener('close-modals', closeModals);

for (const [key, { btn }] of Object.entries(panels)) btn.addEventListener('click', () => togglePanel(key));
$('btnCloseCmd').addEventListener('click', () => togglePanel('cmd', false));
$('btnCloseExplorer').addEventListener('click', () => togglePanel('explorer', false));
$('btnCloseInspector').addEventListener('click', () => togglePanel('inspector', false));
$('btnExpandCmd').addEventListener('click', () => $('cmdDrawer').classList.toggle('expanded'));

$('dockIO').addEventListener('click', () => openModal('ioModal'));
function openDeepInspect() { refreshDeepInspect(); openModal('deepModal'); }
$('dockDeepInspect').addEventListener('click', openDeepInspect);
$('dockModel').addEventListener('click', () => openModal('modelModal'));
$('dockStudio').addEventListener('click', (e) => { e.preventDefault(); openStudio(); });
$('btnOpenStudio').addEventListener('click', () => openStudio());
$('dockSpec').addEventListener('click', () => { $('specPreview').value = AI_SPEC.text; openModal('specModal'); });
$('btnGraphics').addEventListener('click', () => openModal('graphicsModal'));
$('btnHelp').addEventListener('click', () => openModal('helpModal'));
for (const [btn, id] of [['btnCloseIO', 'ioModal'], ['btnCloseSpec', 'specModal'], ['btnCloseHelp', 'helpModal'], ['btnCloseGraphics', 'graphicsModal'], ['btnCloseModel', 'modelModal'], ['btnCloseDeep', 'deepModal']]) {
  $(btn).addEventListener('click', closeModals);
  $(id).addEventListener('click', e => { if (e.target.id === id) closeModals(); });
}

/* ---------- Top utility bar ---------- */
$('btnEnv').addEventListener('click', () => {
  document.dispatchEvent(new CustomEvent('bench-graphics-before'));
  applyEnv(ENV_ORDER[(ENV_ORDER.indexOf(view.env) + 1) % ENV_ORDER.length]);
  try { localStorage.setItem('bench.env', view.env); } catch { /* private mode */ }
});
$('btnBloom').addEventListener('click', (e) => {
  setGraphics({ bloom: !view.bloom });
  e.currentTarget.classList.toggle('active', view.bloom);
  e.currentTarget.setAttribute('aria-pressed', String(view.bloom));
});
$('btnGrid').addEventListener('click', (e) => {
  view.grid = !view.grid;
  studioGrid.visible = view.grid;
  requestRender();
  e.currentTarget.classList.toggle('active', view.grid);
  e.currentTarget.setAttribute('aria-pressed', String(view.grid));
});
const motionBtn = $('btnMotion');
function syncMotionBtn() {
  const gentle = document.documentElement.dataset.motion === 'gentle';
  motionBtn.classList.toggle('active', gentle);
  motionBtn.setAttribute('aria-pressed', String(gentle));
}
syncMotionBtn();
motionBtn.addEventListener('click', () => {
  const next = document.documentElement.dataset.motion === 'gentle' ? 'full' : 'gentle';
  document.documentElement.dataset.motion = next;
  try { localStorage.setItem('motion', next); } catch { /* private mode */ }
  syncMotionBtn();
  showToast(next === 'gentle' ? 'Gentle motion: fades only' : 'Full motion');
});
$('btnWire').addEventListener('click', (e) => {
  view.wire = settings.wireframe = !view.wire;
  e.currentTarget.classList.toggle('active', view.wire);
  e.currentTarget.setAttribute('aria-pressed', String(view.wire));
  modelRoot.traverse(ch => {
    if (!ch.isMesh) return;
    (Array.isArray(ch.material) ? ch.material : [ch.material]).forEach(m => { if (m && 'wireframe' in m) m.wireframe = view.wire; });
  });
  requestRender();
});
$('btnFrame').addEventListener('click', () => frameObject(lastSelected() || modelRoot));

/* ---------- Model optimisation ---------- */
const optimiseBtn = $('btnOptimise');
optimiseBtn.addEventListener('click', async () => {
  if (optimiseBtn.dataset.busy) return;
  optimiseBtn.dataset.busy = '1';
  optimiseBtn.classList.add('active');
  showToast('Optimising model — welding and reducing triangles…');
  try {
    const result = await optimiseModel(modelRoot);
    const line = optimiseReport(result);
    showToast(line);
    if (line) appendConsole(line, 'info');
    refreshAll();
    syncModelPanel();
  } catch (err) {
    console.error(err);
    showToast(`Optimise failed: ${err.message || err}`);
  } finally {
    delete optimiseBtn.dataset.busy;
    optimiseBtn.classList.remove('active');
  }
});

/* ---------- Camera rail ---------- */
document.querySelectorAll('#viewRail [data-view]').forEach(b => b.addEventListener('click', () => frameObject(lastSelected() || modelRoot, b.dataset.view)));
const orbitBtn = $('btnOrbit');
function toggleOrbit() {
  controls.autoRotate = !controls.autoRotate;
  controls.autoRotateSpeed = 1.4;
  orbitBtn.classList.toggle('active', controls.autoRotate);
  orbitBtn.setAttribute('aria-pressed', String(controls.autoRotate));
}
orbitBtn.addEventListener('click', toggleOrbit);
$('btnShot').addEventListener('click', () => $('expPNG').click());

/* ---------- Command bar ---------- */
const codeEditor = $('codeEditor');
const presetSelect = $('presetSelect');
const saveScript = () => { try { localStorage.setItem(STORE_KEY, codeEditor.value); } catch { /* storage may be blocked */ } };
codeEditor.addEventListener('input', saveScript);
presetSelect.addEventListener('change', () => {
  const code = PRESETS[presetSelect.value];
  if (code === undefined) return;
  codeEditor.value = code;
  saveScript();
  runScript(code);
});
$('btnRun').addEventListener('click', () => runScript(codeEditor.value));
$('btnAppendRun').addEventListener('click', () => runScript(codeEditor.value, { append: true }));
$('btnClearScene').addEventListener('click', () => {
  clearScene();
  clearImports();
  appendConsole('Scene cleared, saved imports forgotten.', 'info');
  showToast('Scene cleared — imported models removed from the saved scene too');
});
// A rebuild starts from the script, so put the saved imports back afterwards.
document.addEventListener('script-built', () => { restoreImports({ announce: false }); });
codeEditor.addEventListener('keydown', (e) => {
  const mod = e.metaKey || e.ctrlKey;
  const v = codeEditor.value;
  let s = codeEditor.selectionStart, end = codeEditor.selectionEnd;
  const lineStart = v.lastIndexOf('\n', s - 1) + 1;
  if (e.key === 'Tab') {
    e.preventDefault();
    if (s === end && !e.shiftKey) { codeEditor.setRangeText('  ', s, end, 'end'); saveScript(); return; }
    // Indent / outdent every selected line.
    const blockEnd = (v.indexOf('\n', end) + 1 || v.length + 1) - 1;
    const lines = v.slice(lineStart, blockEnd).split('\n').map(l => e.shiftKey ? l.replace(/^ {1,2}/, '') : '  ' + l);
    codeEditor.setRangeText(lines.join('\n'), lineStart, blockEnd, 'select');
    saveScript();
  } else if (mod && e.key === '/') {
    e.preventDefault();
    const blockEnd = (v.indexOf('\n', end) + 1 || v.length + 1) - 1;
    const lines = v.slice(lineStart, blockEnd).split('\n');
    const all = lines.every(l => !l.trim() || /^\s*\/\//.test(l));
    const out = lines.map(l => all ? l.replace(/^(\s*)\/\/ ?/, '$1') : l.replace(/^(\s*)/, '$1// '));
    codeEditor.setRangeText(out.join('\n'), lineStart, blockEnd, 'select');
    saveScript();
  } else if (e.key === 'Enter' && !mod && !e.shiftKey) {
    // Keep the current indent, add one level after an opening bracket.
    const line = v.slice(lineStart, s);
    const indent = line.match(/^\s*/)[0] + (/[{(\[]\s*$/.test(line) ? '  ' : '');
    e.preventDefault();
    codeEditor.setRangeText('\n' + indent, s, end, 'end');
    saveScript();
  }
});

/* ---------- Hierarchy: add-part menu + solid-modeling toolbar ---------- */
const shapeMenu = $('shapeMenu');
shapeMenu.innerHTML = SHAPE_MENU.map(([fn, label, ic]) =>
  `<button class="shape-item" role="menuitem" data-shape="${fn}">${icon(ic)}<span>${label}</span></button>`).join('');
function closeShapeMenu() { shapeMenu.classList.remove('open'); $('btnAddShape').setAttribute('aria-expanded', 'false'); }
$('btnAddShape').addEventListener('click', (e) => {
  e.stopPropagation();
  const open = !shapeMenu.classList.contains('open');
  shapeMenu.classList.toggle('open', open);
  e.currentTarget.setAttribute('aria-expanded', String(open));
});
shapeMenu.addEventListener('click', (e) => {
  const item = e.target.closest('[data-shape]');
  if (!item) return;
  addShape(item.dataset.shape);
  closeShapeMenu();
});
document.addEventListener('click', (e) => { if (!e.target.closest('#shapeMenu, #btnAddShape')) closeShapeMenu(); });

document.querySelectorAll('[data-action]').forEach(btn => {
  btn.addEventListener('click', () => actions[btn.dataset.action]?.());
});

/* ---------- Viewport picking (tap selects, double-tap frames) ---------- */
const raycaster = new THREE.Raycaster();
const downPos = new THREE.Vector2();
let lastTap = 0;
canvas.addEventListener('pointerdown', e => downPos.set(e.clientX, e.clientY));
canvas.addEventListener('pointerup', (e) => {
  if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return; // orbit/pan drag
  const rect = canvas.getBoundingClientRect();
  raycaster.setFromCamera(new THREE.Vector2(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1), camera);
  const hits = raycaster.intersectObjects(modelRoot.children, true).filter(h => h.object.visible);
  const now = performance.now();
  const dbl = now - lastTap < 320;
  lastTap = now;
  if (hits.length) {
    const obj = hits[0].object;
    if (e.shiftKey || e.metaKey || e.ctrlKey) toggleSelection(obj); else setSelection([obj]);
    if (dbl) frameObject(obj);
  } else {
    setSelection([]);
    if (dbl) frameObject(modelRoot);
  }
});

/* ---------- Keyboard ---------- */
function toggleHidden() {
  if (!state.selected.length) return;
  history.push();
  const hide = state.selected.some(o => o.visible);
  state.selected.forEach(o => { o.visible = !hide; });
  refreshAll();
}
// Nudge along the camera-facing axes: arrows move on the floor plane, Alt moves up and down.
function nudge(key, big, alt) {
  const step = big ? 0.5 : 0.05;
  history.push(true);
  const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd); fwd.y = 0;
  if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
  fwd.normalize();
  const dx = Math.abs(fwd.x) > Math.abs(fwd.z) ? Math.sign(fwd.x) : 0;
  const dz = dx ? 0 : Math.sign(fwd.z);
  const right = new THREE.Vector3(-dz, 0, dx);
  const v = new THREE.Vector3();
  if (alt) { if (key === 'arrowup') v.y = 1; if (key === 'arrowdown') v.y = -1; }
  else {
    if (key === 'arrowup') v.add(fwd.set(dx, 0, dz));
    if (key === 'arrowdown') v.addScaledVector(fwd.set(dx, 0, dz), -1);
    if (key === 'arrowright') v.add(right);
    if (key === 'arrowleft') v.addScaledVector(right, -1);
  }
  v.multiplyScalar(step);
  for (const o of state.selected) {
    const wp = new THREE.Vector3(); o.getWorldPosition(wp);
    wp.add(v);
    o.parent.worldToLocal(wp);
    o.position.copy(wp);
    o.updateMatrixWorld(true);
  }
  refreshAll();
}
window.addEventListener('keydown', (e) => {
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key === 'Enter') { e.preventDefault(); runScript(codeEditor.value, { append: e.shiftKey }); return; }
  if (e.key === 'Escape' && document.querySelector('.modal-backdrop.open')) { closeModals(); return; }
  if (document.querySelector('.modal-backdrop.open')) return;
  const tag = document.activeElement?.tagName;
  if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;
  const k = e.key.toLowerCase();
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); redo(); return; }
  if (mod && k === 'a') { e.preventDefault(); setSelection(modelRoot.children.filter(c => c.visible)); return; }
  if (k === 'escape') { setSelection([]); return; }
  if (!mod && !e.altKey && ['1', '2', '3', '4'].includes(k)) { frameObject(lastSelected() || modelRoot, ['iso', 'front', 'right', 'top'][+k - 1]); return; }
  if (!mod && k === 'r') { toggleOrbit(); return; }
  if (!mod && k === 'p') { $('btnShot').click(); return; }
  if (!mod && k === 'i') { openDeepInspect(); return; }
  if (!mod && k === 'h') { toggleHidden(); return; }
  if (k.startsWith('arrow') && state.selected.length) { e.preventDefault(); nudge(k, e.shiftKey, e.altKey); return; }
  if (mod) { if (k === 'd') { e.preventDefault(); actions.duplicate(); } return; }
  if (k === 'f') frameObject(lastSelected() || modelRoot);
  else if (k === 'g' && !mod) $('btnGrid').click();
  else if (k === 'w') $('btnWire').click();
  else if (k === 'delete' || k === 'backspace') { e.preventDefault(); actions.remove(); }
    else if (k === 'u' && !mod) actions.union();
  else if (k === 'n' && !mod) actions.negate();
  else if (k === '?') openModal('helpModal');
});

function initDockOverflow() {
  const dock = $('mainDock');
  if (!dock) return;
  const sync = () => {
    const max = dock.scrollWidth - dock.clientWidth;
    dock.classList.toggle('is-scrollable', max > 4);
    dock.classList.toggle('at-start', max <= 4 || dock.scrollLeft <= 4);
    dock.classList.toggle('at-end', max <= 4 || dock.scrollLeft >= max - 4);
  };
  dock.addEventListener('scroll', sync, { passive: true });
  window.addEventListener('resize', sync);
  if (window.ResizeObserver) new ResizeObserver(sync).observe(dock);
  sync();
}

initIO();
initDeepInspect();
initResizeHandles();
initDockOverflow();
initStudioBridge();
initModelPanel();
startLoop();
renderTree();
renderInspector();
loadSpec().then(text => { if ($('specPreview')) $('specPreview').value = text; });

/* ---------- Boot ---------- */
try {
  const saved = JSON.parse(localStorage.getItem('bench.panels') || 'null');
  if (saved) { restoringUI = true; for (const k of Object.keys(panels)) if (saved[k] !== undefined) togglePanel(k, !!saved[k]); restoringUI = false; }
} catch { restoringUI = false; }
syncHistoryButtons();
let initial = PRESETS.aegis;
try { initial = localStorage.getItem(STORE_KEY) || initial; } catch { /* ignore */ }
codeEditor.value = initial;
// A saved workspace is the real scene, including hand edits and deletions. Only build from the
// script when there is no workspace yet.
if (await restoreWorkspace()) {
  showToast('Restored your workspace');
} else {
  await runScript(initial);
  if (initial !== PRESETS.aegis) showToast('Restored your last script');
  await restoreImports();
}
initWorkspacePersistence();

// Expose for debugging in the console.
window.bench = { scene, modelRoot, refreshAll, importFiles };
