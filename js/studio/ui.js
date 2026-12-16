// Studio UI: panels, shape palette, material library, inspector and keyboard shortcuts.
import * as THREE from 'three';
import { hydrateIcons } from '../ui/icons.js';
import {
  docState, onChange, addShape, select, primary, selected,
  removeSelected, duplicateSelected, rename, toggleVisible, transformSelection,
  resetTransform, groundSelection, setPreset, booleanSelection, weldSelected,
  reduceSelected, stats, deleteAll, undo, redo, canUndo, canRedo, setDetail, pushHistory, allBounds, arraySelected,
} from './doc.js';
import { SHAPES, SHAPE_GROUPS, shapeById } from './shapes.js';
import { MATERIAL_PRESETS, readMaterial, tuneMaterial, presetById } from './materials.js';
import { setTool, toolState } from './tools.js';
import {
  ENVIRONMENTS, ENV_IDS, applyEnvironment, setGridVisible, setAxesVisible,
  setView, frameBox, wireframeAll, viewState,
} from './stage.js';
import { toast } from './toast.js';
import { sendCurrentToBench, exportGLB, exportOBJ, exportSTL, importFiles } from './io.js';

const $ = (id) => document.getElementById(id);
const mobile = () => window.matchMedia('(max-width: 1100px)').matches;
const typing = () => {
  const el = document.activeElement;
  return el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA');
};

let currentShapeGroup = 'basic';

/* ---------- Panels ---------- */

function setPanelState(panel, btn, open) {
  if (mobile()) panel.classList.toggle('open', open);
  else panel.classList.toggle('hidden', !open);
  btn.classList.toggle('active', open);
  btn.setAttribute('aria-expanded', String(open));
}

function togglePanel(which) {
  if (which === 'scene') {
    const open = mobile() ? !$('studioScenePanel').classList.contains('open') : $('studioScenePanel').classList.contains('hidden');
    setPanelState($('studioScenePanel'), $('btnToggleScene'), open);
  } else {
    const open = mobile() ? !$('studioInspector').classList.contains('open') : $('studioInspector').classList.contains('hidden');
    setPanelState($('studioInspector'), $('btnToggleInspector'), open);
  }
}

function syncPanelButtons() {
  const sceneOpen = mobile() ? $('studioScenePanel').classList.contains('open') : !$('studioScenePanel').classList.contains('hidden');
  const inspOpen = mobile() ? $('studioInspector').classList.contains('open') : !$('studioInspector').classList.contains('hidden');
  $('btnToggleScene').classList.toggle('active', sceneOpen);
  $('btnToggleInspector').classList.toggle('active', inspOpen);
  $('btnToggleScene').setAttribute('aria-expanded', String(sceneOpen));
  $('btnToggleInspector').setAttribute('aria-expanded', String(inspOpen));
}

/* ---------- Tree ---------- */

function renderTree() {
  const host = $('studioTree');
  if (!docState.objects.length) {
    host.innerHTML = '<div class="st-empty">Nothing here yet. Tap + to add a shape.</div>';
    return;
  }
  host.innerHTML = docState.objects.map((mesh) => {
    const shape = mesh.userData.shapeId ? shapeById(mesh.userData.shapeId) : null;
    const iconName = shape?.icon || 'box';
    const active = docState.selection.includes(mesh) ? ' active' : '';
    const hidden = mesh.visible ? '' : ' is-hidden';
    return `<div class="st-tree__row${active}${hidden}" data-object="${mesh.userData.uid}" role="listitem">
      <button class="st-tree__pick" data-pick aria-pressed="${docState.selection.includes(mesh)}">
        <i data-icon="${iconName}"></i>
        <span class="st-tree__name">${escapeHtml(mesh.name)}</span>
      </button>
      <button class="st-eye" data-eye="${mesh.userData.uid}" title="${mesh.visible ? 'Hide' : 'Show'}" aria-label="${mesh.visible ? 'Hide' : 'Show'} ${escapeHtml(mesh.name)}">
        <i data-icon="${mesh.visible ? 'eye' : 'eyeOff'}"></i>
      </button>
    </div>`;
  }).join('');
  hydrateIcons(host);
  host.querySelectorAll('[data-object]').forEach((row) => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('[data-eye]')) return;
      const mesh = docState.objects.find((o) => o.userData.uid === row.dataset.object);
      select(mesh, { additive: e.shiftKey || e.metaKey || e.ctrlKey });
    });
  });
  host.querySelectorAll('[data-eye]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleVisible(docState.objects.find((o) => o.userData.uid === btn.dataset.eye));
    });
  });
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- Inspector ---------- */

