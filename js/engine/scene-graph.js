import { validateOptions } from './validate.js';
import * as THREE from 'three';
import { createMaterial, normalizeMatType, clampGlow, NEON_GAIN } from './materials.js';
import { ensureCSGReady } from './geometry.js';
import { negateAPI, unionAPI, subtractAPI, intersectAPI, hollowAPI, separateAPI } from './csg.js';

/** Root of every user-visible model part. */
export const modelRoot = new THREE.Group();
modelRoot.name = 'SceneRoot';

let idCounter = 1;
export const nextId = () => idCounter++;
const handleMap = new WeakMap();

export function getHandle(obj3d) {
  return obj3d ? handleMap.get(obj3d) || null : null;
}

export function unwrap(x) {
  if (!x) return null;
  if (x._obj) return x._obj;
  if (x.isObject3D) return x;
  return null;
}

export function toVec3(v, fallback = [0, 0, 0]) {
  if (v === undefined || v === null) return fallback;
  if (typeof v === 'number') return [v, v, v];
  if (Array.isArray(v)) return [v[0] ?? fallback[0], v[1] ?? fallback[1], v[2] ?? fallback[2]];
  if (v.isVector3) return [v.x, v.y, v.z];
  return fallback;
}

export function computeWorldBounds(obj) {
  const o = unwrap(obj);
  if (!o) return { min: [0,0,0], max: [0,0,0], size: [0,0,0], center: [0,0,0] };
  o.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(o);
  if (box.isEmpty()) return { min: [0,0,0], max: [0,0,0], size: [0,0,0], center: [0,0,0] };
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  return {
    min: [box.min.x, box.min.y, box.min.z],
    max: [box.max.x, box.max.y, box.max.z],
    size: [size.x, size.y, size.z],
    center: [center.x, center.y, center.z],
  };
}

