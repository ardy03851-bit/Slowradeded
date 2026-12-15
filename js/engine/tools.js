/**
 * Extra AI-facing modeling tools layered on top of the core primitives and CSG.
 * Every tool here is pure engine code (no DOM) so it is fully unit-testable.
 */
import * as THREE from 'three';
import { orientAxis, makePipeGeometry } from './geometry.js';
import { modelRoot, unwrap, getHandle, buildPart, computeWorldBounds } from './scene-graph.js';
import { unionAPI, subtractAPI, intersectAPI, hollowAPI } from './csg.js';

const AXES = { x: 0, y: 1, z: 2 };

export const PALETTES = {
  steel:  ['#e4e8ef', '#b4bcc9', '#8a94a3', '#4d5666', '#1d222b'],
  sunset: ['#2b1b3a', '#6b2f5c', '#c4496a', '#f08a5d', '#f9d57a'],
  ocean:  ['#0b2a3d', '#12607a', '#2a9d9f', '#8fd3c8', '#e3f4ef'],
  forest: ['#16261c', '#2d5a3d', '#5c8a4f', '#a3b86c', '#e3e8c5'],
  mono:   ['#101216', '#3a3f48', '#70767f', '#b3b8bf', '#f2f4f7'],
  candy:  ['#5b5bd6', '#8f6ae0', '#e069b8', '#ff8e8e', '#ffd1a8'],
};

function triangleVolume(mesh) {
  const g = mesh.geometry;
  const pos = g.attributes.position;
  const idx = g.index;
  const n = idx ? idx.count : pos.count;
  mesh.updateWorldMatrix(true, false);
  const m = mesh.matrixWorld;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let vol = 0;
  for (let i = 0; i < n; i += 3) {
    const ia = idx ? idx.getX(i) : i, ib = idx ? idx.getX(i + 1) : i + 1, ic = idx ? idx.getX(i + 2) : i + 2;
    a.fromBufferAttribute(pos, ia).applyMatrix4(m);
    b.fromBufferAttribute(pos, ib).applyMatrix4(m);
    c.fromBufferAttribute(pos, ic).applyMatrix4(m);
    vol += a.dot(b.cross(c)) / 6;
  }
  return vol;
}

