import { modelRoot } from '../engine/scene-graph.js';
import { state, setSelection, toggleSelection } from '../state.js';
import { icon } from './icons.js';

const treeList = document.getElementById('treeList');

export function renderTree() {
  treeList.innerHTML = '';
  if (!modelRoot.children.length) {
    treeList.innerHTML = '<div class="empty-state">Scene is empty.<br/>Run a script in the Command Bar or tap + to add a part.</div>';
    return;
  }
  const buildItem = (obj, depth) => {
    const row = document.createElement('div');
    row.className = 'tree-item' + (state.selected.includes(obj) ? ' selected' : '');
    row.style.paddingLeft = `${10 + depth * 14}px`;

    if (obj.isMesh) {
      const m = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      const sw = document.createElement('span');
      sw.className = 'tree-swatch';
      sw.style.background = obj.userData.isNegative ? '#ff4757' : (m?.userData?.baseColor || '#94a3b8');
      row.appendChild(sw);
    } else {
      const folder = document.createElement('span');
      folder.className = 'tree-folder';
      folder.innerHTML = icon('folder');
      row.appendChild(folder);
    }

    const nameEl = document.createElement('span');
    nameEl.className = 'tree-name';
    nameEl.textContent = obj.name || obj.userData.kind || 'Node';
    row.appendChild(nameEl);

    if (obj.userData.isNegative) {
      const b = document.createElement('span');
      b.className = 'tree-badge neg';
      b.textContent = 'NEG';
      row.appendChild(b);
    } else if (obj.userData.isCSG) {
      const b = document.createElement('span');
      b.className = 'tree-badge csg';
      b.textContent = obj.userData.csgOp || 'CSG';
      row.appendChild(b);
    } else if (obj.isMesh) {
      const m = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      const b = document.createElement('span');
      b.className = 'tree-badge';
      b.textContent = m?.userData?.matType || 'part';
      row.appendChild(b);
    }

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
    for (const ch of obj.children) buildItem(ch, depth + 1);
  };

  for (const ch of modelRoot.children) buildItem(ch, 0);
}

