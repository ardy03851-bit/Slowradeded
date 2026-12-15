/** Tiny shared UI state + change notification (no framework needed). */
export const state = { selected: [] };

const subscribers = new Set();
export function onChange(fn) { subscribers.add(fn); return () => subscribers.delete(fn); }
export function notify() { subscribers.forEach(fn => fn()); }

export const lastSelected = () => state.selected[state.selected.length - 1] || null;

export function setSelection(list) {
  state.selected = list.filter(Boolean);
  notify();
}

export function toggleSelection(obj) {
  const i = state.selected.indexOf(obj);
  if (i >= 0) state.selected.splice(i, 1);
  else state.selected.push(obj);
  notify();
}