export class NodeHandle {
  constructor(obj3d) {
    this._obj = obj3d;
    handleMap.set(obj3d, this);
  }
  get object() { return this._obj; }
  pos(x, y, z) {
    const [vx, vy, vz] = Array.isArray(x) ? x : [x, y ?? 0, z ?? 0];
    this._obj.position.set(vx, vy, vz);
    this._obj.updateMatrixWorld(true);
    return this;
  }
  at(x, y, z) { return this.pos(x, y, z); }
  move(dx, dy = 0, dz = 0) {
    const [vx, vy, vz] = Array.isArray(dx) ? dx : [dx, dy, dz];
    this._obj.position.x += vx;
    this._obj.position.y += vy;
    this._obj.position.z += vz;
    this._obj.updateMatrixWorld(true);
    return this;
  }
  rot(rx = 0, ry = 0, rz = 0) {
    const [x, y, z] = Array.isArray(rx) ? rx : [rx, ry, rz];
    this._obj.rotation.set(THREE.MathUtils.degToRad(x), THREE.MathUtils.degToRad(y), THREE.MathUtils.degToRad(z));
    this._obj.updateMatrixWorld(true);
    return this;
  }
  rotate(dx = 0, dy = 0, dz = 0) {
    const [x, y, z] = Array.isArray(dx) ? dx : [dx, dy, dz];
    this._obj.rotation.x += THREE.MathUtils.degToRad(x);
    this._obj.rotation.y += THREE.MathUtils.degToRad(y);
    this._obj.rotation.z += THREE.MathUtils.degToRad(z);
    this._obj.updateMatrixWorld(true);
    return this;
  }
  rotRad(rx = 0, ry = 0, rz = 0) {
    const [x, y, z] = Array.isArray(rx) ? rx : [rx, ry, rz];
    this._obj.rotation.set(x, y, z);
    this._obj.updateMatrixWorld(true);
    return this;
  }
  scale(sx, sy, sz) {
    const [x, y, z] = Array.isArray(sx) ? sx : (sy === undefined ? [sx, sx, sx] : [sx, sy, sz ?? sx]);
    this._obj.scale.set(x, y, z);
    this._obj.updateMatrixWorld(true);
    return this;
  }
  lookAt(x, y, z) {
    const [vx, vy, vz] = Array.isArray(x) ? x : [x, y, z];
    this._obj.lookAt(vx, vy, vz);
    this._obj.updateMatrixWorld(true);
    return this;
  }
  name(str) {
    this._obj.name = String(str);
    return this;
  }
  addTo(parent) {
    const p = unwrap(parent) || modelRoot;
    p.add(this._obj);
    this._obj.updateMatrixWorld(true);
    return this;
  }
  add(...children) {
    for (const c of children.flat()) {
      const o = unwrap(c);
      if (o) this._obj.add(o);
    }
    this._obj.updateMatrixWorld(true);
    return this;
  }
  bounds() { return computeWorldBounds(this._obj); }
  placeOn(target, face = 'top', offset = 0) {
    const tb = computeWorldBounds(target);
    const sb = computeWorldBounds(this._obj);
    const f = String(face || 'top').toLowerCase();
    let dx = 0, dy = 0, dz = 0;
    if (f === 'top') dy = (tb.max[1] - sb.min[1]) + offset;
    else if (f === 'bottom') dy = (tb.min[1] - sb.max[1]) - offset;
    else if (f === 'right' || f === '+x') dx = (tb.max[0] - sb.min[0]) + offset;
    else if (f === 'left' || f === '-x') dx = (tb.min[0] - sb.max[0]) - offset;
    else if (f === 'front' || f === '+z') dz = (tb.max[2] - sb.min[2]) + offset;
    else if (f === 'back' || f === '-z') dz = (tb.min[2] - sb.max[2]) - offset;
    return this.move(dx, dy, dz);
  }
  align(target, axes = 'xz', mode = 'center') {
    const tb = computeWorldBounds(target);
    const sb = computeWorldBounds(this._obj);
    const a = String(axes || 'xz').toLowerCase();
    const pick = mode === 'min' ? 'min' : (mode === 'max' ? 'max' : 'center');
    const dx = a.includes('x') ? tb[pick][0] - sb[pick][0] : 0;
    const dy = a.includes('y') ? tb[pick][1] - sb[pick][1] : 0;
    const dz = a.includes('z') ? tb[pick][2] - sb[pick][2] : 0;
    return this.move(dx, dy, dz);
  }
  /** World-space size [w, h, d] of the bounding box. */
  size() { return computeWorldBounds(this._obj).size; }
  /** World-space centre [x, y, z] of the bounding box. */
  center() { return computeWorldBounds(this._obj).center; }
  /** Lowest corner [x, y, z]. */
  min() { return computeWorldBounds(this._obj).min; }
  /** Highest corner [x, y, z]. */
  max() { return computeWorldBounds(this._obj).max; }
  /**
   * Put this part beside `target`, touching (plus optional `gap`).
   * side: 'right' (+x) | 'left' | 'above'/'top' (+y) | 'below'/'bottom' | 'front' (+z) | 'back'.
   * The other two axes are centred on the target unless align is 'min' or 'max'.
   */
  nextTo(target, side = 'right', gap = 0, align = 'center') {
    const t = computeWorldBounds(unwrap(target));
    const s = computeWorldBounds(this._obj);
    const key = { right: '+x', '+x': '+x', left: '-x', '-x': '-x', top: '+y', above: '+y', up: '+y', '+y': '+y',
      bottom: '-y', below: '-y', down: '-y', '-y': '-y', front: '+z', '+z': '+z', back: '-z', '-z': '-z' }[String(side).toLowerCase()];
    if (!key) throw new Error(`nextTo(): unknown side "${side}". Use right, left, top, bottom, front or back.`);
    const ai = { x: 0, y: 1, z: 2 }[key[1]];
    const sign = key[0] === '+' ? 1 : -1;
    const d = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      if (k === ai) d[k] = sign > 0 ? (t.max[k] - s.min[k]) + gap : (t.min[k] - s.max[k]) - gap;
      else d[k] = align === 'min' ? t.min[k] - s.min[k] : align === 'max' ? t.max[k] - s.max[k] : t.center[k] - s.center[k];
    }
    return this.move(d[0], d[1], d[2]);
  }
  /** Centre this part on `target` along the chosen axes (default xz). */
  centerOn(target, axes = 'xz') { return this.align(target, axes, 'center'); }
  /** Rest the part's lowest point exactly on y = 0 (optionally centre it on x/z). */
  onGround(centerXZ = false) {
    const b = computeWorldBounds(this._obj);
    return this.move(centerXZ ? -b.center[0] : 0, -b.min[1], centerXZ ? -b.center[2] : 0);
  }
  /** Resize to an exact world size (null keeps an axis), scaling about the current centre. */
  setSize(w = null, h = null, d = null) {
    const b = computeWorldBounds(this._obj);
    const want = [w, h, d];
    const f = want.map((v, i) => (v == null || !(b.size[i] > 1e-9)) ? 1 : Number(v) / b.size[i]);
    this._obj.scale.set(this._obj.scale.x * f[0], this._obj.scale.y * f[1], this._obj.scale.z * f[2]);
    this._obj.updateMatrixWorld(true);
    const a = computeWorldBounds(this._obj);
    return this.move(b.center[0] - a.center[0], b.center[1] - a.center[1], b.center[2] - a.center[2]);
  }
  color(hex) {
    this._obj.traverse(ch => {
      if (ch.isMesh && !ch.userData.isNegative) {
        const mats = Array.isArray(ch.material) ? ch.material : [ch.material];
        mats.forEach(m => {
          m.color?.set(hex);
          if (m.userData?.matType === 'neon') m.emissive?.set(hex);
          if (m.attenuationColor) m.attenuationColor.set(hex);
          if (m.sheenColor) m.sheenColor.set(hex).lerp(new THREE.Color('#ffffff'), 0.55);
          if (m.userData) m.userData.baseColor = '#' + new THREE.Color(hex).getHexString();
        });
      }
    });
    return this;
  }
  mat(materialName, opts = {}) {
    this._obj.traverse(ch => {
      if (ch.isMesh) {
        const curMat = Array.isArray(ch.material) ? ch.material[0] : ch.material;
        const col = opts.color ?? curMat?.userData?.baseColor ?? '#d8dee9';
        const newMat = createMaterial(materialName, col, {
          roughness: opts.roughness,
          opacity: opts.opacity ?? curMat?.userData?.opacity,
          glow: opts.glow ?? curMat?.userData?.glow,
        });
        if (ch.userData.isNegative) {
          ch.userData.savedMaterial = newMat;
        } else {
          ch.material = newMat;
        }
        ch.castShadow = normalizeMatType(materialName) !== 'neon';
      }
    });
    return this;
  }
  roughness(r) {
    this._obj.traverse(ch => {
      if (ch.isMesh) {
        const mats = Array.isArray(ch.material) ? ch.material : [ch.material];
        mats.forEach(m => {
          if ('roughness' in m) m.roughness = Number(r);
          if (m.userData) m.userData.roughness = Number(r);
        });
      }
    });
    return this;
  }
  opacity(a) {
    const val = Number(a);
    this._obj.traverse(ch => {
      if (ch.isMesh && !ch.userData.isNegative) {
        const mats = Array.isArray(ch.material) ? ch.material : [ch.material];
        mats.forEach(m => {
          m.transparent = val < 1 || m.transmission > 0;
          m.opacity = val;
          if (m.userData) m.userData.opacity = val;
        });
      }
    });
    return this;
  }
  glow(intensity) {
    const val = clampGlow(intensity);
    this._obj.traverse(ch => {
      if (ch.isMesh) {
        const mats = Array.isArray(ch.material) ? ch.material : [ch.material];
        mats.forEach(m => {
          if (m.userData?.matType === 'neon') {
            m.emissiveIntensity = val * NEON_GAIN;
            m.userData.glow = val;
          }
        });
      }
    });
    return this;
  }
  negate() { return negateAPI(this); }
  union(other, opts = {}) {
    const list = [this, ...(Array.isArray(other) ? other : [other])];
    return unionAPI(list, opts);
  }
  subtract(cutters, opts = {}) { return subtractAPI(this, cutters, opts); }
  intersect(other, opts = {}) { return intersectAPI(this, other, opts); }
  hollow(thickness = 0.08, opts = {}) { return hollowAPI(this, thickness, opts); }
  separate() { return separateAPI(this); }
  clone(opts = {}) {
    const clonedObj = deepCloneNode(this._obj);
    const parent = unwrap(opts.parent) || this._obj.parent || modelRoot;
    parent.add(clonedObj);
    const h = getHandle(clonedObj);
    if (opts.pos) h.pos(opts.pos);
    if (opts.rot) h.rot(opts.rot);
    if (opts.scale !== undefined) h.scale(opts.scale);
    if (opts.color) h.color(opts.color);
    if (opts.mat) h.mat(opts.mat);
    if (opts.name) h.name(opts.name);
    return h;
  }
  /** Hide this part/group from view (and from export). */
  hide() { this._obj.visible = false; return this; }
  show() { this._obj.visible = true; return this; }
  remove() {
    if (this._obj.parent) this._obj.parent.remove(this._obj);
    return this;
  }
}

