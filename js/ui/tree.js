import { modelRoot } from '../engine/scene-graph.js';
import { state, setSelection, toggleSelection } from '../state.js';
import { icon, ICON_NAMES } from './icons.js';
import { history } from '../scene-ops.js';

const treeList = document.getElementById('treeList');
const filterInput = document.getElementById('treeFilter');
const countEl = document.getElementById('treeCount');

const collapsed = new WeakSet();
let filter = '';

const KIND_ICON = {
  Box: 'box', RoundBox: 'roundBox', Wedge: 'wedge', CornerWedge: 'wedge', Sphere: 'sphere', Dome: 'dome',
  Cylinder: 'cylinder', Cone: 'cone', Capsule: 'capsule', Torus: 'torus', Ring: 'ring', Prism: 'prism',
  Pyramid: 'pyramid', Arch: 'arch', Extrude: 'extrude', Lathe: 'lathe', Pipe: 'pipe', Loft: 'pipe',
  Gear: 'gear', Star: 'star', Stairs: 'stairs', Helix: 'helix', Polyhedron: 'polyhedron', Truss: 'grid',
  Group: 'group', Union: 'union', Subtract: 'subtract', Intersect: 'intersect', Hollow: 'hollow', Sculpt: 'sculpt',
};
const MAT_ICON = { neon: 'neon', metal: 'metal', glass: 'glass', plastic: 'plastic', brushed: 'brushed', rubber: 'rubber', fabric: 'fabric', pearl: 'pearl', frosted: 'frosted' };

const matOf = (obj) => (Array.isArray(obj.material) ? obj.material[0] : obj.material);

export function kindIconName(obj) {
  if (obj.userData?.isNegative) return 'negative';
  const op = obj.userData?.csgOp;
  const name = KIND_ICON[op] || KIND_ICON[obj.userData?.kind] || (obj.isMesh ? 'box' : 'group');
  return ICON_NAMES.includes(name) ? name : 'box';
}

function matches(obj, q) {
  const hay = `${obj.name || ''} ${obj.userData?.kind || ''} ${matOf(obj)?.userData?.matType || ''}`.toLowerCase();
  return hay.includes(q);
}
function subtreeMatches(obj, q) {
  if (matches(obj, q)) return true;
  return obj.children.some(c => subtreeMatches(c, q));
}
function countAll(root) {
  let n = 0;
  root.traverse(o => { if (o.isMesh) n++; });
  return n;
}

function badge(cls, iconName, text) {
  const b = document.createElement('span');
  b.className = `tree-badge ${cls}`;
  b.innerHTML = iconName ? icon(iconName) : '';
  b.insertAdjacentText('beforeend', text);
  return b;
}

export function renderTree() {
  treeList.innerHTML = '';
  const total = countAll(modelRoot);
  countEl.textContent = total ? `${total} part${total === 1 ? '' : 's'}` : '';
  if (!modelRoot.children.length) {
    treeList.innerHTML = '<div class="empty-state">Scene is empty.<br/>Run a script in the Command Bar or tap + to add a part.</div>';
    return;
  }
  const q = filter.trim().toLowerCase();
  let shown = 0;

  const buildItem = (obj, depth) => {
    if (q && !subtreeMatches(obj, q)) return;
    shown++;
    const isGroup = !obj.isMesh;
    const hasKids = obj.children.length > 0;
    const isCollapsed = !q && collapsed.has(obj);
    const neg = !!obj.userData?.isNegative;

    const row = document.createElement('div');
    row.className = 'tree-item' + (state.selected.includes(obj) ? ' selected' : '') + (obj.visible ? '' : ' hidden-node') + (neg ? ' neg-node' : '');
    row.style.paddingLeft = `${4 + depth * 14}px`;
    row.setAttribute('role', 'treeitem');
    row.setAttribute('aria-selected', String(state.selected.includes(obj)));

    const chev = document.createElement('button');
    chev.className = 'tree-chev' + (hasKids ? (isCollapsed ? '' : ' open') : ' leaf');
    chev.innerHTML = icon('chevron');
    chev.setAttribute('aria-label', isCollapsed ? 'Expand' : 'Collapse');
    chev.addEventListener('click', (e) => {
      e.stopPropagation();
      if (collapsed.has(obj)) collapsed.delete(obj); else collapsed.add(obj);
      renderTree();
    });
    row.appendChild(chev);

    const kind = document.createElement('span');
    kind.className = 'tree-kind';
    kind.innerHTML = icon(kindIconName(obj));
    row.appendChild(kind);

    if (obj.isMesh) {
      const sw = document.createElement('span');
      sw.className = 'tree-swatch';
      sw.style.background = neg ? '#ff4757' : (matOf(obj)?.userData?.baseColor || '#94a3b8');
      row.appendChild(sw);
    }

    const nameEl = document.createElement('span');
    nameEl.className = 'tree-name';
    nameEl.textContent = obj.name || obj.userData?.kind || 'Node';
    row.appendChild(nameEl);

    if (neg) row.appendChild(badge('neg', 'negative', 'Cutter'));
    else if (obj.userData?.isCSG) row.appendChild(badge('csg', kindIconName(obj), obj.userData.csgOp || 'CSG'));
    else if (obj.isMesh) {
      const t = matOf(obj)?.userData?.matType || 'plastic';
      row.appendChild(badge(`mat-${t}`, MAT_ICON[t], t));
    } else if (isGroup) {
      const meta = document.createElement('span');
      meta.className = 'tree-meta';
      meta.textContent = String(countAll(obj));
      meta.title = 'Parts in this group';
      row.appendChild(meta);
    }

    const eye = document.createElement('button');
    eye.className = 'tree-eye';
    eye.innerHTML = icon(obj.visible ? 'eye' : 'eyeOff');
    eye.setAttribute('aria-label', obj.visible ? 'Hide' : 'Show');
    eye.setAttribute('aria-pressed', String(!obj.visible));
    eye.addEventListener('click', (e) => {
      e.stopPropagation();
      history.push();
      obj.visible = !obj.visible;
      renderTree();
    });
    row.appendChild(eye);

    // Click selects; Shift/Ctrl/Cmd or double-click toggles multi-select (touch friendly).
    row.addEventListener('click', (e) => {
      if (e.shiftKey || e.metaKey || e.ctrlKey) toggleSelection(obj);
      else setSelection([obj]);
    });
    row.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      toggleSelection(obj);
    });

    treeList.appendChild(row);
    if (!isCollapsed) for (const ch of obj.children) buildItem(ch, depth + 1);
  };

  for (const ch of modelRoot.children) buildItem(ch, 0);
  if (q) countEl.textContent = `${shown} of ${total}`;
  if (q && !shown) treeList.innerHTML = '<div class="empty-state">No parts match this filter.</div>';
}

filterInput?.addEventListener('input', () => { filter = filterInput.value; renderTree(); });
