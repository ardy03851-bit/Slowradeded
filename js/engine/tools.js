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

    /** Flat picture-frame: rectangle with a rectangular opening. size [w,h], border = rim width, depth = thickness. */
    frame(o = {}) {
      const [w, h] = Array.isArray(o.size) ? o.size : [o.size ?? 1, o.size ?? 1];
      const b = Math.min(o.border ?? Math.min(w, h) * 0.12, Math.min(w, h) / 2 - 0.01);
      return api.extrude({ name: 'Frame', ...o, size: undefined, depth: o.depth ?? 0.08,
        points: [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]],
        holes: [[[-w / 2 + b, -h / 2 + b], [w / 2 - b, -h / 2 + b], [w / 2 - b, h / 2 - b], [-w / 2 + b, h / 2 - b]]] });
    },

    /** L-shaped bracket. size [width(x), height(y), depth(z)], thickness of both legs. */
    bracket(o = {}) {
      const [w, h, d] = Array.isArray(o.size) ? o.size : [o.size ?? 0.6, o.size ?? 0.6, 0.2];
      const t = Math.min(o.thickness ?? 0.08, w - 0.01, h - 0.01);
      const x = w / 2, y = h / 2;
      return api.extrude({ name: 'Bracket', mat: 'brushed', ...o, size: undefined, depth: d,
        points: [[-x, -y], [x, -y], [x, -y + t], [-x + t, -y + t], [-x + t, y], [-x, y]] });
    },

    /** Flat arrow pointing +X. length, width (shaft), headLength, headWidth, depth. */
    arrow(o = {}) {
      const L = o.length ?? 1, sw = (o.width ?? 0.2) / 2, hl = Math.min(o.headLength ?? L * 0.4, L * 0.95), hw = (o.headWidth ?? (o.width ?? 0.2) * 2.2) / 2;
      const x0 = -L / 2, xh = L / 2 - hl;
      return api.extrude({ name: 'Arrow', ...o, depth: o.depth ?? 0.1,
        points: [[x0, -sw], [xh, -sw], [xh, -hw], [L / 2, 0], [xh, hw], [xh, sw], [x0, sw]] });
    },

    /** Plus / cross sign in the XY plane. size = overall span, arm = arm thickness. */
    cross(o = {}) {
      const s2 = (o.size ?? 1) / 2, a = Math.min(o.arm ?? (o.size ?? 1) * 0.3, s2 * 2 - 0.01) / 2;
      return api.extrude({ name: 'Cross', ...o, size: undefined, depth: o.depth ?? 0.15,
        points: [[-a, -s2], [a, -s2], [a, -a], [s2, -a], [s2, a], [a, a], [a, s2], [-a, s2], [-a, a], [-s2, a], [-s2, -a], [-a, -a]] });
    },

    /** Wheel group: rubber tyre, brushed rim, hub and spokes. axis = axle direction (default 'x'). */
    wheel(o = {}) {
      const R = o.radius ?? 0.4, W = o.width ?? R * 0.55, rimR = o.rimRadius ?? R * 0.62;
      const spokes = Math.max(0, Math.round(o.spokes ?? 5)), ax = String(o.axis ?? 'x').toLowerCase();
      const rimColor = o.rimColor ?? o.color ?? '#aab2bf';
      return api.group(o.name ?? 'Wheel', g => {
        api.ring({ outerRadius: R, innerRadius: rimR * 0.96, height: W, axis: ax, mat: 'rubber', color: o.tireColor ?? '#1c1f26', name: 'Tyre', parent: g });
        api.ring({ outerRadius: rimR, innerRadius: rimR * 0.86, height: W * 0.9, axis: ax, mat: 'brushed', color: rimColor, name: 'Rim', parent: g });
        api.cylinder({ radius: rimR * 0.2, height: W * 0.8, axis: ax, mat: 'metal', color: rimColor, name: 'Hub', parent: g });
        const map = { x: (c, s2) => [0, c, s2], y: (c, s2) => [c, 0, s2], z: (c, s2) => [c, s2, 0] };
        const to = map[ax] || map.x;
        for (let i = 0; i < spokes; i++) {
          const a = (i / spokes) * Math.PI * 2;
          api.connect(to(0, 0), to(Math.cos(a) * rimR * 0.9, Math.sin(a) * rimR * 0.9), { radius: rimR * 0.045, mat: 'brushed', color: rimColor, name: 'Spoke', parent: g });
        }
      }, { pos: o.pos, rot: o.rot, scale: o.scale, parent: o.parent });
    },

    /** Spiral staircase around a centre column. steps, radius, rise (per step), angle (deg per step). */
    spiralStairs(o = {}) {
      const n = Math.max(2, Math.round(o.steps ?? 12)), R = o.radius ?? 1, rise = o.rise ?? 0.2, ang = o.angle ?? 30;
      const t = o.thickness ?? 0.06, col = o.color ?? '#8c94a3', cr = o.columnRadius ?? 0.1;
      const len = R - cr, tw = Math.max(0.05, 2 * Math.PI * R * (ang / 360) * 1.05);
      return api.group(o.name ?? 'Spiral Stairs', g => {
        api.cylinder({ radius: cr, height: n * rise + t, pos: [0, (n * rise) / 2, 0], mat: 'brushed', color: o.columnColor ?? '#6f7886', name: 'Column', parent: g });
        for (let i = 0; i < n; i++) {
          const a = (i * ang * Math.PI) / 180, mid = cr + len / 2;
          api.box({ size: [len, t, tw], pos: [Math.cos(a) * mid, (i + 1) * rise - t / 2, -Math.sin(a) * mid], rot: [0, ang * i, 0], mat: o.mat ?? 'plastic', color: col, name: 'Tread', parent: g });
        }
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

    // ---------- Placement ----------
    /**
     * One call for the three things AIs get wrong most: sitting a part on another, putting it
     * beside another, and tucking it inside another.
     *   place(part, { on: base })                       // rests on top of base, centred
     *   place(part, { on: base, face: 'front' })        // against a face of base
     *   place(part, { nextTo: other, side: 'right', gap: 0.05 })
     *   place(part, { inside: box, align: 'bottom' })   // centred in box (optionally at its bottom/top)
     *   place(part, { ground: true })                   // lowest point on y = 0
     *   place(part, { at: [x, y, z], anchor: 'bottom' })// bounding-box anchor at a world point
     * Extra keys: offset [x,y,z] (added last), gap, center (false keeps the original x/z when using `on`).
     */
    place(part, o = {}) {
      const h = getHandle(unwrap(part)) || part;
      const off = o.offset || [0, 0, 0];
      if (o.on) {
        const tgt = unwrap(o.on);
        const face = o.face || 'top';
        if (o.center !== false) {
          const ax = ['top', 'bottom'].includes(String(face).toLowerCase()) ? 'xz' : ['left', 'right', '+x', '-x'].includes(String(face).toLowerCase()) ? 'yz' : 'xy';
          h.align(tgt, ax, 'center');
        }
        h.placeOn(tgt, face, o.gap ?? 0);
      } else if (o.nextTo) {
        h.nextTo(o.nextTo, o.side || 'right', o.gap ?? 0, o.align || 'center');
      } else if (o.inside) {
        const t = computeWorldBounds(unwrap(o.inside));
        const s = computeWorldBounds(unwrap(part));
        const d = [t.center[0] - s.center[0], t.center[1] - s.center[1], t.center[2] - s.center[2]];
        const al = String(o.align || 'center').toLowerCase();
        if (al === 'bottom') d[1] = t.min[1] - s.min[1] + (o.gap ?? 0);
        else if (al === 'top') d[1] = t.max[1] - s.max[1] - (o.gap ?? 0);
        h.move(d[0], d[1], d[2]);
      } else if (o.at) {
        const s = computeWorldBounds(unwrap(part));
        const a = String(o.anchor || 'center').toLowerCase();
        const ref = [...s.center];
        if (a === 'bottom') ref[1] = s.min[1]; else if (a === 'top') ref[1] = s.max[1];
        else if (a === 'left') ref[0] = s.min[0]; else if (a === 'right') ref[0] = s.max[0];
        else if (a === 'back') ref[2] = s.min[2]; else if (a === 'front') ref[2] = s.max[2];
        h.move(o.at[0] - ref[0], o.at[1] - ref[1], o.at[2] - ref[2]);
      }
      if (o.ground) h.onGround(false);
      if (off[0] || off[1] || off[2]) h.move(off[0], off[1], off[2]);
      return h;
    },

    /** Drop every top-level part (or the given list) so the lowest point rests on y = 0, keeping relative positions. */
    groundAll(parts) {
      const list = parts ? asList(parts) : tools.all();
      let low = Infinity;
      for (const p of list) low = Math.min(low, computeWorldBounds(p).min[1]);
      if (!Number.isFinite(low)) return list;
      for (const p of list) p.move(0, -low, 0);
      return list;
    },

    /** Bounding box of a part or group: { min, max, size, center } (world space). */
    bounds(part) { return computeWorldBounds(part); },

    // ---------- Detailing ----------
    /**
     * Cut a row of slots (vents / grilles) into a part.
     * vents(part, { count:6, width:0.5, height:0.04, spacing:0.09, face:'front', depth:0.2 })
     * face: front/back (z), left/right (x), top/bottom (y). Slots are centred on the face.
     */
    vents(part, o = {}) {
      const b = computeWorldBounds(part);
      const face = String(o.face || 'front').toLowerCase();
      const count = Math.max(1, Math.round(o.count ?? 5));
      const sp = o.spacing ?? 0.08;
      const w = o.width ?? Math.min(...b.size.filter((v, i) => i !== (face === 'front' || face === 'back' ? 2 : face === 'left' || face === 'right' ? 0 : 1))) * 0.6;
      const th = o.height ?? sp * 0.45;
      const depth = o.depth ?? 0.15;
      const cutters = [];
      for (let i = 0; i < count; i++) {
        const off = (i - (count - 1) / 2) * sp;
        let size, pos;
        if (face === 'front' || face === 'back') {
          const z = face === 'front' ? b.max[2] - depth / 2 + 0.01 : b.min[2] + depth / 2 - 0.01;
          size = [w, th, depth]; pos = [b.center[0], b.center[1] + off, z];
        } else if (face === 'left' || face === 'right') {
          const x = face === 'right' ? b.max[0] - depth / 2 + 0.01 : b.min[0] + depth / 2 - 0.01;
          size = [depth, th, w]; pos = [x, b.center[1] + off, b.center[2]];
        } else {
          const y = face === 'top' ? b.max[1] - depth / 2 + 0.01 : b.min[1] + depth / 2 - 0.01;
          size = [w, depth, th]; pos = [b.center[0], y, b.center[2] + off];
        }
        cutters.push(api.box({ size, pos, name: 'VentCutter' }));
      }
      return subtractAPI(part, cutters, { name: o.name });
    },

    /**
     * Grid of small round-head rivets/screws over a face of a part (added to a group, nothing is cut).
     * rivets(part, { face:'top', rows:2, cols:4, radius:0.02, inset:0.08, mat:'metal', color:'#9aa3b2' })
     */
    rivets(part, o = {}) {
      const b = computeWorldBounds(part);
      const face = String(o.face || 'top').toLowerCase();
      const rows = Math.max(1, Math.round(o.rows ?? 2)), cols = Math.max(1, Math.round(o.cols ?? 4));
      const r = o.radius ?? 0.02, inset = o.inset ?? 0.08;
      const axisU = face === 'left' || face === 'right' ? 2 : 0;
      const axisV = face === 'top' || face === 'bottom' ? 2 : 1;
      const out = [];
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        const u = cols > 1 ? b.min[axisU] + inset + (b.size[axisU] - 2 * inset) * i / (cols - 1) : b.center[axisU];
        const v = rows > 1 ? b.min[axisV] + inset + (b.size[axisV] - 2 * inset) * j / (rows - 1) : b.center[axisV];
        const pos = [b.center[0], b.center[1], b.center[2]];
        pos[axisU] = u; pos[axisV] = v;
        const fi = { top: [1, b.max[1]], bottom: [1, b.min[1]], right: [0, b.max[0]], left: [0, b.min[0]], front: [2, b.max[2]], back: [2, b.min[2]] }[face];
        if (!fi) throw new Error(`rivets(): unknown face "${face}".`);
        pos[fi[0]] = fi[1];
        out.push(api.sphere({ radius: r, segments: 10, pos, scale: [1, 1, 1], mat: o.mat || 'metal', color: o.color || '#9aa3b2', name: 'Rivet' }));
      }
      return api.group(o.name || 'Rivets', out, { parent: o.parent });
    },

    // ---------- Self-check ----------
    /**
     * Inspect the whole scene for the mistakes that make AI models look broken and return a list of
     * plain-English warnings: parts below the floor, floating parts, near-duplicates (z-fighting),
     * absurd sizes, an overused neon material. Scripts get this automatically after they run.
     */
    check(o = {}) {
      const warnings = [];
      const tops = modelRoot.children.filter(c => !c.userData?.isNegative);
      const rows = tops.map(c => ({ c, b: computeWorldBounds(c) }));
      const whole = computeWorldBounds(modelRoot);
      const span = Math.max(0, ...whole.size.filter(Number.isFinite));
      const eps = o.tolerance ?? Math.min(0.03, Math.max(0.0005, span * 0.004));
      if (rows.length && span < 0.5 && span > 0) warnings.push(`The whole model is only ${span.toFixed(2)} units across, so fine detail becomes sub-millimetre and CSG/rounding turn unreliable. Build it 10x larger: put \`const S = 10;\` at the top and multiply every size, radius and position by S (a pistol becomes ~2 units long).`);
      for (const { c, b } of rows) {
        const name = c.name || c.userData?.kind || 'part';
        if (b.size.some(v => !Number.isFinite(v))) { warnings.push(`"${name}" has invalid (NaN) geometry - check its size/pos values.`); continue; }
        if (b.min[1] < -0.02 && !o.allowUnderground) warnings.push(`"${name}" sinks ${(-b.min[1]).toFixed(2)} below the floor (y=0). Use anchor:'bottom' or place(part,{ground:true}).`);
        if (Math.max(...b.size) > 120) warnings.push(`"${name}" is huge (${Math.max(...b.size).toFixed(0)} units). Units are metres.`);
        if (Math.max(...b.size) < 0.004) warnings.push(`"${name}" is microscopic (${Math.max(...b.size).toExponential(1)}). Units are metres.`);
      }
      if (rows.length > 1) {
        const touches = (a, bb) => [0, 1, 2].every(k => a.min[k] <= bb.max[k] + eps && a.max[k] >= bb.min[k] - eps);
        for (const r of rows) {
          if (!rows.some(q => q !== r && touches(r.b, q.b))) warnings.push(`"${r.c.name || r.c.userData?.kind}" floats: it does not touch anything else. Use place(part,{on:other}) or nextTo().`);
        }
        for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
          const a = rows[i].b, b = rows[j].b;
          if (a.size.every((v, k) => Math.abs(v - b.size[k]) < 1e-3 && Math.abs(a.center[k] - b.center[k]) < 1e-3) && a.size[0] > 0) {
            warnings.push(`"${rows[i].c.name}" and "${rows[j].c.name}" occupy the same space (surfaces will flicker).`);
          }
        }
      }
      let meshes = 0, neon = 0;
      for (const { c } of rows) c.traverse(m => { if (m.isMesh) { meshes++; const mt = Array.isArray(m.material) ? m.material[0] : m.material; if (mt?.userData?.matType === 'neon') neon++; } });
      if (meshes >= 6 && neon / meshes > 0.35) warnings.push('More than a third of the parts are neon. Use neon only for small accents so it reads as light.');
      const unique = [...new Set(warnings)].slice(0, o.max ?? 12);
      if (o.log !== false) for (const w of unique) api.log?.(`Check: ${w}`);
      return unique;
    },

    /** Indented text outline of the scene (names, kinds, sizes) - handy for logging your own model. */
    outline(node) {
      const lines = [];
      const walk = (o, d) => {
        const b = computeWorldBounds(o);
        const sz = b.size.map(v => +v.toFixed(2)).join('x');
        lines.push(`${'  '.repeat(d)}${o.name || o.userData?.kind || 'node'} [${o.userData?.kind || 'Group'}] ${sz} @ ${b.center.map(v => +v.toFixed(2)).join(',')}`);
        o.children.forEach(ch => walk(ch, d + 1));
      };
      if (node) walk(unwrap(node), 0); else modelRoot.children.forEach(c => walk(c, 0));
      return lines.join('\n');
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
