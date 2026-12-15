import * as THREE from 'three';
import { modelRoot } from './engine/scene-graph.js';
import { PRESETS } from './data/presets.js';
import { loadSpec, AI_SPEC } from './data/spec.js';
import {
  canvas, camera, scene, applyEnv, ENV_ORDER, view, hooks, studioGrid,
  frameObject, updateSelectionHelper, startLoop,
} from './render/stage.js';
import { settings } from './engine/materials.js';
import { loadGraphics, buildGraphicsUI } from './render/quality.js';
import { onChange, lastSelected, setSelection, toggleSelection } from './state.js';
import { clearScene, refreshAll } from './scene-ops.js';
import { runScript, appendConsole } from './runner.js';
import { hydrateIcons, icon } from './ui/icons.js';
import { renderTree } from './ui/tree.js';
import { renderInspector } from './ui/inspector.js';
import { initIO, importFiles } from './ui/io.js';
import { showToast } from './ui/toast.js';
import { actions, addShape, SHAPE_MENU } from './ui/actions.js';

const $ = (id) => document.getElementById(id);
const STORE_KEY = 'bench.script.v1';
hydrateIcons();

/* ---------- Reactive UI: any state change redraws the panels ---------- */
let syncGraphics = null;
hooks.onEnv = (label) => { $('envLabel').textContent = label; syncGraphics?.(); };
applyEnv(view.env);
syncGraphics = buildGraphicsUI($('graphicsBody'));
loadGraphics();
onChange(() => { renderTree(); renderInspector(); updateSelectionHelper(); });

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
}
const modals = ['ioModal', 'specModal', 'helpModal', 'graphicsModal'];
function closeModals() { modals.forEach(id => $(id).classList.remove('open')); closeShapeMenu(); }
function openModal(id) { closeModals(); $(id).classList.add('open'); }

document.addEventListener('open-panel', e => togglePanel(e.detail, true));
document.addEventListener('close-modals', closeModals);

for (const [key, { btn }] of Object.entries(panels)) btn.addEventListener('click', () => togglePanel(key));
$('btnCloseCmd').addEventListener('click', () => togglePanel('cmd', false));
$('btnCloseExplorer').addEventListener('click', () => togglePanel('explorer', false));
$('btnCloseInspector').addEventListener('click', () => togglePanel('inspector', false));
$('btnExpandCmd').addEventListener('click', () => $('cmdDrawer').classList.toggle('expanded'));

$('dockIO').addEventListener('click', () => openModal('ioModal'));
$('dockSpec').addEventListener('click', () => { $('specPreview').value = AI_SPEC.text; openModal('specModal'); });
$('btnGraphics').addEventListener('click', () => openModal('graphicsModal'));
$('btnHelp').addEventListener('click', () => openModal('helpModal'));
for (const [btn, id] of [['btnCloseIO', 'ioModal'], ['btnCloseSpec', 'specModal'], ['btnCloseHelp', 'helpModal'], ['btnCloseGraphics', 'graphicsModal']]) {
  $(btn).addEventListener('click', closeModals);
  $(id).addEventListener('click', e => { if (e.target.id === id) closeModals(); });
}

/* ---------- Top utility bar ---------- */
$('btnEnv').addEventListener('click', () => applyEnv(ENV_ORDER[(ENV_ORDER.indexOf(view.env) + 1) % ENV_ORDER.length]));
$('btnBloom').addEventListener('click', (e) => {
  view.bloom = !view.bloom;
  e.currentTarget.classList.toggle('active', view.bloom);
  e.currentTarget.setAttribute('aria-pressed', String(view.bloom));
});
$('btnGrid').addEventListener('click', (e) => {
  view.grid = !view.grid;
  studioGrid.visible = view.grid;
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
});
$('btnFrame').addEventListener('click', () => frameObject(lastSelected() || modelRoot));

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
$('btnClearScene').addEventListener('click', () => { clearScene(); appendConsole('Scene cleared.', 'info'); });
codeEditor.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  e.preventDefault();
  const s = codeEditor.selectionStart, end = codeEditor.selectionEnd;
  codeEditor.setRangeText('  ', s, end, 'end');
  saveScript();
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
window.addEventListener('keydown', (e) => {
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key === 'Enter') { e.preventDefault(); runScript(codeEditor.value, { append: e.shiftKey }); return; }
  if (e.key === 'Escape') { closeModals(); return; }
  const tag = document.activeElement?.tagName;
  if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;
  const k = e.key.toLowerCase();
  if (k === 'f') frameObject(lastSelected() || modelRoot);
  else if (k === 'g' && !mod) $('btnGrid').click();
  else if (k === 'w') $('btnWire').click();
  else if (k === 'delete' || k === 'backspace') { e.preventDefault(); actions.remove(); }
  else if (k === 'd' && mod) { e.preventDefault(); actions.duplicate(); }
  else if (k === 'u' && !mod) actions.union();
  else if (k === 'n' && !mod) actions.negate();
  else if (k === '?') openModal('helpModal');
});

initIO();
startLoop();
renderTree();
renderInspector();
loadSpec().then(text => { if ($('specPreview')) $('specPreview').value = text; });

/* ---------- Boot ---------- */
let initial = PRESETS.aegis;
try { initial = localStorage.getItem(STORE_KEY) || initial; } catch { /* ignore */ }
codeEditor.value = initial;
await runScript(initial);
if (initial !== PRESETS.aegis) showToast('Restored your last script');

// Expose for debugging in the console.
window.bench = { scene, modelRoot, refreshAll, importFiles };
