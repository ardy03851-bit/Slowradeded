import { sculptAPI } from './sculpt.js';
import { reportIssue } from './validate.js';
import * as THREE from 'three';
import {
  makeRoundedBoxGeometry, makeWedgeGeometry, makeCornerWedgeGeometry, makeDomeGeometry,
  makeRingGeometry, makeArchGeometry, makeGearGeometry, makePipeGeometry, makeLoftGeometry,
  makeTrussGeometry, orientAxis,
} from './geometry.js';
import { modelRoot, nextId, unwrap, getHandle, toVec3, computeWorldBounds, buildPart, NodeHandle, deepCloneNode } from './scene-graph.js';
import { createExtraTools } from './tools.js';
import { negateAPI, unionAPI, subtractAPI, intersectAPI, hollowAPI, separateAPI } from './csg.js';

/**
 * Produce `count` independent items from a target or factory BEFORE any is moved,
 * so patterns never inherit the offsets of earlier copies.
 */
function spawnItems(targetOrFn, count, factoryArgs) {
  if (typeof targetOrFn === 'function') return Array.from({ length: count }, (_, i) => targetOrFn(...factoryArgs(i)));
  if (!targetOrFn) throw new Error('Pattern tools need a part, group, or factory function.');
  return Array.from({ length: count }, (_, i) => (i === 0 ? targetOrFn : targetOrFn.clone()));
}

let prefabs = Object.create(null);
export const resetPrefabs = () => { prefabs = Object.create(null); };

/**
 * Build the script sandbox API.
 * @param {{clear:Function,env:Function,camera:Function,frameAll:Function,light:Function,log:Function}} host
 */
