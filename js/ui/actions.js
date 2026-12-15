import { getHandle, NodeHandle, unwrap, computeWorldBounds } from '../engine/scene-graph.js';
import { unionAPI, subtractAPI, intersectAPI, hollowAPI, separateAPI, negateAPI, unnegateNode } from '../engine/csg.js';
import { state, lastSelected, setSelection } from '../state.js';
import { refreshAll, deleteNodes, history } from '../scene-ops.js';
import { frameObject } from '../render/stage.js';
import { getApi } from '../runner.js';
import { showToast } from './toast.js';

const handleOf = (o) => getHandle(o) || new NodeHandle(o);

/** Shapes offered by the "Add part" menu: [api function, label, icon, options]. */
export const SHAPE_MENU = [
  ['box', 'Block', 'box', { size: 0.8 }],
  ['roundBox', 'Round', 'roundBox', { size: 0.8, radius: 0.08 }],
  ['sphere', 'Sphere', 'sphere', { radius: 0.45 }],
  ['cylinder', 'Cylinder', 'cylinder', { radius: 0.4, height: 0.8 }],
  ['cone', 'Cone', 'cone', { radius: 0.45, height: 0.8 }],
  ['capsule', 'Capsule', 'capsule', { radius: 0.25, height: 1 }],
  ['torus', 'Torus', 'torus', { radius: 0.4, tube: 0.12, axis: 'y' }],
  ['wedge', 'Wedge', 'wedge', { size: 0.8 }],
  ['prism', 'Prism', 'prism', { sides: 6, radius: 0.45, height: 0.8 }],
  ['gear', 'Gear', 'gear', { axis: 'y' }],
  ['star', 'Star', 'star', { axis: 'y' }],
  ['stairs', 'Stairs', 'stairs', {}],
  ['helix', 'Spring', 'helix', {}],
  ['polyhedron', 'Polyhedron', 'polyhedron', { type: 'icosa', radius: 0.5 }],
  ['pyramid', 'Pyramid', 'pyramid', { sides: 4, radius: 0.6, height: 0.9 }],
  ['dome', 'Dome', 'dome', { radius: 0.5 }],
  ['ring', 'Ring', 'ring', { outerRadius: 0.5, innerRadius: 0.35, height: 0.2 }],
  ['arch', 'Arch', 'arch', { width: 1.6, height: 1.3, depth: 0.4, thickness: 0.3 }],
  ['bolt', 'Bolt', 'bolt', {}],
  ['frame', 'Frame', 'frameShape', { size: [1, 0.8] }],
  ['bracket', 'Bracket', 'bracket', {}],
  ['arrow', 'Arrow', 'arrow', {}],
  ['cross', 'Cross', 'cross', {}],
  ['wheel', 'Wheel', 'wheel', {}],
  ['spiralStairs', 'Spiral', 'spiralStairs', {}],
  ['floor', 'Floor', 'floor', {}],
];

export function addShape(fn) {
  const entry = SHAPE_MENU.find(s => s[0] === fn);
  if (!entry) return;
  history.push();
  const part = getApi()[fn]({ ...entry[3], anchor: 'bottom', pos: [0, 0, 0], name: entry[1] });
  setSelection([part._obj]);
  refreshAll();
  frameObject(part._obj);
}

function guard(fn) {
  try { fn(); } catch (err) { console.error(err); showToast(err.message || 'Operation failed'); }
}

export const actions = {
  union() {
    if (state.selected.length < 2) return showToast('Select 2 or more parts (Shift-click, or double-tap in the hierarchy)');
    guard(() => { history.push(); const r = unionAPI([...state.selected]); state.selected = [r._obj]; refreshAll(); showToast('Union created'); });
  },
  subtract() {
    if (state.selected.length < 2) return showToast('Select a base part first, then the parts to cut from it');
    const [base, ...cutters] = state.selected;
    guard(() => { history.push(); const r = subtractAPI(base, cutters); state.selected = [r._obj]; refreshAll(); showToast('Subtraction created'); });
  },
  intersect() {
    if (state.selected.length !== 2) return showToast('Select exactly 2 parts to intersect');
    guard(() => { history.push(); const r = intersectAPI(state.selected[0], state.selected[1]); state.selected = [r._obj]; refreshAll(); showToast('Intersection created'); });
  },
  negate() {
    if (!state.selected.length) return showToast('Select part(s) to turn into cutters');
    history.push();
    for (const o of state.selected) o.userData.isNegative ? unnegateNode(o) : negateAPI(handleOf(o));
    refreshAll();
  },
  separate() {
    const obj = lastSelected();
    if (!obj?.userData.isCSG) return showToast('Select a union, subtraction or intersection first');
    guard(() => { history.push(); const parts = separateAPI(obj); state.selected = parts.map(p => p._obj); refreshAll(); showToast(`Separated into ${parts.length} parts`); });
  },
  hollow() {
    const obj = lastSelected();
    if (!obj) return showToast('Select a part to hollow out');
    const b = computeWorldBounds(obj);
    const wall = Math.max(0.01, Math.min(...b.size.filter(s => s > 0.001)) * 0.12);
    guard(() => { history.push(); const r = hollowAPI(obj, wall, { open: 'top' }); state.selected = [r._obj]; refreshAll(); showToast('Hollowed with open top'); });
  },
  duplicate() {
    if (!state.selected.length) return showToast('Select a part to duplicate');
    history.push();
    const copies = state.selected.map(o => {
      const h = handleOf(o).clone();
      h.move(0.3, 0, 0.3);
      return h._obj;
    });
    state.selected = copies;
    refreshAll();
  },
  mirror() {
    const obj = lastSelected();
    if (!obj) return showToast('Select a part to mirror');
    guard(() => { history.push(); const m = getApi().mirror(handleOf(obj), 'x'); state.selected = [unwrap(m)]; refreshAll(); });
  },
  ground() {
    if (!state.selected.length) return showToast('Select a part to drop onto the floor');
    history.push();
    state.selected.forEach(o => getApi().ground(handleOf(o), 0));
    refreshAll();
  },
  remove() {
    if (!state.selected.length) return;
    deleteNodes(state.selected);
  },
};