const DEG = 180 / Math.PI;

function setValue(id, value, digits = 2) {
  const el = $(id);
  if (!el || document.activeElement === el) return;
  el.value = Number.isFinite(value) ? Number(value.toFixed(digits)) : '';
}

function renderInspector() {
  const mesh = primary();
  const has = Boolean(mesh);
  $('inspectorEmpty').hidden = has;
  $('transformFields').hidden = !has;
  $('materialEmpty').hidden = has;
  $('materialFields').hidden = !has;
  if (!has) {
    $('studioSceneStats').textContent = statLine();
    return;
  }
  $('objName').value = mesh.name;
  setValue('posX', mesh.position.x);
  setValue('posY', mesh.position.y);
  setValue('posZ', mesh.position.z);
  setValue('rotX', mesh.rotation.x * DEG, 1);
  setValue('rotY', mesh.rotation.y * DEG, 1);
  setValue('rotZ', mesh.rotation.z * DEG, 1);
  setValue('sclX', mesh.scale.x);
  setValue('sclY', mesh.scale.y);
  setValue('sclZ', mesh.scale.z);

  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const read = readMaterial(mat);
  $('matColor').value = read.color;
  $('matRough').value = read.roughness;
  $('matMetal').value = read.metalness;
  $('matOpacity').value = read.opacity;
  $('matGlow').value = read.glow;
  $('matRoughVal').textContent = read.roughness.toFixed(2);
  $('matMetalVal').textContent = read.metalness.toFixed(2);
  $('matOpacityVal').textContent = read.opacity.toFixed(2);
  $('matGlowVal').textContent = read.glow.toFixed(1);
  const preset = read.preset;
  document.querySelectorAll('.st-swatch').forEach((btn) => {
    btn.classList.toggle('active', Boolean(preset) && btn.dataset.preset === preset);
  });
  $('studioSceneStats').textContent = statLine();
}

function statLine() {
  const s = stats();
  return `${s.objects} object${s.objects === 1 ? '' : 's'} · ${s.triangles.toLocaleString()} triangles · ${s.vertices.toLocaleString()} vertices`;
}

function renderStats() {
  const s = stats();
  $('studioStats').textContent = `${s.triangles.toLocaleString()} tris`;
  $('studioSceneStats').textContent = statLine();
}

function bindNumber(id, apply) {
  const el = $(id);
  el.addEventListener('change', () => {
    if (!primary()) return;
    apply(Number(el.value) || 0);
  });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter') el.blur(); });
}

function bindTransformInputs() {
  const pos = () => ({
    x: Number($('posX').value) || 0,
    y: Number($('posY').value) || 0,
    z: Number($('posZ').value) || 0,
  });
  const rot = () => ({
    x: Number($('rotX').value) || 0,
    y: Number($('rotY').value) || 0,
    z: Number($('rotZ').value) || 0,
  });
  const scl = () => ({
    x: Math.max(0.001, Number($('sclX').value) || 1),
    y: Math.max(0.001, Number($('sclY').value) || 1),
    z: Math.max(0.001, Number($('sclZ').value) || 1),
  });
  for (const id of ['posX', 'posY', 'posZ']) bindNumber(id, () => transformSelection({ position: pos() }));
  for (const id of ['rotX', 'rotY', 'rotZ']) bindNumber(id, () => transformSelection({ rotation: rot() }));
  for (const id of ['sclX', 'sclY', 'sclZ']) bindNumber(id, () => transformSelection({ scale: scl() }));

  $('objName').addEventListener('change', () => rename(primary(), $('objName').value));
  $('btnResetTransform').addEventListener('click', () => {
    resetTransform();
    toast('Rotation and scale reset');
  });
  $('btnGroundObject').addEventListener('click', () => {
    groundSelection();
    toast('Dropped to the floor');
  });
}