export function createScriptAPI(host) {
  const api = {
    // --- 20 PRIMITIVES & PARAMETRIC SHAPES ---
    box(o = {}) {
      const [w, h, d] = toVec3(o.size, [1, 1, 1]);
      return buildPart(new THREE.BoxGeometry(w, h, d), 'Box', o);
    },
    cube(o = {}) { return api.box(o); },
    roundBox(o = {}) {
      const [w, h, d] = toVec3(o.size, [1, 1, 1]);
      const r = o.radius !== undefined ? Number(o.radius) : Math.min(w, h, d) * 0.12;
      return buildPart(makeRoundedBoxGeometry(w, h, d, r, o.segments ?? 4), 'RoundBox', o);
    },
    bevelBox(o = {}) { return api.roundBox({ segments: 1, ...o }); },
    wedge(o = {}) {
      const [w, h, d] = toVec3(o.size, [1, 1, 1]);
      return buildPart(makeWedgeGeometry(w, h, d), 'Wedge', o);
    },
    cornerWedge(o = {}) {
      const [w, h, d] = toVec3(o.size, [1, 1, 1]);
      return buildPart(makeCornerWedgeGeometry(w, h, d), 'CornerWedge', o);
    },
    sphere(o = {}) {
      const segs = Math.max(8, o.segments ?? 32);
      const r = o.radius !== undefined ? Number(o.radius) : 0.5;
      const g = new THREE.SphereGeometry(
        r, segs, Math.max(6, Math.round(segs * 0.75)),
        o.phiStart ?? 0, o.phiLength ?? Math.PI * 2,
        o.thetaStart ?? 0, o.thetaLength ?? Math.PI
      );
      if (o.size) {
        const [w, h, d] = toVec3(o.size, [1, 1, 1]);
        g.scale(w / (2 * r), h / (2 * r), d / (2 * r));
      }
      return buildPart(g, 'Sphere', o);
    },
    ball(o = {}) { return api.sphere(o); },
    dome(o = {}) {
      const g = makeDomeGeometry(o.radius ?? 0.5, o.height ?? null, o.segments ?? 32);
      orientAxis(g, o.axis ?? 'y', 'y');
      return buildPart(g, 'Dome', o);
    },
    cylinder(o = {}) {
      const r = o.radius ?? 0.5;
      const rt = o.radiusTop !== undefined ? o.radiusTop : r;
      const rb = o.radiusBottom !== undefined ? o.radiusBottom : r;
      const g = new THREE.CylinderGeometry(rt, rb, o.height ?? 1, Math.max(6, o.segments ?? 32));
      orientAxis(g, o.axis ?? 'y', 'y');
      return buildPart(g, 'Cylinder', o);
    },
    cone(o = {}) {
      const g = new THREE.CylinderGeometry(o.radiusTop ?? 0, o.radius ?? 0.5, o.height ?? 1, Math.max(6, o.segments ?? 32));
      orientAxis(g, o.axis ?? 'y', 'y');
      return buildPart(g, 'Cone', o);
    },
    capsule(o = {}) {
      const r = o.radius ?? 0.3;
      const len = o.length !== undefined ? o.length : Math.max(0.01, (o.height ?? 1.2) - 2 * r);
      const g = new THREE.CapsuleGeometry(r, len, 10, Math.max(12, o.segments ?? 24));
      orientAxis(g, o.axis ?? 'y', 'y');
      return buildPart(g, 'Capsule', o);
    },
    torus(o = {}) {
      const arc = o.arc !== undefined ? THREE.MathUtils.degToRad(o.arc) : Math.PI * 2;
      const g = new THREE.TorusGeometry(
        o.radius ?? 0.6, o.tube ?? 0.15,
        Math.max(8, o.radialSegments ?? 20),
        Math.max(12, o.tubularSegments ?? 48),
        arc
      );
      orientAxis(g, o.axis ?? 'z', 'z');
      return buildPart(g, 'Torus', o);
    },
    ring(o = {}) {
      const g = makeRingGeometry(o.outerRadius ?? 0.6, o.innerRadius ?? 0.4, o.height ?? 0.25, o.segments ?? 40, o.axis ?? 'y');
      return buildPart(g, 'Ring', o);
    },
    tubeRing(o = {}) { return api.ring(o); },
    prism(o = {}) {
      const sides = Math.max(3, Math.round(o.sides ?? 6));
      const g = new THREE.CylinderGeometry(o.radius ?? 0.5, o.radius ?? 0.5, o.height ?? 1, sides);
      orientAxis(g, o.axis ?? 'y', 'y');
      return buildPart(g, 'Prism', o);
    },
    pyramid(o = {}) {
      const sides = Math.max(3, Math.round(o.sides ?? 4));
      const g = new THREE.ConeGeometry(o.radius ?? 0.6, o.height ?? 1, sides);
      if (sides === 4) g.rotateY(Math.PI / 4);
      orientAxis(g, o.axis ?? 'y', 'y');
      return buildPart(g, 'Pyramid', o);
    },
    arch(o = {}) {
      const g = makeArchGeometry(o.width ?? 2, o.height ?? 1.5, o.depth ?? 0.4, o.thickness ?? 0.3, o.segments ?? 24);
      return buildPart(g, 'Arch', o);
    },
    extrude(o = {}) {
      const pts = o.points || [[-0.5,-0.5],[0.5,-0.5],[0.5,0.5],[-0.5,0.5]];
      const shape = new THREE.Shape();
      pts.forEach((p, idx) => idx === 0 ? shape.moveTo(p[0], p[1]) : shape.lineTo(p[0], p[1]));
      shape.closePath();
      if (Array.isArray(o.holes)) {
        for (const hPts of o.holes) {
          if (hPts.length < 3) continue;
          const h = new THREE.Path();
          hPts.forEach((p, idx) => idx === 0 ? h.moveTo(p[0], p[1]) : h.lineTo(p[0], p[1]));
          h.closePath();
          shape.holes.push(h);
        }
      }
      const bev = typeof o.bevel === 'number' ? o.bevel : (o.bevel ? 0.03 : 0);
      const g = new THREE.ExtrudeGeometry(shape, {
        depth: o.depth ?? 0.3,
        bevelEnabled: bev > 0,
        bevelSize: bev,
        bevelThickness: bev,
        bevelSegments: o.bevelSegments ?? 3,
      });
      g.center();
      orientAxis(g, o.axis ?? 'z', 'z');
      return buildPart(g, 'Extrude', o);
    },
    lathe(o = {}) {
      const pts = (o.points || [[0,0],[0.5,0],[0.35,1],[0,1]]).map(p => new THREE.Vector2(Math.max(0, p[0]), p[1]));
      const g = new THREE.LatheGeometry(pts, Math.max(8, o.segments ?? 36));
      g.center();
      orientAxis(g, o.axis ?? 'y', 'y');
      return buildPart(g, 'Lathe', o);
    },
    pipe(o = {}) {
      if (!Array.isArray(o.points) || o.points.length < 2) throw new Error('pipe() needs `points` with at least 2 [x,y,z] waypoints.');
      const g = makePipeGeometry(o.points, o.radius ?? 0.06, o.segments ?? 40, o.radialSegments ?? 16, Boolean(o.closed));
      return buildPart(g, 'Pipe', o);
    },
    sweep(o = {}) { return api.pipe(o); },
    loft(o = {}) {
      if (!Array.isArray(o.sections) || o.sections.length < 2) throw new Error('loft() needs `sections` with at least 2 rings.');
      const g = makeLoftGeometry(o.sections, Boolean(o.closed));
      return buildPart(g, 'Loft', o);
    },
    ellipseRing({ center = [0,0,0], rx = 0.5, rz = 0.5, sides = 24, axis = 'y', rot = 0 } = {}) {
      const pts = [];
      const a0 = THREE.MathUtils.degToRad(rot);
      for (let i = 0; i < sides; i++) {
        const a = a0 + (i / sides) * Math.PI * 2;
        const c = Math.cos(a) * rx, s = Math.sin(a) * rz;
        if (axis === 'y') pts.push([center[0] + c, center[1], center[2] + s]);
        else if (axis === 'z') pts.push([center[0] + c, center[1] + s, center[2]]);
        else pts.push([center[0], center[1] + c, center[2] + s]);
      }
      return pts;
    },
    gear(o = {}) {
      const g = makeGearGeometry(o.teeth ?? 16, o.radius ?? 0.6, o.toothDepth ?? 0.12, o.depth ?? 0.15, o.holeRadius ?? 0.15, o.axis ?? 'z');
      return buildPart(g, 'Gear', o);
    },
    truss(o = {}) {
      const [w, h, d] = toVec3(o.size, [0.5, 2, 0.5]);
      return buildPart(makeTrussGeometry(w, h, d, o.thickness ?? 0.05), 'Truss', o);
    },

    // --- SOLID MODELING (CSG) ---
    negate: negateAPI,
    union: unionAPI,
    subtract: subtractAPI,
    intersect: intersectAPI,
    hollow: hollowAPI,
    separate: separateAPI,

    // --- HIERARCHY & PREFABS ---
    group(nameOrOpts, fnOrChildren, opts = {}) {
      let name = `Group_${nextId()}`, fn = null, children = null, cfg = opts;
      if (typeof nameOrOpts === 'string') {
        name = nameOrOpts;
        if (typeof fnOrChildren === 'function') fn = fnOrChildren;
        else if (Array.isArray(fnOrChildren)) children = fnOrChildren;
        else if (fnOrChildren && typeof fnOrChildren === 'object') cfg = fnOrChildren;
      } else if (typeof nameOrOpts === 'function') {
        fn = nameOrOpts;
        cfg = fnOrChildren || {};
      } else if (nameOrOpts && typeof nameOrOpts === 'object') {
        cfg = nameOrOpts;
        name = cfg.name || name;
      }

      const g = new THREE.Group();
      g.name = name;
      g.userData = { id: nextId(), kind: 'Group' };
      const handle = new NodeHandle(g);
      const parent = unwrap(cfg.parent) || modelRoot;
      parent.add(g);

      if (fn) fn(handle);
      if (children) handle.add(children);
      if (cfg.pos) handle.pos(cfg.pos);
      if (cfg.rot) handle.rot(cfg.rot);
      if (cfg.scale !== undefined) handle.scale(cfg.scale);
      g.updateMatrixWorld(true);
      return handle;
    },
    model(...args) { return api.group(...args); },
    def(name, builderFn) { prefabs[name] = builderFn; },
    use(name, params = {}) {
      const fn = prefabs[name];
      if (!fn) throw new Error(`Prefab "${name}" is not defined.`);
      return fn(params);
    },

    // --- SYMMETRY & PATTERNING ---
    mirror(target, axis = 'x', opts = {}) {
      const srcObj = unwrap(target);
      if (!srcObj) throw new Error('mirror() requires a valid Part or Group.');
      const axes = String(axis || 'x').toLowerCase();
      const combos = [];
      const hasX = axes.includes('x'), hasY = axes.includes('y'), hasZ = axes.includes('z');
      if (hasX) combos.push([-1, 1, 1]);
      if (hasY) combos.push([1, -1, 1]);
      if (hasZ) combos.push([1, 1, -1]);
      if (hasX && hasZ) combos.push([-1, 1, -1]);
      if (hasX && hasY) combos.push([-1, -1, 1]);
      if (hasY && hasZ) combos.push([1, -1, -1]);
      if (hasX && hasY && hasZ) combos.push([-1, -1, -1]);

      const parent = unwrap(opts.parent) || srcObj.parent || modelRoot;
      const results = [];
      for (const [sx, sy, sz] of combos) {
        const wrapper = new THREE.Group();
        wrapper.name = `${srcObj.name}_Mirror`;
        wrapper.userData = { id: nextId(), kind: 'Group' };
        const cloned = deepCloneNode(srcObj);
        wrapper.add(cloned);
        wrapper.scale.set(sx, sy, sz);
        // Flip culling or keep DoubleSide-safe normals on negatively-scaled meshes
        wrapper.traverse(ch => {
          if (ch.isMesh) {
            const mats = Array.isArray(ch.material) ? ch.material : [ch.material];
            mats.forEach(m => { m.side = THREE.DoubleSide; });
          }
        });
        parent.add(wrapper);
        wrapper.updateMatrixWorld(true);
        results.push(new NodeHandle(wrapper));
      }
      return results.length === 1 ? results[0] : results;
    },

    array(targetOrFn, { count = 4, step = [1, 0, 0], rotStep = [0, 0, 0], scaleStep = [0, 0, 0], center = false } = {}) {
      const items = spawnItems(targetOrFn, count, i => [i, count > 1 ? i / (count - 1) : 0]);
      const offsetMul = center ? -(count - 1) / 2 : 0;
      const out = [];
      items.forEach((item, i) => {
        if (!item) return;
        const idx = i + offsetMul;
        item.move(step[0] * idx, step[1] * idx, step[2] * idx);
        if (rotStep[0] || rotStep[1] || rotStep[2]) item.rotate(rotStep[0] * i, rotStep[1] * i, rotStep[2] * i);
        if (scaleStep[0] || scaleStep[1] || scaleStep[2]) {
          const o = unwrap(item);
          o.scale.set(o.scale.x + scaleStep[0] * i, o.scale.y + scaleStep[1] * i, o.scale.z + scaleStep[2] * i);
        }
        out.push(item);
      });
      return out;
    },

    radial(targetOrFn, { count = 8, radius = 1, axis = 'y', center = [0, 0, 0], startAngle = 0, endAngle = 360, alignToCenter = true, twist = 0 } = {}) {
      const fullCircle = Math.abs(endAngle - startAngle) >= 359.999;
      const denom = fullCircle ? count : Math.max(1, count - 1);
      const ax = String(axis || 'y').toLowerCase();
      const angleOf = i => startAngle + (endAngle - startAngle) * (i / denom);
      const items = spawnItems(targetOrFn, count, i => [i, count > 1 ? i / (count - 1) : 0, angleOf(i)]);
      const out = [];
      items.forEach((item, i) => {
        if (!item) return;
        const degA = angleOf(i);
        const radA = THREE.MathUtils.degToRad(degA);
        const c = Math.cos(radA) * radius, sn = Math.sin(radA) * radius;
        if (ax === 'y') {
          item.pos(center[0] + c, center[1], center[2] + sn);
          if (alignToCenter) item.rotate(0, -degA + twist, 0);
        } else if (ax === 'z') {
          item.pos(center[0] + c, center[1] + sn, center[2]);
          if (alignToCenter) item.rotate(0, 0, degA + twist);
        } else {
          item.pos(center[0], center[1] + c, center[2] + sn);
          if (alignToCenter) item.rotate(-degA + twist, 0, 0);
        }
        out.push(item);
      });
      return out;
    },

    grid(targetOrFn, { cols = 3, rows = 3, layers = 1, spacing = [1, 1, 1], center = true } = {}) {
      const [sx, sy, sz] = toVec3(spacing, [1, 1, 1]);
      const total = cols * rows * layers;
      const items = spawnItems(targetOrFn, total, idx => {
        const c = idx % cols, r = Math.floor(idx / cols) % rows, ly = Math.floor(idx / (cols * rows));
        return [c, r, ly, idx];
      });
      const out = [];
      items.forEach((item, idx) => {
        if (!item) return;
        const c = idx % cols, r = Math.floor(idx / cols) % rows, ly = Math.floor(idx / (cols * rows));
        item.move(
          (c - (center ? (cols - 1) / 2 : 0)) * sx,
          (ly - (center ? (layers - 1) / 2 : 0)) * sy,
          (r - (center ? (rows - 1) / 2 : 0)) * sz,
        );
        out.push(item);
      });
      return out;
    },

    alongPath(targetOrFn, { points = [[0,0,0],[0,0,4]], count = 6, alignToTangent = true, closed = false } = {}) {
      const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[0], p[1], p[2])), closed);
      const denom = closed ? count : Math.max(1, count - 1);
      const items = spawnItems(targetOrFn, count, i => [i, i / denom]);
      const out = [];
      items.forEach((item, i) => {
        if (!item) return;
        const t = Math.min(i / denom, 0.99999);
        const p = curve.getPointAt(t);
        item.pos(p.x, p.y, p.z);
        if (alignToTangent) {
          const tan = curve.getTangentAt(t);
          item.lookAt(p.x + tan.x, p.y + tan.y, p.z + tan.z);
        }
        out.push(item);
      });
      return out;
    },

    scatter(targetOrFn, { count = 12, bounds: b = [[-3,0,-3],[3,0,3]], seed = 42, minScale = 0.8, maxScale = 1.25, randomRotY = true } = {}) {
      const rng = api.rand(seed);
      const items = spawnItems(targetOrFn, count, i => [i, rng]);
      const out = [];
      items.forEach(item => {
        if (!item) return;
        item.pos(api.lerp(b[0][0], b[1][0], rng()), api.lerp(b[0][1], b[1][1], rng()), api.lerp(b[0][2], b[1][2], rng()));
        if (randomRotY) item.rotate(0, rng() * 360, 0);
        item.scale(api.lerp(minScale, maxScale, rng()));
        out.push(item);
      });
      return out;
    },

    // --- STRUCTURAL CONNECTOR & SPATIAL ---
    connect(p1, p2, o = {}) {
      if (!Array.isArray(p1) || !Array.isArray(p2)) throw new Error('connect() needs two [x,y,z] points.');
      const a = new THREE.Vector3(...p1);
      const b = new THREE.Vector3(...p2);
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = Math.max(0.001, dir.length());
      const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
      const r = o.radius ?? 0.04;
      const geom = o.shape === 'box'
        ? new THREE.BoxGeometry(r * 2, len, r * 2)
        : new THREE.CylinderGeometry(r, r, len, Math.max(8, o.segments ?? 16));
      const part = buildPart(geom, 'Strut', { ...o, pos: [mid.x, mid.y, mid.z], rot: undefined });
      const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      part._obj.quaternion.copy(quat);
      part._obj.updateMatrixWorld(true);
      return part;
    },
    bounds: computeWorldBounds,
    ground(target, y = 0) {
      const obj = unwrap(target) || modelRoot;
      const b = computeWorldBounds(obj);
      const dy = y - b.min[1];
      obj.position.y += dy;
      obj.updateMatrixWorld(true);
      return getHandle(obj) || target;
    },

    // --- COLOR & MATH ---
    shade(hex, amount = 0.15) {
      const c = new THREE.Color(hex);
      const hsl = {};
      c.getHSL(hsl);
      c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amount)));
      return '#' + c.getHexString();
    },
    mixColor(hexA, hexB, t = 0.5) {
      return '#' + new THREE.Color(hexA).lerp(new THREE.Color(hexB), t).getHexString();
    },
    hsl(h, s, l) {
      return '#' + new THREE.Color().setHSL(((h % 360) + 360) % 360 / 360, s / 100, l / 100).getHexString();
    },
    rand(seed = 1337) {
      let s = seed >>> 0;
      return () => {
        s = (s + 0x6D2B79F5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },
    deg: THREE.MathUtils.radToDeg,
    rad: THREE.MathUtils.degToRad,
    lerp: THREE.MathUtils.lerp,
    clamp: THREE.MathUtils.clamp,
    remap: (v, a, b, c, d) => c + ((v - a) / (b - a)) * (d - c),
    smoothstep: THREE.MathUtils.smoothstep,
    vec: (x = 0, y = 0, z = 0) => [x, y, z],
    sin: Math.sin, cos: Math.cos, tan: Math.tan,
    asin: Math.asin, acos: Math.acos, atan2: Math.atan2,
    sqrt: Math.sqrt, abs: Math.abs, pow: Math.pow,
    min: Math.min, max: Math.max, hypot: Math.hypot,
    floor: Math.floor, ceil: Math.ceil, round: Math.round,
    PI: Math.PI, TAU: Math.PI * 2,

    // --- SCENE, CAMERA & LIGHTING ---
    clear: () => host.clear(),
    env: (name) => host.env(name),
    graphics: (opts) => host.graphics?.(opts),
    camera: (o = {}) => host.camera(o),
    frameAll: () => host.frameAll(),
    light: (o = {}) => host.light(o),
    /** Viewport toggles: view({ bloom, grid, wireframe }) all booleans. Unknown keys are reported. */
    view: (o = {}) => { const bad = Object.keys(o).filter(k => !['bloom', 'grid', 'wireframe'].includes(k)); if (bad.length) reportIssue(`view: unknown option "${bad.join(', ')}" (valid: bloom, grid, wireframe).`); return host.view ? host.view(o) : undefined; },
    log: (...args) => host.log(args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ')),
    yieldFrame: () => new Promise(r => requestAnimationFrame(r)),
    THREE,
  };
  Object.assign(api, createExtraTools(api), sculptAPI());
  return api;
}