export function deepCloneNode(src) {
  const clone = src.clone(false);
  clone.userData = { ...src.userData, id: nextId() };
  if (clone.isMesh) {
    clone.geometry = src.geometry.clone();
    clone.material = Array.isArray(src.material)
      ? src.material.map(m => { const cm = m.clone(); cm.userData = { ...m.userData }; return cm; })
      : (() => { const cm = src.material.clone(); cm.userData = { ...src.material.userData }; return cm; })();
    if (src.userData.savedMaterial) {
      clone.userData.savedMaterial = Array.isArray(src.userData.savedMaterial)
        ? src.userData.savedMaterial.map(m => m.clone())
        : src.userData.savedMaterial.clone();
    }
    // Note: cloned CSG loses stale shared source refs unless explicitly copied
    if (src.userData.csgSources) {
      clone.userData.csgSources = src.userData.csgSources.map(s => deepCloneNode(s));
    }
  }
  new NodeHandle(clone);
  for (const child of src.children) {
    clone.add(deepCloneNode(child));
  }
  return clone;
}

export function buildPart(geometry, kind, opts = {}) {
  validateOptions(kind, opts);
  const matType = normalizeMatType(opts.mat || opts.material || 'plastic');
  const mat = createMaterial(matType, opts.color ?? '#dce2ec', {
    roughness: opts.roughness,
    opacity: opts.opacity,
    glow: opts.glow,
  });
  const mesh = new THREE.Mesh(ensureCSGReady(geometry), mat);
  mesh.name = opts.name || `${kind}_${idCounter}`;
  mesh.castShadow = opts.castShadow !== undefined ? Boolean(opts.castShadow) : (matType !== 'neon');
  mesh.receiveShadow = opts.receiveShadow !== undefined ? Boolean(opts.receiveShadow) : true;
  mesh.userData = {
    id: nextId(),
    kind,
    isNegative: false,
    isCSG: false,
  };

  // Apply anchor offset in geometry space before placing at pos
  if (opts.anchor && opts.anchor !== 'center') {
    mesh.geometry.computeBoundingBox();
    const bb = mesh.geometry.boundingBox;
    const a = String(opts.anchor).toLowerCase();
    if (a === 'bottom') mesh.geometry.translate(0, -bb.min.y, 0);
    else if (a === 'top') mesh.geometry.translate(0, -bb.max.y, 0);
    else if (a === 'left') mesh.geometry.translate(-bb.min.x, 0, 0);
    else if (a === 'right') mesh.geometry.translate(-bb.max.x, 0, 0);
    else if (a === 'back') mesh.geometry.translate(0, 0, -bb.min.z);
    else if (a === 'front') mesh.geometry.translate(0, 0, -bb.max.z);
  }

  const handle = new NodeHandle(mesh);
  if (opts.pos) handle.pos(opts.pos);
  if (opts.rot) handle.rot(opts.rot);
  if (opts.scale !== undefined) handle.scale(opts.scale);
  if (opts.negate) negateAPI(handle);

  const parent = unwrap(opts.parent) || modelRoot;
  parent.add(mesh);
  mesh.updateMatrixWorld(true);
  return handle;
}