function bindMaterialInputs() {
  const apply = (key, value) => {
    for (const mesh of selected()) {
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      tuneMaterial(mat, key, value);
    }
    document.dispatchEvent(new CustomEvent('studio-material'));
    renderInspector();
  };
  const live = (el) => {
    el.addEventListener('pointerdown', () => pushHistory());
    el.addEventListener('focus', () => pushHistory());
  };
  $('matColor').addEventListener('input', (e) => apply('color', e.target.value));
  live($('matColor'));
  for (const [id, key, label, digits] of [
    ['matRough', 'roughness', 'matRoughVal', 2],
    ['matMetal', 'metalness', 'matMetalVal', 2],
    ['matOpacity', 'opacity', 'matOpacityVal', 2],
    ['matGlow', 'glow', 'matGlowVal', 1],
  ]) {
    live($(id));
    $(id).addEventListener('input', (e) => {
      const v = Number(e.target.value);
      $(label).textContent = v.toFixed(digits);
      apply(key, v);
    });
  }
}

/* ---------- Material grid / environments / shapes ---------- */

function renderMaterialGrid() {
  const host = $('studioMaterialGrid');
  host.innerHTML = MATERIAL_PRESETS.map((p) => `
    <button class="st-swatch" data-preset="${p.id}" style="--sw:${p.color}" title="${p.name}" aria-label="${p.name}"></button>
  `).join('');
  host.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!selected().length) { toast('Select a shape first'); return; }
      setPreset(btn.dataset.preset);
      toast(`${presetById(btn.dataset.preset).name} applied`);
    });
  });
}

function renderEnvs() {
  const host = $('studioEnvRow');
  host.innerHTML = ENV_IDS.map((id) => `<button class="st-env" data-env="${id}">${ENVIRONMENTS[id].label}</button>`).join('');
  host.querySelectorAll('[data-env]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyEnvironment(btn.dataset.env);
      syncEnvs();
      toast(`${ENVIRONMENTS[btn.dataset.env].label} lighting`);
    });
  });
  syncEnvs();
}

function syncEnvs() {
  document.querySelectorAll('[data-env]').forEach((btn) => btn.classList.toggle('active', btn.dataset.env === viewState.env));
}

function renderShapeTabs() {
  const host = $('shapeTabs');
  host.innerHTML = SHAPE_GROUPS.map((g) => `<button class="st-shape-tab${g.id === currentShapeGroup ? ' active' : ''}" data-group="${g.id}">${g.label}</button>`).join('');
  host.querySelectorAll('[data-group]').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentShapeGroup = btn.dataset.group;
      renderShapeTabs();
      renderShapeGrid();
    });
  });
}

function renderShapeGrid() {
  const host = $('shapeGrid');
  host.innerHTML = SHAPES.filter((s) => s.group === currentShapeGroup).map((s) => `
    <button class="st-shape" data-shape="${s.id}" title="${s.name}">
      <i data-icon="${s.icon}"></i><span>${s.name}</span>
    </button>
  `).join('');
  hydrateIcons(host);
  host.querySelectorAll('[data-shape]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mesh = addShape(btn.dataset.shape);
      closeShapes();
      toast(`${mesh.name} added`);
      frameBox(new THREE.Box3().setFromObject(mesh));
    });
  });
}

function openShapes() {
  $('shapeSheet').classList.add('open');
  $('shapeSheet').setAttribute('aria-hidden', 'false');
  $('shapeBackdrop').classList.add('open');
}
function closeShapes() {
  $('shapeSheet').classList.remove('open');
  $('shapeSheet').setAttribute('aria-hidden', 'true');
  $('shapeBackdrop').classList.remove('open');
}

