// Model panel: whole-model resize plus the optimisation controls.
import { modelRoot } from '../engine/scene-graph.js';
import { modelSize, resizeModel, resetModelScale, formatSize } from '../engine/resize.js';
import { optimiseState, setOptimise } from '../engine/optimise.js';
import { refreshAll } from '../scene-ops.js';
import { requestRender } from '../render/stage.js';
import { showToast } from './toast.js';

const $ = (id) => document.getElementById(id);
const round = (v) => Math.round(v * 1000) / 1000;

/** Refresh the readout and inputs from the live model. */
export function syncModelPanel() {
  const size = modelSize(modelRoot);
  const now = $('modelSizeNow');
  if (!now) return;
  now.textContent = size.x ? formatSize(size) : 'empty scene';
  for (const [axis, id] of [['x', 'modelSizeX'], ['y', 'modelSizeY'], ['z', 'modelSizeZ']]) {
    const el = $(id);
    if (el && document.activeElement !== el) el.value = size.x ? round(size[axis]) : '';
  }
  const sw = $('autoOptimiseSwitch');
  if (sw) sw.checked = optimiseState.enabled;
}

function applySize() {
  const lock = $('modelSizeLock').checked;
  const current = modelSize(modelRoot);
  if (!current.x) { showToast('Nothing to resize — the scene is empty'); return; }
  const typed = { x: Number($('modelSizeX').value), y: Number($('modelSizeY').value), z: Number($('modelSizeZ').value) };
  const valid = (v) => Number.isFinite(v) && v > 0;

  let result = null;
  if (lock) {
    // Whichever field the user edited drives a single uniform factor.
    const changed = ['x', 'y', 'z'].find(a => valid(typed[a]) && Math.abs(typed[a] - current[a]) > 1e-6);
    if (!changed) { showToast('Enter a size first'); return; }
    const k = typed[changed] / current[changed];
    result = resizeModel({ x: current.x * k, y: current.y * k, z: current.z * k }, modelRoot);
  } else {
    if (!valid(typed.x) && !valid(typed.y) && !valid(typed.z)) { showToast('Enter at least one size'); return; }
    result = resizeModel(typed, modelRoot);
  }
  if (!result) { showToast('That size is not valid'); return; }
  refreshAll();
  requestRender();
  syncModelPanel();
  showToast(`Model resized to ${formatSize(result.after)}`);
}

export function initModelPanel() {
  syncModelPanel();

  $('btnModelApply').addEventListener('click', applySize);
  $('btnModelReset').addEventListener('click', () => {
    const size = resetModelScale(modelRoot);
    refreshAll();
    requestRender();
    syncModelPanel();
    showToast(`Scale reset — model is ${formatSize(size)}`);
  });
  for (const id of ['modelSizeX', 'modelSizeY', 'modelSizeZ']) {
    $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); applySize(); } });
  }
  // With proportions locked, editing one field previews the matching size in the other two.
  for (const [axis, id] of [['x', 'modelSizeX'], ['y', 'modelSizeY'], ['z', 'modelSizeZ']]) {
    $(id).addEventListener('input', () => {
      if (!$('modelSizeLock').checked) return;
      const cur = modelSize(modelRoot);
      const v = Number($(id).value);
      if (!cur[axis] || !Number.isFinite(v) || v <= 0) return;
      const k = v / cur[axis];
      for (const [a, other] of [['x', 'modelSizeX'], ['y', 'modelSizeY'], ['z', 'modelSizeZ']]) {
        if (other !== id) $(other).value = round(cur[a] * k);
      }
    });
  }

  $('autoOptimiseSwitch').addEventListener('change', (e) => {
    const on = setOptimise(e.target.checked);
    showToast(on ? 'Auto-optimise on — models stay identical, just lighter' : 'Auto-optimise off — new builds keep raw geometry');
  });

  // Re-read the model whenever the panel is opened, so the numbers always match the scene.
  $('dockModel').addEventListener('click', () => requestAnimationFrame(syncModelPanel));
}