export function createExtraTools(api) {
  const asList = (x) => (Array.isArray(x) ? x : [x]).flat().filter(Boolean);

  const tools = {
    // ---------- New shapes ----------
    /** Spring / coil: pipe swept along a helix. */
    helix(o = {}) {
      const radius = o.radius ?? 0.5, pitch = o.pitch ?? 0.3, turns = Math.max(0.25, o.turns ?? 4);
      const steps = Math.max(12, Math.round(turns * 20));
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * turns * Math.PI * 2;
        pts.push([Math.cos(a) * radius, (i / steps) * turns * pitch, Math.sin(a) * radius]);
      }
      const g = makePipeGeometry(pts, o.tube ?? 0.05, steps * 2, o.radialSegments ?? 10, false);
      g.center();
      orientAxis(g, o.axis ?? 'y', 'y');
      return buildPart(g, 'Helix', o);
    },

    /** Staircase that climbs toward +Z; width runs along X. */
    stairs(o = {}) {
      const steps = Math.max(1, Math.round(o.steps ?? 6));
      const width = o.width ?? 1, rise = o.rise ?? 0.18, run = o.run ?? 0.28;
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.lineTo(steps * run, 0);
      for (let i = steps; i >= 1; i--) {
        shape.lineTo(i * run, i * rise);
        shape.lineTo((i - 1) * run, i * rise);
      }
      shape.lineTo(0, 0);
      const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
      g.rotateY(-Math.PI / 2);
      g.computeBoundingBox();
      const c = new THREE.Vector3();
      g.boundingBox.getCenter(c);
      g.translate(-c.x, -c.y, -c.z);
      return buildPart(g, 'Stairs', o);
    },

    /** N-pointed star plate. */
    star(o = {}) {
      const n = Math.max(3, Math.round(o.points ?? 5));
      const ro = o.outerRadius ?? 0.6, ri = o.innerRadius ?? ro * 0.45;
      const shape = new THREE.Shape();
      for (let i = 0; i < n * 2; i++) {
        const r = i % 2 === 0 ? ro : ri;
        const a = (i / (n * 2)) * Math.PI * 2 + Math.PI / 2;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
      }
      shape.closePath();
      const g = new THREE.ExtrudeGeometry(shape, { depth: o.depth ?? 0.15, bevelEnabled: false });
      g.center();
      orientAxis(g, o.axis ?? 'z', 'z');
      return buildPart(g, 'Star', o);
    },

    /** Platonic solids: 'tetra' | 'cube' | 'octa' | 'dodeca' | 'icosa'. */
    polyhedron(o = {}) {
      const r = o.radius ?? 0.5, d = Math.max(0, Math.min(3, o.detail ?? 0));
      const type = String(o.type || 'icosa').toLowerCase();
      const ctor = {
        tetra: THREE.TetrahedronGeometry, tetrahedron: THREE.TetrahedronGeometry,
        octa: THREE.OctahedronGeometry, octahedron: THREE.OctahedronGeometry,
        dodeca: THREE.DodecahedronGeometry, dodecahedron: THREE.DodecahedronGeometry,
        icosa: THREE.IcosahedronGeometry, icosahedron: THREE.IcosahedronGeometry,
      }[type];
      if (type === 'cube') return api.box({ ...o, size: (r * 2) / Math.sqrt(3) * Math.sqrt(2) });
      if (!ctor) throw new Error(`polyhedron(): unknown type "${o.type}". Use tetra, cube, octa, dodeca or icosa.`);
      return buildPart(new ctor(r, d), 'Polyhedron', o);
    },

    /** Hex bolt (head + shank) returned as a group, pointing along +Y. */
    bolt(o = {}) {
      const r = o.radius ?? 0.1, len = o.length ?? 0.6, hh = o.headHeight ?? r * 1.1;
      const mat = o.mat ?? 'metal', color = o.color ?? '#8f98a6';
      return api.group(o.name ?? 'Bolt', g => {
        api.prism({ sides: o.headSides ?? 6, radius: r * 1.8, height: hh, pos: [0, len / 2 + hh / 2, 0], mat, color, parent: g });
        api.cylinder({ radius: r, height: len, segments: 20, mat, color, parent: g });
      }, { pos: o.pos, rot: o.rot, scale: o.scale, parent: o.parent });
    },

    /** Thin ground slab whose top face sits on y = 0. */
    floor(o = {}) {
      const [w, d] = Array.isArray(o.size) ? o.size : [o.size ?? 10, o.size ?? 10];
      const t = o.thickness ?? 0.05;
      return api.box({ mat: 'plastic', color: '#2a2f3a', name: 'Floor', ...o, size: [w, t, d], pos: o.pos ?? [0, -t / 2, 0] });
    },

    // ---------- Solid modeling helpers ----------
    /** Fuse any number of parts / groups into one solid (negated parts are subtracted). */
    merge(parts, opts = {}) { return unionAPI(asList(parts), opts); },
    unionAll(parts, opts = {}) { return unionAPI(asList(parts), opts); },
    shell(part, t = 0.08, opts = {}) { return hollowAPI(part, t, opts); },

    /** Drill a round hole: cutHole(part, { pos:[x,y,z], radius, depth, axis }). */
    cutHole(target, o = {}) {
      const b = computeWorldBounds(target);
      const depth = o.depth ?? (Math.max(...b.size) * 2 + 0.2);
      const cutter = api.cylinder({
        radius: o.radius ?? 0.1, height: depth, axis: o.axis ?? 'y', segments: o.segments ?? 28,
        pos: o.pos ?? b.center, mat: 'metal', color: '#222833', name: 'HoleCutter',
      });
      return subtractAPI(target, cutter, { name: o.name, ...(o.opts || {}) });
    },

    /** Cut a part with a plane: slice(part, { axis:'y', at:0.5, keep:'below' | 'above' }). */
    slice(part, o = {}) {
      const axis = String(o.axis ?? 'y').toLowerCase();
      const ai = AXES[axis];
      if (ai === undefined) throw new Error("slice(): axis must be 'x', 'y' or 'z'.");
      const keep = String(o.keep ?? 'below').toLowerCase();
      const b = computeWorldBounds(part);
      const pad = 0.5;
      const size = b.size.map(s => s + pad * 2);
      const center = [...b.center];
      const at = o.at ?? b.center[ai];
      if (keep === 'below') {
        size[ai] = Math.max(0.001, at - b.min[ai] + pad);
        center[ai] = at - size[ai] / 2;
      } else {
        size[ai] = Math.max(0.001, b.max[ai] - at + pad);
        center[ai] = at + size[ai] / 2;
      }
      const blade = api.box({ size, pos: center, name: 'SliceVolume' });
      return intersectAPI(part, blade, { name: o.name });
    },

    // ---------- Layout helpers ----------
    /** Place parts end-to-end along an axis with an optional gap; other axes centered. */
    stack(parts, o = {}) {
      const list = asList(parts);
      if (!list.length) return list;
      const ai = AXES[String(o.axis ?? 'y').toLowerCase()] ?? 1;
      const gap = o.gap ?? 0;
      const first = computeWorldBounds(list[0]);
      let cursor = first.min[ai];
      for (const p of list) {
        const b = computeWorldBounds(p);
        const d = [0, 0, 0];
        d[ai] = cursor - b.min[ai];
        if (o.align !== false) for (let k = 0; k < 3; k++) if (k !== ai) d[k] = first.center[k] - b.center[k];
        p.move(d[0], d[1], d[2]);
        cursor += b.size[ai] + gap;
      }
      return list;
    },

    /** Spread parts evenly between two coordinates on an axis. */
    distribute(parts, o = {}) {
      const list = asList(parts);
      const ai = AXES[String(o.axis ?? 'x').toLowerCase()] ?? 0;
      const from = o.from ?? 0, to = o.to ?? list.length - 1;
      list.forEach((p, i) => {
        const t = list.length > 1 ? i / (list.length - 1) : 0.5;
        const target = from + (to - from) * t;
        const d = [0, 0, 0];
        d[ai] = target - computeWorldBounds(p).center[ai];
        p.move(d[0], d[1], d[2]);
      });
      return list;
    },

    /** Uniformly scale to a target size: scaleTo(part, 2) or scaleTo(part, { height: 1.8 }). */
    scaleTo(part, target) {
      const obj = unwrap(part);
      const b = computeWorldBounds(obj);
      let ratio = 1;
      if (typeof target === 'number') ratio = target / Math.max(...b.size, 1e-6);
      else if (target?.width) ratio = target.width / Math.max(b.size[0], 1e-6);
      else if (target?.height) ratio = target.height / Math.max(b.size[1], 1e-6);
      else if (target?.depth) ratio = target.depth / Math.max(b.size[2], 1e-6);
      obj.scale.multiplyScalar(ratio);
      obj.updateMatrixWorld(true);
      return getHandle(obj) || part;
    },

    /** Centre a part's bounding box on a world point (default origin) on chosen axes. */
    centerAt(part, point = [0, 0, 0], axes = 'xyz') {
      const b = computeWorldBounds(part);
      const d = [0, 0, 0];
      for (const [k, i] of Object.entries(AXES)) if (axes.includes(k)) d[i] = point[i] - b.center[i];
      part.move(d[0], d[1], d[2]);
      return part;
    },

    // ---------- Inspection ----------
    find(name) {
      const test = name instanceof RegExp ? (n) => name.test(n) : (n) => n === name;
      let hit = null;
      modelRoot.traverse(o => { if (!hit && o !== modelRoot && test(o.name || '')) hit = o; });
      return hit ? (getHandle(hit) || null) : null;
    },
    findAll(match) {
      const test = match instanceof RegExp ? (n) => match.test(n) : (n) => n.includes(String(match));
      const out = [];
      modelRoot.traverse(o => { if (o !== modelRoot && test(o.name || '')) { const h = getHandle(o); if (h) out.push(h); } });
      return out;
    },
    all() { return modelRoot.children.map(c => getHandle(c)).filter(Boolean); },
    measure(a, b) {
      const ca = computeWorldBounds(a).center, cb = computeWorldBounds(b).center;
      const delta = [cb[0] - ca[0], cb[1] - ca[1], cb[2] - ca[2]];
      return { distance: Math.hypot(...delta), delta };
    },
    volume(part) {
      let v = 0;
      unwrap(part)?.traverse(o => { if (o.isMesh && !o.userData.isNegative) v += Math.abs(triangleVolume(o)); });
      return v;
    },
    info(part) {
      const obj = unwrap(part);
      let tris = 0, meshes = 0;
      obj.traverse(o => {
        if (!o.isMesh) return;
        meshes++;
        tris += o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3;
      });
      return { name: obj.name, kind: obj.userData.kind, meshes, triangles: Math.round(tris), volume: tools.volume(part), bounds: computeWorldBounds(obj) };
    },

    // ---------- Colour & numeric helpers ----------
    gradient(a, b, n = 5) {
      return Array.from({ length: n }, (_, i) => api.mixColor(a, b, n > 1 ? i / (n - 1) : 0));
    },
    palette(name = 'steel') {
      const p = PALETTES[String(name).toLowerCase()];
      if (!p) throw new Error(`palette(): unknown palette "${name}". Try ${Object.keys(PALETTES).join(', ')}.`);
      return [...p];
    },
    snap: (v, step = 0.05) => Math.round(v / step) * step,
  };
  return tools;
}