/* ---------- Tabs ---------- */

function setTab(tab) {
  document.querySelectorAll('.st-tab').forEach((btn) => {
    const on = btn.dataset.tab === tab;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-selected', String(on));
  });
  document.querySelectorAll('.st-tabpane').forEach((pane) => pane.classList.toggle('active', pane.dataset.pane === tab));
}

/* ---------- Stats / chrome sync ---------- */

export function refreshAll() {
  renderTree();
  renderInspector();
  renderStats();
  syncToolButtons();
  syncHistory();
}

function syncToolButtons() {
  const mode = toolState.mode;
  document.querySelectorAll('[data-tool]').forEach((btn) => btn.classList.toggle('active', btn.dataset.tool === mode));
  document.querySelectorAll('[data-tool-btn]').forEach((btn) => btn.classList.toggle('active', btn.dataset.toolBtn === mode));
}

function syncHistory() {
  $('btnStudioUndo').disabled = !canUndo();
  $('btnStudioRedo').disabled = !canRedo();
}

/* ---------- Wiring ---------- */

function setStudioHelp(open) {
  const help = $('studioHelp');
  const card = help.querySelector('.st-modal');
  const wasOpen = help.classList.contains('open');
  help.classList.toggle('open', open);
  help.toggleAttribute('inert', !open);
  help.setAttribute('aria-hidden', String(!open));
  if (open && !wasOpen) {
    card.tabIndex = -1;
    requestAnimationFrame(() => card.focus({ preventScroll: true }));
  }
}

