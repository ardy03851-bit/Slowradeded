import * as THREE from 'three';
import { VALID_MATERIALS } from '../engine/materials.js';
import { getHandle, NodeHandle } from '../engine/scene-graph.js';
import { state, lastSelected } from '../state.js';
import { renderTree } from './tree.js';
import { history } from '../scene-ops.js';
import { fitShadowFrustum, updateSelectionHelper } from '../render/stage.js';

const inspectorBody = document.getElementById('inspectorBody');

export function renderInspector() {
  const obj = lastSelected();
  if (!obj) {
    inspectorBody.innerHTML = '<div class="empty-state">Tap any part in the viewport or hierarchy to inspect its transform, material, and solid modeling state.</div>';
    return;
  }

  const rx = THREE.MathUtils.radToDeg(obj.rotation.x);
  const ry = THREE.MathUtils.radToDeg(obj.rotation.y);
  const rz = THREE.MathUtils.radToDeg(obj.rotation.z);
  const mat = obj.isMesh ? (Array.isArray(obj.material) ? obj.material[0] : obj.material) : null;
  const matType = mat?.userData?.matType || 'plastic';
  const colorHex = mat?.userData?.baseColor || '#dce2ec';
  const rough = mat?.userData?.roughness ?? 0.32;
  const glow = mat?.userData?.glow ?? 1.4;

  inspectorBody.innerHTML = `
    <div class="prop-section">
      <div class="prop-title">Identity</div>
      <input class="text-input" id="inpName" value="${(obj.name || '').replace(/"/g, '&quot;')}" style="width:100%" />
      <div style="margin-top:6px;font-size:11px;color:var(--text-muted);font-family:var(--font-mono)">
        ${obj.userData.kind || obj.type}${state.selected.length > 1 ? ` · ${state.selected.length} selected` : ''}
      </div>
    </div>

    <div class="prop-section">
      <div class="prop-title">Position</div>
      <div class="vec3-row">
        <label class="num-field"><span>X</span><input type="number" step="0.1" id="posX" value="${obj.position.x.toFixed(2)}"/></label>
        <label class="num-field"><span>Y</span><input type="number" step="0.1" id="posY" value="${obj.position.y.toFixed(2)}"/></label>
        <label class="num-field"><span>Z</span><input type="number" step="0.1" id="posZ" value="${obj.position.z.toFixed(2)}"/></label>
      </div>
      <div class="prop-title" style="margin-top:10px">Rotation (deg)</div>
      <div class="vec3-row">
        <label class="num-field"><span>X</span><input type="number" step="5" id="rotX" value="${rx.toFixed(1)}"/></label>
        <label class="num-field"><span>Y</span><input type="number" step="5" id="rotY" value="${ry.toFixed(1)}"/></label>
        <label class="num-field"><span>Z</span><input type="number" step="5" id="rotZ" value="${rz.toFixed(1)}"/></label>
      </div>
      <div class="prop-title" style="margin-top:10px">Scale</div>
      <div class="vec3-row">
        <label class="num-field"><span>X</span><input type="number" step="0.1" id="sclX" value="${obj.scale.x.toFixed(2)}"/></label>
        <label class="num-field"><span>Y</span><input type="number" step="0.1" id="sclY" value="${obj.scale.y.toFixed(2)}"/></label>
        <label class="num-field"><span>Z</span><input type="number" step="0.1" id="sclZ" value="${obj.scale.z.toFixed(2)}"/></label>
      </div>
    </div>

    ${obj.isMesh ? `
    <div class="prop-section">
      <div class="prop-title">Non-Textured Material</div>
      <div class="mat-grid" id="matButtons">
        ${VALID_MATERIALS.map(m => `<button class="mat-btn ${m === matType ? 'active' : ''}" data-mat="${m}">${m[0].toUpperCase() + m.slice(1)}</button>`).join('')}
      </div>
      <div class="prop-title" style="margin-top:12px">Color</div>
      <div class="color-row">
        <input type="color" id="inpColor" value="${colorHex}" />
        <input type="text" class="text-input" id="inpColorHex" value="${colorHex}" />
      </div>
      ${matType === 'neon' ? `
        <div class="range-row">
          <label>Glow</label>
          <input type="range" id="inpGlow" min="0.2" max="4" step="0.1" value="${glow}" />
          <span class="range-val" id="valGlow">${glow.toFixed(1)}</span>
        </div>
      ` : `
        <div class="range-row">
          <label>Roughness</label>
          <input type="range" id="inpRough" min="0.02" max="1.0" step="0.02" value="${rough}" />
          <span class="range-val" id="valRough">${rough.toFixed(2)}</span>
        </div>
      `}
    </div>` : ''}
  `;

  // Wire bindings
  const bindNum = (id, fn) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('change', () => {
      const v = parseFloat(el.value);
      if (!Number.isNaN(v)) { history.push(); fn(v); obj.updateMatrixWorld(true); updateSelectionHelper(); fitShadowFrustum(); }
    });
  };
  document.getElementById('inpName')?.addEventListener('change', e => { history.push(); obj.name = e.target.value; renderTree(); });
  bindNum('posX', v => obj.position.x = v);
  bindNum('posY', v => obj.position.y = v);
  bindNum('posZ', v => obj.position.z = v);
  bindNum('rotX', v => obj.rotation.x = THREE.MathUtils.degToRad(v));
  bindNum('rotY', v => obj.rotation.y = THREE.MathUtils.degToRad(v));
  bindNum('rotZ', v => obj.rotation.z = THREE.MathUtils.degToRad(v));
  bindNum('sclX', v => obj.scale.x = Math.max(0.001, v));
  bindNum('sclY', v => obj.scale.y = Math.max(0.001, v));
  bindNum('sclZ', v => obj.scale.z = Math.max(0.001, v));

  document.querySelectorAll('#matButtons .mat-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      history.push();
      const h = getHandle(obj) || new NodeHandle(obj);
      h.mat(btn.dataset.mat);
      renderInspector();
      renderTree();
    });
  });

  const applyColor = (hex) => {
    if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return;
    history.push(true);
    const h = getHandle(obj) || new NodeHandle(obj);
    h.color(hex);
    renderTree();
  };
  document.getElementById('inpColor')?.addEventListener('input', e => {
    document.getElementById('inpColorHex').value = e.target.value;
    applyColor(e.target.value);
  });
  document.getElementById('inpColorHex')?.addEventListener('change', e => {
    const v = e.target.value.startsWith('#') ? e.target.value : '#' + e.target.value;
    if (/^#[0-9a-fA-F]{6}$/.test(v)) {
      document.getElementById('inpColor').value = v;
      applyColor(v);
    }
  });
  document.getElementById('inpRough')?.addEventListener('input', e => {
    const v = parseFloat(e.target.value);
    history.push(true);
    document.getElementById('valRough').textContent = v.toFixed(2);
    (getHandle(obj) || new NodeHandle(obj)).roughness(v);
  });
  document.getElementById('inpGlow')?.addEventListener('input', e => {
    const v = parseFloat(e.target.value);
    document.getElementById('valGlow').textContent = v.toFixed(1);
    (getHandle(obj) || new NodeHandle(obj)).glow(v);
  });
}