export function initUI() {
  hydrateIcons();
  renderMaterialGrid();
  renderEnvs();
  renderShapeTabs();
  renderShapeGrid();
  bindTransformInputs();
  bindMaterialInputs();
  onChange(() => refreshAll());
  document.addEventListener('studio-history', syncHistory);
  document.addEventListener('studio-tool', syncToolButtons);
  document.addEventListener('studio-material', () => {});
  window.addEventListener('resize', () => {
    syncPanelButtons();
    if (!mobile()) {
      $('studioScenePanel').classList.remove('open');
      $('studioInspector').classList.remove('open');
    }
  });

  // Tools
  document.querySelectorAll('[data-tool]').forEach((btn) => btn.addEventListener('click', () => setTool(btn.dataset.tool)));
  document.querySelectorAll('[data-tool-btn]').forEach((btn) => btn.addEventListener('click', () => setTool(btn.dataset.toolBtn)));

  // Panels
  $('btnToggleScene').addEventListener('click', () => togglePanel('scene'));
  $('btnToggleInspector').addEventListener('click', () => togglePanel('inspector'));
  $('btnCloseScenePanel').addEventListener('click', () => setPanelState($('studioScenePanel'), $('btnToggleScene'), false));
  $('btnCloseInspector').addEventListener('click', () => setPanelState($('studioInspector'), $('btnToggleInspector'), false));
  syncPanelButtons();

  // Shapes
  $('btnOpenShapes').addEventListener('click', openShapes);
  $('btnCloseShapes').addEventListener('click', closeShapes);
  $('shapeBackdrop').addEventListener('click', closeShapes);
  $('btnStudioImport').addEventListener('click', () => $('studioFile').click());
  $('studioFile').addEventListener('change', async (e) => {
    const count = await importFiles(e.target.files);
    e.target.value = '';
    if (count) {
      toast(`Imported ${count} object${count === 1 ? '' : 's'}`);
      frameBox(allBounds());
    }
  });

  // Inspector tabs
  document.querySelectorAll('.st-tab').forEach((btn) => btn.addEventListener('click', () => setTab(btn.dataset.tab)));

  // Object actions
  $('btnDup').addEventListener('click', () => {
    const copies = duplicateSelected();
    toast(copies.length ? `Duplicated ${copies.length}` : 'Select something to duplicate');
  });
  $('btnDel').addEventListener('click', () => {
    const n = removeSelected();
    toast(n ? `Deleted ${n} object${n === 1 ? '' : 's'}` : 'Nothing selected');
  });
  $('btnHide').addEventListener('click', () => {
    if (!selected().length) { toast('Nothing selected'); return; }
    for (const mesh of [...selected()]) toggleVisible(mesh);
  });

  // Scene tab
  $('studioSnapStep').addEventListener('change', (e) => { docState.snapStep = Number(e.target.value) || 0.25; });
  $('studioDetail').addEventListener('change', (e) => {
    setDetail(Number(e.target.value));
    toast('Resolution set — new shapes use it');
  });
  $('btnArrayLine').addEventListener('click', () => {
    const made = arraySelected(3, 'line');
    toast(made.length ? `Arrayed ${made.length} copies` : 'Select a shape to array');
  });
  $('btnArrayRing').addEventListener('click', () => {
    const made = arraySelected(6, 'ring');
    toast(made.length ? `Added ${made.length} copies` : 'Select a shape to array');
  });
  $('btnWeld').addEventListener('click', () => {
    const r = weldSelected();
    if (!r.before) { toast('Select a shape first'); return; }
    toast(`Welded: ${r.before.toLocaleString()} → ${r.after.toLocaleString()} triangles`);
  });
  $('btnReduce').addEventListener('click', async () => {
    if (!selected().length) { toast('Select a shape first'); return; }
    toast('Reducing…');
    const r = await reduceSelected(0.5);
    toast(`Reduced ${r.before.toLocaleString()} → ${r.after.toLocaleString()} triangles${r.skipped ? ` · ${r.skipped} left alone` : ''}`);
  });
  $('btnUnion').addEventListener('click', () => doBoolean('union'));
  $('btnSubtract').addEventListener('click', () => doBoolean('subtract'));
  $('btnIntersect').addEventListener('click', () => doBoolean('intersect'));
  $('btnClearScene').addEventListener('click', () => {
    if (!docState.objects.length) { toast('Scene is already empty'); return; }
    deleteAll();
    toast('Scene cleared — undo to bring it back');
  });
  for (const [id, fn] of [['btnExportGLB', exportGLB], ['btnExportOBJ', exportOBJ], ['btnExportSTL', exportSTL]]) {
    $(id).addEventListener('click', async () => {
      try {
        await fn(docState.name.replace(/\s+/g, '-').toLowerCase());
        toast('Download started');
      } catch (err) {
        console.error(err);
        toast('Export failed');
      }
    });
  }

  // Send to bench
  $('btnSendBench').addEventListener('click', async () => {
    if (!docState.objects.length) { toast('Add something first'); return; }
    const sameTabHandoff = !window.opener && new URLSearchParams(window.location.search).has('handoff');
    try {
      await sendCurrentToBench(docState.name);
      if (sameTabHandoff) {
        toast('Returning to the bench…');
        setTimeout(() => { window.location.href = new URL('index.html', window.location.href).href; }, 450);
      } else {
        toast(window.opener ? 'Sent to the bench' : 'Saved for the bench — open the bench to bring it in');
      }
    } catch (err) {
      console.error(err);
      toast(err.message || 'Could not send the model');
    }
  });

  // View controls
  $('btnViewIso').addEventListener('click', () => setView('iso'));
  $('btnViewFront').addEventListener('click', () => setView('front'));
  $('btnViewRight').addEventListener('click', () => setView('right'));
  $('btnViewTop').addEventListener('click', () => setView('top'));
  $('btnFrame').addEventListener('click', () => frameSelection());
  $('btnStudioGrid').addEventListener('click', (e) => {
    const on = !viewState.grid;
    setGridVisible(on);
    e.currentTarget.classList.toggle('active', on);
    e.currentTarget.setAttribute('aria-pressed', String(on));
  });
  $('btnStudioSnap').addEventListener('click', (e) => {
    docState.snap = !docState.snap;
    e.currentTarget.classList.toggle('active', docState.snap);
    e.currentTarget.setAttribute('aria-pressed', String(docState.snap));
    toast(docState.snap ? `Snap on · ${docState.snapStep}` : 'Snap off');
  });
  $('btnStudioWire').addEventListener('click', (e) => {
    const on = !viewState.wireframe;
    wireframeAll(on);
    e.currentTarget.classList.toggle('active', on);
    e.currentTarget.setAttribute('aria-pressed', String(on));
  });
  $('btnStudioAxes').addEventListener('click', (e) => {
    const on = !viewState.axes;
    setAxesVisible(on);
    e.currentTarget.classList.toggle('active', on);
    e.currentTarget.setAttribute('aria-pressed', String(on));
  });

  // History
  $('btnStudioUndo').addEventListener('click', () => { if (!undo()) toast('Nothing to undo'); });
  $('btnStudioRedo').addEventListener('click', () => { if (!redo()) toast('Nothing to redo'); });

  // Help
  $('btnStudioHelp').addEventListener('click', () => setStudioHelp(true));
  $('btnCloseStudioHelp').addEventListener('click', () => setStudioHelp(false));
  $('studioHelp').addEventListener('click', (e) => { if (e.target.id === 'studioHelp') setStudioHelp(false); });
  $('studioHelp').addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const card = $('studioHelp').querySelector('.st-modal');
    const items = [...$('studioHelp').querySelectorAll('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
      .filter(el => el.offsetWidth || el.offsetHeight);
    if (!items.length) { e.preventDefault(); card.focus(); return; }
    const first = items[0];
    const last = items[items.length - 1];
    if (document.activeElement === card) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  // Close
  $('btnStudioClose').addEventListener('click', () => {
    window.close();
    // A same-tab Studio (pop-up blocked or opened directly) cannot close itself, so take the user
    // back to the bench instead of leaving the button looking dead.
    setTimeout(() => { if (!window.closed) window.location.href = new URL('index.html', window.location.href).href; }, 150);
  });

  // Document name
  $('studioDocName').addEventListener('change', (e) => {
    docState.name = String(e.target.value || 'Untitled model').slice(0, 60);
    e.target.value = docState.name;
  });

  document.addEventListener('keydown', onKey);

  refreshAll();
  setTab('transform');
}

function frameSelection() {
  const sel = selected();
  if (sel.length) frameBox(new THREE.Box3().setFromObject(sel[0]), true);
  else {
    const box = allBounds();
    if (!box.isEmpty()) frameBox(box, true);
  }
}

function doBoolean(op) {
  if (selected().length < 2) { toast('Select two shapes for a boolean'); return; }
  const mesh = booleanSelection(op);
  if (mesh) toast(`${op === 'subtract' ? 'Cut' : op === 'intersect' ? 'Intersected' : 'Fused'} into one solid`);
  else toast('That boolean produced nothing');
}

function onKey(e) {
  if (typing()) {
    if (e.key === 'Escape') document.activeElement.blur();
    return;
  }
  if ($('studioHelp').classList.contains('open')) {
    if (e.key === 'Escape') { e.preventDefault(); setStudioHelp(false); }
    return;
  }
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) redo(); else undo();
    return;
  }
  if (mod && e.key.toLowerCase() === 'd') {
    e.preventDefault();
    duplicateSelected();
    return;
  }
  if (mod && e.key.toLowerCase() === 's') {
    e.preventDefault();
    $('btnSendBench').click();
    return;
  }
  switch (e.key.toLowerCase()) {
    case 'v': setTool('select'); break;
    case 'g': setTool('move'); break;
    case 'r': setTool('rotate'); break;
    case 's': setTool('scale'); break;
    case 'a': openShapes(); break;
    case 'f': frameSelection(); break;
    case 'x': case 'delete': case 'backspace': removeSelected(); break;
    case 'escape': closeShapes(); setStudioHelp(false); select(null); break;
    case '1': setView('iso'); break;
    case '2': setView('front'); break;
    case '3': setView('right'); break;
    case '4': setView('top'); break;
    default: break;
  }
}
