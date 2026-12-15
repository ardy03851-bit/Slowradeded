// Mesh sculpting for AI scripts: soft brushes, global deformers, organic base meshes,
// signed-distance meshing (metaballs / sdf) and parametric surfaces.
//
// All brush coordinates (`at`, `move`, `radius`) are in WORLD space unless `space: 'local'`.
// Deformers (twist, bend, taper, wave, shear, spherify) work along the part's OWN axes.
// Every operation returns the same part so calls can be chained.
import * as THREE from 'three';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js';
import { unwrap, getHandle, buildPart, NodeHandle } from './scene-graph.js';
import { ensureCSGReady } from './geometry.js';
import { reportIssue, suggest } from './validate.js';

const DEG = Math.PI / 180;
const AX = { x: 0, y: 1, z: 2 };
const MAX_TRIS = 400000;
const DEFAULT_CREASE = 50 * DEG;

/* ------------------------------------------------------------------ geometry helpers */

function weld(geometry) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', geometry.attributes.position.clone());
  if (geometry.index) g.setIndex(geometry.index.clone());
  const w = mergeVertices(g, 1e-5);
  return { pos: Float32Array.from(w.attributes.position.array), idx: Uint32Array.from(w.index.array) };
}

/** Per-triangle box-projected UVs: never degenerate, so anisotropic (brushed) shading cannot produce NaN. */
function boxUV(g) {
  const p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let t = 0; t + 2 < p.count; t += 3) {
    a.fromBufferAttribute(p, t); b.fromBufferAttribute(p, t + 1); c.fromBufferAttribute(p, t + 2);
    n.subVectors(b, a).cross(c.clone().sub(a));
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    const pick = ax >= ay && ax >= az ? (v) => [v.y, v.z] : ay >= az ? (v) => [v.x, v.z] : (v) => [v.x, v.y];
    [a, b, c].forEach((v, i) => { const [u, w] = pick(v); uv[(t + i) * 2] = u; uv[(t + i) * 2 + 1] = w; });
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function build(pos, idx, crease) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  const out = crease >= Math.PI - 1e-3 ? (g.computeVertexNormals(), g.toNonIndexed()) : toCreasedNormals(g, crease);
  if (!out.attributes.normal) out.computeVertexNormals();
  boxUV(out);
  ensureCSGReady(out);
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

function vertexNormals(pos, idx) {
  const n = new Float32Array(pos.length);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (let t = 0; t < idx.length; t += 3) {
    const i = idx[t] * 3, j = idx[t + 1] * 3, k = idx[t + 2] * 3;
    a.fromArray(pos, i); b.fromArray(pos, j); c.fromArray(pos, k);
    e1.subVectors(b, a); e2.subVectors(c, a); e1.cross(e2);
    for (const q of [i, j, k]) { n[q] += e1.x; n[q + 1] += e1.y; n[q + 2] += e1.z; }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
  }
  return n;
}

/** Adaptive edge splitting so brushes have vertices to move. Returns new { pos, idx }. */
function refine(pos0, idx0, maxEdge, maxTris = MAX_TRIS) {
  let pos = Array.from(pos0), idx = Array.from(idx0);
  for (let pass = 0; pass < 9; pass++) {
    if (idx.length / 3 > maxTris / 2) break;
    const mids = new Map();
    const len2 = (a, b) => (pos[a * 3] - pos[b * 3]) ** 2 + (pos[a * 3 + 1] - pos[b * 3 + 1]) ** 2 + (pos[a * 3 + 2] - pos[b * 3 + 2]) ** 2;
    const lim2 = maxEdge * maxEdge;
    const key = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);
    const mid = (a, b) => {
      const k = key(a, b);
      let m = mids.get(k);
      if (m === undefined) {
        m = pos.length / 3;
        pos.push((pos[a * 3] + pos[b * 3]) / 2, (pos[a * 3 + 1] + pos[b * 3 + 1]) / 2, (pos[a * 3 + 2] + pos[b * 3 + 2]) / 2);
        mids.set(k, m);
      }
      return m;
    };
    const marked = new Set();
    for (let t = 0; t < idx.length; t += 3) {
      for (let e = 0; e < 3; e++) {
        const a = idx[t + e], b = idx[t + (e + 1) % 3];
        if (len2(a, b) > lim2) marked.add(key(a, b));
      }
    }
    if (!marked.size) break;
    const out = [];
    for (let t = 0; t < idx.length; t += 3) {
      const v = [idx[t], idx[t + 1], idx[t + 2]];
      const f = [0, 1, 2].map(e => marked.has(key(v[e], v[(e + 1) % 3])));
      const count = f[0] + f[1] + f[2];
      if (count === 0) { out.push(v[0], v[1], v[2]); continue; }
      if (count === 3) {
        const m0 = mid(v[0], v[1]), m1 = mid(v[1], v[2]), m2 = mid(v[2], v[0]);
        out.push(v[0], m0, m2, m0, v[1], m1, m2, m1, v[2], m0, m1, m2);
        continue;
      }
      let r = 0;
      if (count === 1) r = f.indexOf(true);
      else r = (f.indexOf(false) - 2 + 3) % 3;
      const w = [v[r], v[(r + 1) % 3], v[(r + 2) % 3]];
      if (count === 1) {
        const m = mid(w[0], w[1]);
        out.push(w[0], m, w[2], m, w[1], w[2]);
      } else {
        const m0 = mid(w[0], w[1]), m1 = mid(w[1], w[2]);
        out.push(m0, w[1], m1, w[0], m0, m1, w[0], m1, w[2]);
      }
    }
    idx = out;
  }
  return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) };
}

function adjacency(count, idx) {
  const sets = Array.from({ length: count }, () => new Set());
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]];
    sets[a].add(b); sets[a].add(c); sets[b].add(a); sets[b].add(c); sets[c].add(a); sets[c].add(b);
  }
  return sets.map(s => Array.from(s));
}

function hash3(ix, iy, iz, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(iz, 1274126177) ^ Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function vnoise(x, y, z, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const s = t => t * t * (3 - 2 * t);
  const u = s(fx), v = s(fy), w = s(fz);
  const l = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(ix + dx, iy + dy, iz + dz, seed);
  return l(l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v), l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w) * 2 - 1;
}

const FALLOFF = {
  smooth: t => (1 - t * t) ** 2,
  linear: t => 1 - t,
  sharp: t => (1 - t) ** 3,
  gauss: t => Math.exp(-4 * t * t),
  constant: () => 1,
};

/* ------------------------------------------------------------------ option checking */

const COMMON = ['refine', 'detail', 'smooth', 'space', 'crease'];
function checkKeys(kind, opts, allowed) {
  if (!opts || typeof opts !== 'object') return;
  const ok = new Set([...allowed, ...COMMON]);
  for (const k of Object.keys(opts)) {
    if (ok.has(k)) continue;
    const s = suggest(k, [...ok]);
    reportIssue(`${kind}: unknown option "${k}" is ignored${s ? ` (did you mean "${s}"?)` : `; valid: ${[...allowed].join(', ')}`}.`);
  }
}

function meshesOf(target, kind) {
  const obj = unwrap(target);
  if (!obj) throw new Error(`${kind}(): first argument must be a part or group (got ${target === undefined ? 'undefined' : typeof target}).`);
  const meshes = [];
  obj.traverse(ch => { if (ch.isMesh && ch.geometry?.attributes?.position) meshes.push(ch); });
  if (!meshes.length) throw new Error(`${kind}(): the target contains no meshes.`);
  return meshes;
}

/** Shared driver: weld, optionally refine, run fn(ctx), rebuild normals. */
function runOp(target, kind, opts, allowed, fn, { refineDefault = true } = {}) {
  opts = opts || {};
  checkKeys(kind, opts, allowed);
  const meshes = meshesOf(target, kind);
  for (const mesh of meshes) {
    let { pos, idx } = weld(mesh.geometry);
    const box = new THREE.Box3();
    for (let i = 0; i < pos.length; i += 3) box.expandByPoint(new THREE.Vector3(pos[i], pos[i + 1], pos[i + 2]));
    const size = box.getSize(new THREE.Vector3());
    const diag = Math.max(size.length(), 1e-6);
    if (refineDefault && opts.refine !== false) {
      const maxEdge = diag / Math.max(8, Math.min(200, opts.detail ?? 48));
      ({ pos, idx } = refine(pos, idx, maxEdge, opts.maxTriangles ?? MAX_TRIS));
    }
    mesh.updateWorldMatrix(true, false);
    const m = mesh.matrixWorld;
    const inv = m.clone().invert();
    const sc = new THREE.Vector3().setFromMatrixScale(m);
    const ctx = {
      pos, idx, box, size, diag, center: box.getCenter(new THREE.Vector3()), mesh, m, inv, avgScale: (sc.x + sc.y + sc.z) / 3 || 1,
      world: (opts.space ?? 'world') !== 'local',
      normals: null,
      getNormals() { return (this.normals ||= vertexNormals(this.pos, this.idx)); },
      point(at) {
        if (typeof at === 'string') {
          const c = this.center, h = this.size.clone().multiplyScalar(0.5);
          const k = at.toLowerCase();
          const map = { top: [0, 1, 0], bottom: [0, -1, 0], left: [-1, 0, 0], right: [1, 0, 0], front: [0, 0, 1], back: [0, 0, -1], center: [0, 0, 0] };
          if (!map[k]) throw new Error(`${kind}(): unknown anchor "${at}" (use ${Object.keys(map).join(', ')} or [x,y,z]).`);
          return new THREE.Vector3(c.x + map[k][0] * h.x, c.y + map[k][1] * h.y, c.z + map[k][2] * h.z);
        }
        if (!Array.isArray(at) || at.length !== 3 || at.some(v => !Number.isFinite(Number(v)))) {
          if (at === undefined) return this.center.clone();
          throw new Error(`${kind}(): "at" must be [x, y, z] or one of top/bottom/left/right/front/back/center.`);
        }
        const p = new THREE.Vector3(...at.map(Number));
        return this.world ? p.applyMatrix4(this.inv) : p;
      },
      vec(v) {
        if (!Array.isArray(v) || v.length !== 3) return new THREE.Vector3();
        const w = new THREE.Vector3(...v.map(Number));
        if (!this.world) return w;
        const o = new THREE.Vector3().applyMatrix4(this.inv);
        return w.applyMatrix4(this.inv).sub(o);
      },
      len(v, fallback) {
        const r = v === undefined ? fallback : Number(v);
        return this.world ? r / this.avgScale : r;
      },
      falloff(name) { return FALLOFF[name ?? 'smooth'] || (reportIssue(`${kind}: unknown falloff "${name}" (smooth, linear, sharp, gauss, constant).`), FALLOFF.smooth); },
    };
    fn(ctx);
    const old = mesh.geometry;
    const crease = opts.smooth === true ? Math.PI : (opts.crease !== undefined ? opts.crease * DEG : (mesh.userData.crease ?? DEFAULT_CREASE));
    mesh.geometry = build(ctx.pos, ctx.idx, crease);
    mesh.userData.sculpted = true;
    if (opts.smooth === true) mesh.userData.crease = Math.PI;
    old.dispose?.();
    mesh.updateMatrixWorld(true);
  }
  return getHandle(unwrap(target)) || target;
}

function symmetryCenters(ctx, c, move, sym) {
  const out = [{ c, move }];
  const axes = String(sym || '').toLowerCase().split('').filter(a => a in AX);
  for (const a of axes) {
    const k = AX[a];
    for (const prev of [...out]) {
      const c2 = prev.c.clone(); const mv = prev.move ? prev.move.clone() : null;
      c2.setComponent(k, 2 * ctx.center.getComponent(k) - c2.getComponent(k));
      if (mv) mv.setComponent(k, -mv.getComponent(k));
      out.push({ c: c2, move: mv });
    }
  }
  return out;
}

/* ------------------------------------------------------------------ brushes */

const BRUSH = ['at', 'radius', 'falloff', 'strength', 'symmetry'];

function brush(kind, extra, apply) {
  return (target, o = {}) => runOp(target, kind, o, [...BRUSH, ...extra], (ctx) => {
    const radius = ctx.len(o.radius, ctx.diag * 0.3 * ctx.avgScale);
    const fall = ctx.falloff(o.falloff);
    const strength = o.strength ?? 1;
    const base = ctx.point(o.at);
    const move = o.move ? ctx.vec(o.move) : null;
    const v = new THREE.Vector3();
    for (const { c, move: mv } of symmetryCenters(ctx, base, move, o.symmetry)) {
      for (let i = 0; i < ctx.pos.length; i += 3) {
        v.fromArray(ctx.pos, i);
        const d = v.distanceTo(c);
        if (d >= radius) continue;
        const w = fall(d / radius) * strength;
        apply(ctx, i, v, c, w, mv);
      }
    }
  });
}

export const grab = brush('grab', ['move'], (ctx, i, v, c, w, mv) => {
  if (!mv) return;
  ctx.pos[i] += mv.x * w; ctx.pos[i + 1] += mv.y * w; ctx.pos[i + 2] += mv.z * w;
});

/** Push surface along its normals (positive amount = outward). `amount` is in world units. */
export function inflate(target, o = {}) {
  const amount = Number(o.amount ?? 0.05);
  return brush('inflate', ['amount'], (ctx, i, v, c, w) => {
    const n = ctx.getNormals(); const a = (amount / ctx.avgScale) * w;
    ctx.pos[i] += n[i] * a; ctx.pos[i + 1] += n[i + 1] * a; ctx.pos[i + 2] += n[i + 2] * a;
  })(target, o);
}

/** Pull vertices toward the brush centre (amount 0..1). */
export function pinch(target, o = {}) {
  const amount = Number(o.amount ?? 0.4);
  return brush('pinch', ['amount'], (ctx, i, v, c, w) => {
    ctx.pos[i] += (c.x - v.x) * amount * w; ctx.pos[i + 1] += (c.y - v.y) * amount * w; ctx.pos[i + 2] += (c.z - v.z) * amount * w;
  })(target, o);
}

/** Flatten toward a plane. `axis` (x/y/z) with `at` as a number, or `normal` [x,y,z] with `at` as a point. */
export function flatten(target, o = {}) {
  return runOp(target, 'flatten', o, [...BRUSH, 'axis', 'normal'], (ctx) => {
    let n, p;
    if (o.normal) n = ctx.vec(o.normal).normalize();
    else n = new THREE.Vector3().setComponent(AX[String(o.axis ?? 'y').toLowerCase()] ?? 1, 1);
    if (typeof o.at === 'number') {
      const k = AX[String(o.axis ?? 'y').toLowerCase()] ?? 1;
      const wc = ctx.world ? ctx.center.clone().applyMatrix4(ctx.m) : ctx.center.clone();
      wc.setComponent(k, o.at);
      p = ctx.world ? wc.applyMatrix4(ctx.inv) : wc;
    } else p = ctx.point(o.at);
    const radius = o.radius === undefined ? Infinity : ctx.len(o.radius);
    const fall = ctx.falloff(o.falloff);
    const strength = o.strength ?? 1;
    const v = new THREE.Vector3();
    for (let i = 0; i < ctx.pos.length; i += 3) {
      v.fromArray(ctx.pos, i);
      const t = radius === Infinity ? 0 : v.distanceTo(p) / radius;
      if (t >= 1) continue;
      const w = (radius === Infinity ? 1 : fall(t)) * strength;
      const dist = v.clone().sub(p).dot(n) * w;
      ctx.pos[i] -= n.x * dist; ctx.pos[i + 1] -= n.y * dist; ctx.pos[i + 2] -= n.z * dist;
    }
  });
}

/** Laplacian smoothing (Taubin, so shapes do not shrink). Optional at/radius to smooth only a region. */
export function smooth(target, o = {}) {
  return runOp(target, 'smooth', o, [...BRUSH, 'iterations', 'shrink'], (ctx) => {
    const adj = adjacency(ctx.pos.length / 3, ctx.idx);
    const iters = Math.max(1, Math.min(60, Math.round(o.iterations ?? 2)));
    const lam = (o.strength ?? 0.5), mu = o.shrink ? lam : -lam * 1.06;
    const region = o.radius !== undefined;
    const c = ctx.point(o.at), r = ctx.len(o.radius), fall = ctx.falloff(o.falloff);
    const weight = new Float32Array(ctx.pos.length / 3).fill(1);
    if (region) for (let i = 0; i < weight.length; i++) { const d = Math.hypot(ctx.pos[i * 3] - c.x, ctx.pos[i * 3 + 1] - c.y, ctx.pos[i * 3 + 2] - c.z); weight[i] = d >= r ? 0 : fall(d / r); }
    const tmp = new Float32Array(ctx.pos.length);
    for (let it = 0; it < iters * 2; it++) {
      const f = it % 2 === 0 ? lam : mu;
      for (let i = 0; i < adj.length; i++) {
        const nb = adj[i];
        if (!nb.length || !weight[i]) { tmp[i * 3] = ctx.pos[i * 3]; tmp[i * 3 + 1] = ctx.pos[i * 3 + 1]; tmp[i * 3 + 2] = ctx.pos[i * 3 + 2]; continue; }
        let x = 0, y = 0, z = 0;
        for (const j of nb) { x += ctx.pos[j * 3]; y += ctx.pos[j * 3 + 1]; z += ctx.pos[j * 3 + 2]; }
        x /= nb.length; y /= nb.length; z /= nb.length;
        const w = f * weight[i];
        tmp[i * 3] = ctx.pos[i * 3] + (x - ctx.pos[i * 3]) * w;
        tmp[i * 3 + 1] = ctx.pos[i * 3 + 1] + (y - ctx.pos[i * 3 + 1]) * w;
        tmp[i * 3 + 2] = ctx.pos[i * 3 + 2] + (z - ctx.pos[i * 3 + 2]) * w;
      }
      ctx.pos.set(tmp);
    }
  });
}

/** Fractal noise displacement along the surface normal (rock, bark, terrain, fabric wrinkles). */
export function noise(target, o = {}) {
  return runOp(target, 'noise', o, [...BRUSH, 'amount', 'scale', 'seed', 'octaves', 'ridged', 'axis'], (ctx) => {
    const amt = (o.amount ?? 0.05) / ctx.avgScale, freq = (o.scale ?? 3) / Math.max(ctx.diag, 1e-6);
    const oct = Math.max(1, Math.min(6, Math.round(o.octaves ?? 3))), seed = Math.round(o.seed ?? 1);
    const n = ctx.getNormals();
    const region = o.radius !== undefined;
    const c = ctx.point(o.at), r = ctx.len(o.radius), fall = ctx.falloff(o.falloff);
    const axis = o.axis ? new THREE.Vector3().setComponent(AX[String(o.axis).toLowerCase()] ?? 1, 1) : null;
    for (let i = 0; i < ctx.pos.length; i += 3) {
      let w = 1;
      if (region) { const d = Math.hypot(ctx.pos[i] - c.x, ctx.pos[i + 1] - c.y, ctx.pos[i + 2] - c.z); if (d >= r) continue; w = fall(d / r); }
      let sum = 0, a = 1, f = freq, norm = 0;
      for (let k = 0; k < oct; k++) {
        let v = vnoise(ctx.pos[i] * f, ctx.pos[i + 1] * f, ctx.pos[i + 2] * f, seed + k * 17);
        if (o.ridged) v = 1 - 2 * Math.abs(v);
        sum += v * a; norm += a; a *= 0.5; f *= 2;
      }
      const d = (sum / norm) * amt * w;
      if (axis) { ctx.pos[i] += axis.x * d; ctx.pos[i + 1] += axis.y * d; ctx.pos[i + 2] += axis.z * d; }
      else { ctx.pos[i] += n[i] * d; ctx.pos[i + 1] += n[i + 1] * d; ctx.pos[i + 2] += n[i + 2] * d; }
    }
  });
}

/* ------------------------------------------------------------------ global deformers */

function axisInfo(ctx, o, kind) {
  const name = String(o.axis ?? 'y').toLowerCase();
  if (!(name in AX)) throw new Error(`${kind}(): axis must be 'x', 'y' or 'z' (got ${JSON.stringify(o.axis)}).`);
  const k = AX[name];
  const lo = ctx.box.min.getComponent(k), hi = ctx.box.max.getComponent(k);
  return { k, lo, hi, len: Math.max(hi - lo, 1e-9), a: (k + 1) % 3, b: (k + 2) % 3 };
}

/** Rotate slices progressively around an axis. angle = total degrees from start to end. */
export function twist(target, o = {}) {
  return runOp(target, 'twist', o, ['axis', 'angle', 'from', 'to'], (ctx) => {
    const { k, lo, len, a, b } = axisInfo(ctx, o, 'twist');
    const from = o.from ?? 0, to = o.to ?? 1, ang = (o.angle ?? 90) * DEG;
    const ca = ctx.center.getComponent(a), cb = ctx.center.getComponent(b);
    for (let i = 0; i < ctx.pos.length; i += 3) {
      const t = THREE.MathUtils.clamp(((ctx.pos[i + k] - lo) / len - from) / Math.max(to - from, 1e-6), 0, 1);
      const th = ang * t, cs = Math.cos(th), sn = Math.sin(th);
      const da = ctx.pos[i + a] - ca, db = ctx.pos[i + b] - cb;
      ctx.pos[i + a] = ca + da * cs - db * sn;
      ctx.pos[i + b] = cb + da * sn + db * cs;
    }
  });
}

/** Bend along an axis. angle = total degrees; `toward` = the axis the part curves toward (default next axis). */
export function bend(target, o = {}) {
  return runOp(target, 'bend', o, ['axis', 'angle', 'toward', 'from', 'to'], (ctx) => {
    const { k, lo, len, a } = axisInfo(ctx, o, 'bend');
    const ta = o.toward ? AX[String(o.toward).toLowerCase()] : a;
    if (ta === undefined || ta === k) throw new Error("bend(): 'toward' must be a different axis than 'axis'.");
    const total = (o.angle ?? 60) * DEG;
    if (Math.abs(total) < 1e-6) return;
    const kappa = total / len;
    const mid = lo + len * (o.from ?? 0);
    const c = ctx.center.getComponent(ta), R = 1 / kappa;
    const end = lo + len * (o.to ?? 1);
    for (let i = 0; i < ctx.pos.length; i += 3) {
      const s = THREE.MathUtils.clamp(ctx.pos[i + k], mid, end) - mid;
      const extra = ctx.pos[i + k] - THREE.MathUtils.clamp(ctx.pos[i + k], mid, end);
      const th = kappa * s, d = ctx.pos[i + ta] - c, rr = R - d;
      let nk = mid + rr * Math.sin(th), na = c + R - rr * Math.cos(th);
      // continue straight beyond the bent range
      nk += extra * Math.cos(th); na += extra * Math.sin(th);
      ctx.pos[i + k] = nk; ctx.pos[i + ta] = na;
    }
  });
}

/** Scale the cross-section progressively along an axis (start -> end scale factors). */
export function taper(target, o = {}) {
  return runOp(target, 'taper', o, ['axis', 'start', 'end', 'curve', 'x', 'z', 'only'], (ctx) => {
    const { k, lo, len, a, b } = axisInfo(ctx, o, 'taper');
    const s0 = o.start ?? 1, s1 = o.end ?? 0.4;
    const only = o.only ? String(o.only).toLowerCase() : '';
    const ca = ctx.center.getComponent(a), cb = ctx.center.getComponent(b);
    for (let i = 0; i < ctx.pos.length; i += 3) {
      let t = (ctx.pos[i + k] - lo) / len;
      if (o.curve === 'smooth') t = t * t * (3 - 2 * t);
      const f = s0 + (s1 - s0) * t;
      if (!only || only.includes('xyz'[a])) ctx.pos[i + a] = ca + (ctx.pos[i + a] - ca) * f;
      if (!only || only.includes('xyz'[b])) ctx.pos[i + b] = cb + (ctx.pos[i + b] - cb) * f;
    }
  });
}

/** Sine wave displacement: points move along `axis` by amplitude * sin(position along `along`). */
export function wave(target, o = {}) {
  return runOp(target, 'wave', o, ['axis', 'along', 'amplitude', 'wavelength', 'phase'], (ctx) => {
    const k = AX[String(o.axis ?? 'y').toLowerCase()] ?? 1, al = AX[String(o.along ?? 'x').toLowerCase()] ?? 0;
    const amp = (o.amplitude ?? 0.05) / ctx.avgScale, wl = (o.wavelength ?? ctx.diag / 3 * ctx.avgScale) / ctx.avgScale, ph = (o.phase ?? 0) * DEG;
    for (let i = 0; i < ctx.pos.length; i += 3) ctx.pos[i + k] += amp * Math.sin((ctx.pos[i + al] / wl) * Math.PI * 2 + ph);
  });
}

/** Slide slices sideways along an axis: `amount` is the total offset at the far end. */
export function shear(target, o = {}) {
  return runOp(target, 'shear', o, ['axis', 'toward', 'amount'], (ctx) => {
    const { k, lo, len, a } = axisInfo(ctx, o, 'shear');
    const ta = o.toward ? AX[String(o.toward).toLowerCase()] : a;
    const amt = (o.amount ?? 0.2) / ctx.avgScale;
    for (let i = 0; i < ctx.pos.length; i += 3) ctx.pos[i + ta] += amt * ((ctx.pos[i + k] - lo) / len);
  });
}

/** Blend every vertex toward a sphere (amount 0..1) around the part centre. */
export function spherify(target, o = {}) {
  return runOp(target, 'spherify', o, ['amount', 'radius'], (ctx) => {
    const c = ctx.center, v = new THREE.Vector3();
    let r = o.radius !== undefined ? o.radius / ctx.avgScale : 0;
    if (!r) { for (let i = 0; i < ctx.pos.length; i += 3) r += v.fromArray(ctx.pos, i).distanceTo(c); r /= ctx.pos.length / 3; }
    const amt = o.amount ?? 1;
    for (let i = 0; i < ctx.pos.length; i += 3) {
      v.fromArray(ctx.pos, i).sub(c);
      const d = v.length() || 1;
      const tgt = v.clone().multiplyScalar(r / d);
      ctx.pos[i] += (tgt.x - v.x) * amt; ctx.pos[i + 1] += (tgt.y - v.y) * amt; ctx.pos[i + 2] += (tgt.z - v.z) * amt;
    }
  });
}

/**
 * Generic per-vertex deformer: displace(part, (x, y, z, info) => [nx, ny, nz] | number | undefined)
 * Returns a new world position [x,y,z], a number (push along the normal) or nothing (unchanged).
 * info = { nx, ny, nz, u, v, w } where u/v/w are 0..1 positions inside the part's bounding box.
 */
export function displace(target, fn, o = {}) {
  if (typeof fn !== 'function') throw new Error('displace(part, fn): fn must be a function (x, y, z, info) => [x, y, z] | number.');
  return runOp(target, 'displace', o, ['space'], (ctx) => {
    const n = ctx.getNormals(), v = new THREE.Vector3();
    for (let i = 0; i < ctx.pos.length; i += 3) {
      v.fromArray(ctx.pos, i);
      const wv = ctx.world ? v.clone().applyMatrix4(ctx.m) : v.clone();
      const info = {
        nx: n[i], ny: n[i + 1], nz: n[i + 2],
        u: (v.x - ctx.box.min.x) / (ctx.size.x || 1), v: (v.y - ctx.box.min.y) / (ctx.size.y || 1), w: (v.z - ctx.box.min.z) / (ctx.size.z || 1),
      };
      const r = fn(wv.x, wv.y, wv.z, info);
      if (typeof r === 'number' && Number.isFinite(r)) { ctx.pos[i] += n[i] * r / ctx.avgScale; ctx.pos[i + 1] += n[i + 1] * r / ctx.avgScale; ctx.pos[i + 2] += n[i + 2] * r / ctx.avgScale; }
      else if (Array.isArray(r) && r.length === 3 && r.every(Number.isFinite)) {
        const nv = new THREE.Vector3(...r);
        if (ctx.world) nv.applyMatrix4(ctx.inv);
        ctx.pos[i] = nv.x; ctx.pos[i + 1] = nv.y; ctx.pos[i + 2] = nv.z;
      }
    }
  });
}

/** Turn thin sheets into solids: offset a copy along the normals and stitch the border. */
export function thicken(target, o = {}) {
  return runOp(target, 'thicken', o, ['thickness', 'inward'], (ctx) => {
    const t = (o.thickness ?? 0.05) / ctx.avgScale * (o.inward ? -1 : 1);
    const n = ctx.getNormals();
    const count = ctx.pos.length / 3;
    const pos = new Float32Array(ctx.pos.length * 2);
    pos.set(ctx.pos);
    for (let i = 0; i < ctx.pos.length; i++) pos[ctx.pos.length + i] = ctx.pos[i] - n[i] * t;
    const idx = Array.from(ctx.idx);
    for (let i = 0; i < ctx.idx.length; i += 3) idx.push(ctx.idx[i] + count, ctx.idx[i + 2] + count, ctx.idx[i + 1] + count);
    const edges = new Map();
    for (let i = 0; i < ctx.idx.length; i += 3) {
      for (let e = 0; e < 3; e++) {
        const a = ctx.idx[i + e], b = ctx.idx[i + (e + 1) % 3];
        const key = a < b ? `${a}_${b}` : `${b}_${a}`;
        const rec = edges.get(key);
        if (rec) rec.n++; else edges.set(key, { a, b, n: 1 });
      }
    }
    for (const { a, b, n: c } of edges.values()) if (c === 1) idx.push(a, b, b + count, a, b + count, a + count);
    ctx.pos = pos; ctx.idx = Uint32Array.from(idx);
  }, { refineDefault: false });
}

/** Subdivide every triangle `levels` times and relax the result (Taubin) for a smoother, denser mesh. */
export function subdivide(target, o = {}) {
  return runOp(target, 'subdivide', o, ['levels', 'relax'], (ctx) => {
    let { pos, idx } = ctx;
    for (let l = 0; l < Math.max(1, Math.min(4, Math.round(o.levels ?? 1))); l++) {
      if (idx.length / 3 * 4 > MAX_TRIS) break;
      ({ pos, idx } = refine(pos, idx, 1e-9, MAX_TRIS * 2));
    }
    ctx.pos = pos; ctx.idx = idx;
    if (o.relax !== false) {
      const adj = adjacency(pos.length / 3, idx);
      const tmp = new Float32Array(pos.length);
      for (let it = 0; it < 2; it++) {
        const f = it === 0 ? 0.4 : -0.42;
        for (let i = 0; i < adj.length; i++) {
          const nb = adj[i]; let x = 0, y = 0, z = 0;
          for (const j of nb) { x += pos[j * 3]; y += pos[j * 3 + 1]; z += pos[j * 3 + 2]; }
          const l = nb.length || 1; x /= l; y /= l; z /= l;
          tmp[i * 3] = pos[i * 3] + (x - pos[i * 3]) * f; tmp[i * 3 + 1] = pos[i * 3 + 1] + (y - pos[i * 3 + 1]) * f; tmp[i * 3 + 2] = pos[i * 3 + 2] + (z - pos[i * 3 + 2]) * f;
        }
        pos.set(tmp);
      }
    }
  }, { refineDefault: false });
}

/** Reverse triangle winding (fixes inside-out meshes). */
export function flipNormals(target) {
  return runOp(target, 'flipNormals', {}, [], (ctx) => {
    for (let i = 0; i < ctx.idx.length; i += 3) { const t = ctx.idx[i + 1]; ctx.idx[i + 1] = ctx.idx[i + 2]; ctx.idx[i + 2] = t; }
  }, { refineDefault: false });
}

/* ------------------------------------------------------------------ creating sculpt-ready meshes */

function finishMesh(pos, idx, kind, opts, name, crease) {
  const geom = build(Float32Array.from(pos), Uint32Array.from(idx), opts.smooth === false ? 30 * DEG : (crease ?? Math.PI));
  const part = buildPart(geom, kind, { name, ...opts });
  part._obj.userData.crease = opts.smooth === false ? 30 * DEG : (crease ?? Math.PI);
  part._obj.userData.sculpted = true;
  return part;
}

/** Smooth high-resolution ellipsoid made for sculpting. radius or size [w,h,d]; detail 2-10, default 5. */
export function blob(o = {}) {
  const size = Array.isArray(o.size) ? o.size : (o.size !== undefined ? [o.size, o.size, o.size] : null);
  const r = o.radius ?? 0.5;
  const g = new THREE.IcosahedronGeometry(0.5, Math.max(3, Math.min(30, Math.round((o.detail ?? 5) * 3))));
  const sx = size ? size[0] : r * 2, sy = size ? size[1] : r * 2, sz = size ? size[2] : r * 2;
  g.scale(sx, sy, sz);
  const { pos, idx } = weld(g);
  return finishMesh(pos, idx, 'Sculpt', { ...o, size: undefined, radius: undefined, detail: undefined }, o.name ?? 'Blob');
}

/** Raw mesh: vertices [[x,y,z]...] and faces [[a,b,c(,d...)]...] (counter-clockwise seen from outside). */
export function mesh(o = {}) {
  const V = o.vertices, F = o.faces ?? o.triangles;
  if (!Array.isArray(V) || V.length < 3 || !V.every(p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite))) throw new Error('mesh(): vertices must be an array of [x, y, z] numbers.');
  if (!Array.isArray(F) || !F.length) throw new Error('mesh(): faces must be an array of index arrays, e.g. [[0, 1, 2], [0, 2, 3]].');
  const idx = [];
  for (const f of F) {
    if (!Array.isArray(f) || f.length < 3 || f.some(i => !Number.isInteger(i) || i < 0 || i >= V.length)) throw new Error(`mesh(): bad face ${JSON.stringify(f)} (indices must be integers 0..${V.length - 1}).`);
    for (let k = 1; k < f.length - 1; k++) idx.push(f[0], f[k], f[k + 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(V.flat(), 3));
  g.setIndex(idx);
  const w = weld(g);
  return finishMesh(w.pos, w.idx, 'Sculpt', { ...o, vertices: undefined, faces: undefined, triangles: undefined }, o.name ?? 'Mesh', o.smooth === true ? Math.PI : DEFAULT_CREASE);
}

/** Parametric surface: fn(u, v) -> [x, y, z]. Options: u [0,1], v [0,1], uSteps, vSteps, closeU, closeV, thickness. */
export function surface(fn, o = {}) {
  if (typeof fn !== 'function') throw new Error('surface(fn, opts): fn must be a function (u, v) => [x, y, z].');
  const [u0, u1] = o.u ?? [0, 1], [v0, v1] = o.v ?? [0, 1];
  const nu = Math.max(2, Math.min(300, Math.round(o.uSteps ?? 40))), nv = Math.max(2, Math.min(300, Math.round(o.vSteps ?? 40)));
  const P = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const p = fn(u0 + (u1 - u0) * (i / nu), v0 + (v1 - v0) * (j / nv));
    if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite)) throw new Error(`surface(): fn(u, v) must return [x, y, z] numbers (got ${JSON.stringify(p)}).`);
    P.push(p[0], p[1], p[2]);
  }
  const idx = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    idx.push(a, b, d, a, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(idx);
  const w = weld(g); // welding closes seams automatically when the ends coincide
  let { pos, idx: ix } = w;
  if (o.thickness) {
    const tmp = finishMesh(pos, ix, 'Sculpt', { ...o, thickness: undefined, u: undefined, v: undefined }, o.name ?? 'Surface', o.smooth === false ? 30 * DEG : Math.PI);
    thicken(tmp, { thickness: o.thickness, refine: false, smooth: o.smooth !== false });
    return tmp;
  }
  const part = finishMesh(pos, ix, 'Sculpt', { ...o, thickness: undefined, u: undefined, v: undefined }, o.name ?? 'Surface', o.smooth === false ? 30 * DEG : Math.PI);
  part._obj.material.side = THREE.DoubleSide;
  return part;
}

/** Terrain / relief: fn(x, z) -> height. size [w, d], res = grid cells, base = flat bottom height (closes the block). */
export function heightfield(fn, o = {}) {
  if (typeof fn !== 'function') throw new Error('heightfield(fn, opts): fn must be a function (x, z) => height.');
  const [W, D] = Array.isArray(o.size) ? o.size : [o.size ?? 4, o.size ?? 4];
  const [nx, nz] = Array.isArray(o.res) ? o.res : [o.res ?? 48, o.res ?? 48];
  const NX = Math.max(2, Math.min(300, nx)), NZ = Math.max(2, Math.min(300, nz));
  const pos = [], idx = [];
  const at = (i, j) => j * (NX + 1) + i;
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const x = -W / 2 + W * (i / NX), z = -D / 2 + D * (j / NZ);
    const h = Number(fn(x, z));
    if (!Number.isFinite(h)) throw new Error(`heightfield(): fn(${x.toFixed(2)}, ${z.toFixed(2)}) returned ${h}; it must return a number.`);
    pos.push(x, h, z);
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
    idx.push(a, c, d, a, d, b);
  }
  if (o.base !== undefined) {
    const base = Number(o.base);
    const ring = [];
    for (let i = 0; i <= NX; i++) ring.push(at(i, 0));
    for (let j = 1; j <= NZ; j++) ring.push(at(NX, j));
    for (let i = NX - 1; i >= 0; i--) ring.push(at(i, NZ));
    for (let j = NZ - 1; j >= 1; j--) ring.push(at(0, j));
    const start = pos.length / 3;
    for (const r of ring) pos.push(pos[r * 3], base, pos[r * 3 + 2]);
    const cIdx = start + ring.length; pos.push(0, base, 0);
    for (let k = 0; k < ring.length; k++) {
      const k2 = (k + 1) % ring.length;
      idx.push(ring[k], start + k, start + k2, ring[k], start + k2, ring[k2]);
      idx.push(cIdx, start + k2, start + k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const w = weld(g);
  return finishMesh(w.pos, w.idx, 'Sculpt', { ...o, size: undefined, res: undefined, base: undefined }, o.name ?? 'Terrain', o.smooth === false ? 30 * DEG : 70 * DEG);
}

const CORNER = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const EDGE = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];

/**
 * Mesh a signed distance field with marching cubes. fn(x, y, z) < 0 means inside.
 * Options: bounds [[x0,y0,z0],[x1,y1,z1]], res (cells along the longest side, default 48, max 160).
 */
export function sdf(fn, o = {}) {
  if (typeof fn !== 'function') throw new Error('sdf(fn, opts): fn must be a function (x, y, z) => distance (negative inside).');
  const b = o.bounds;
  if (!Array.isArray(b) || b.length !== 2 || b.some(p => !Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite))) throw new Error('sdf(): bounds must be [[xmin,ymin,zmin],[xmax,ymax,zmax]] enclosing the shape.');
  const mn = new THREE.Vector3(...b[0]), mx = new THREE.Vector3(...b[1]);
  const span = mx.clone().sub(mn);
  if (span.x <= 0 || span.y <= 0 || span.z <= 0) throw new Error('sdf(): bounds max must be greater than min on every axis.');
  const res = Math.max(8, Math.min(160, Math.round(o.res ?? 48)));
  const h = Math.max(span.x, span.y, span.z) / res;
  const nx = Math.ceil(span.x / h), ny = Math.ceil(span.y / h), nz = Math.ceil(span.z / h);
  const sx = nx + 1, sy = ny + 1;
  const field = new Float32Array(sx * sy * (nz + 1));
  const iso = o.level ?? 0;
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const v = Number(fn(mn.x + i * h, mn.y + j * h, mn.z + k * h));
    field[i + j * sx + k * sx * sy] = Number.isFinite(v) ? v : 1;
  }
  const pos = [], idx = [], cache = new Map();
  const vert = (i, j, k, ea, eb) => {
    const a = CORNER[ea], bq = CORNER[eb];
    const ai = i + a[0], aj = j + a[1], ak = k + a[2], bi = i + bq[0], bj = j + bq[1], bk = k + bq[2];
    const ia = ai + aj * sx + ak * sx * sy, ib = bi + bj * sx + bk * sx * sy;
    const key = ia < ib ? ia * 16777216 + ib : ib * 16777216 + ia;
    let id = cache.get(key);
    if (id !== undefined) return id;
    const fa = field[ia] - iso, fb = field[ib] - iso;
    const t = Math.abs(fa - fb) < 1e-12 ? 0.5 : fa / (fa - fb);
    pos.push(mn.x + (ai + (bi - ai) * t) * h, mn.y + (aj + (bj - aj) * t) * h, mn.z + (ak + (bk - ak) * t) * h);
    id = pos.length / 3 - 1; cache.set(key, id);
    return id;
  };
  const cv = new Array(8);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let cube = 0;
    for (let c = 0; c < 8; c++) { const q = CORNER[c]; cv[c] = field[(i + q[0]) + (j + q[1]) * sx + (k + q[2]) * sx * sy] - iso; if (cv[c] < 0) cube |= 1 << c; }
    if (!edgeTable[cube]) continue;
    for (let t = cube * 16; triTable[t] !== -1 && t < cube * 16 + 16; t += 3) {
      const e0 = EDGE[triTable[t]], e1 = EDGE[triTable[t + 1]], e2 = EDGE[triTable[t + 2]];
      idx.push(vert(i, j, k, e0[0], e0[1]), vert(i, j, k, e1[0], e1[1]), vert(i, j, k, e2[0], e2[1]));
    }
  }
  if (!idx.length) throw new Error('sdf(): the field has no surface inside bounds (is fn negative somewhere inside them?).');
  // Make winding point outward regardless of table orientation: signed volume must be positive.
  let vol = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, bb = idx[t + 1] * 3, c = idx[t + 2] * 3;
    vol += (pos[a] * (pos[bb + 1] * pos[c + 2] - pos[bb + 2] * pos[c + 1]) - pos[a + 1] * (pos[bb] * pos[c + 2] - pos[bb + 2] * pos[c]) + pos[a + 2] * (pos[bb] * pos[c + 1] - pos[bb + 1] * pos[c]));
  }
  if (vol < 0) for (let t = 0; t < idx.length; t += 3) { const s = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = s; }
  return finishMesh(pos, idx, 'Sculpt', { ...o, bounds: undefined, res: undefined, level: undefined }, o.name ?? 'Implicit', o.smooth === false ? 30 * DEG : Math.PI);
}

/** Organic merged blobs: balls = [{ pos: [x,y,z], radius, strength? }]. */
export function metaballs(balls, o = {}) {
  if (!Array.isArray(balls) || !balls.length) throw new Error('metaballs(balls): pass an array like [{ pos: [0,0,0], radius: 0.5 }, ...].');
  const B = balls.map((b, i) => {
    if (!b || !Array.isArray(b.pos) || b.pos.length !== 3 || !Number.isFinite(b.radius) || b.radius <= 0) throw new Error(`metaballs(): ball ${i} needs pos [x,y,z] and a positive radius.`);
    return { p: b.pos, r: b.radius, s: b.strength ?? 1 };
  });
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const b of B) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], b.p[k] - b.r * 2.2); mx[k] = Math.max(mx[k], b.p[k] + b.r * 2.2); }
  const f = (x, y, z) => {
    let sum = 0;
    for (const b of B) sum += b.s * (b.r * b.r) / ((x - b.p[0]) ** 2 + (y - b.p[1]) ** 2 + (z - b.p[2]) ** 2 + 1e-9);
    return 1 - sum;
  };
  return sdf(f, { res: 56, ...o, bounds: [mn, mx], name: o.name ?? 'Metaballs' });
}

/* ------------------------------------------------------------------ SDF helper maths for sdf() scripts */

export const sdfHelpers = {
  sdSphere: (x, y, z, c, r) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r,
  sdBox: (x, y, z, c, s, round = 0) => {
    const qx = Math.abs(x - c[0]) - s[0] / 2 + round, qy = Math.abs(y - c[1]) - s[1] / 2 + round, qz = Math.abs(z - c[2]) - s[2] / 2 + round;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - round;
  },
  sdCapsule: (x, y, z, a, b, r) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2], bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
    const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1)));
    return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - r;
  },
  sdTorus: (x, y, z, c, R, r) => Math.hypot(Math.hypot(x - c[0], z - c[2]) - R, y - c[1]) - r,
  sdCylinder: (x, y, z, c, r, h) => {
    const dx = Math.hypot(x - c[0], z - c[2]) - r, dy = Math.abs(y - c[1]) - h / 2;
    return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  },
  smin: (a, b, k = 0.2) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; },
  smax: (a, b, k = 0.2) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; },
};

/** Vertex / triangle counts and bounds for a part (handy for logging while sculpting). */
export function meshStats(target) {
  let verts = 0, tris = 0;
  for (const m of meshesOf(target, 'meshStats')) {
    verts += m.geometry.attributes.position.count;
    tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
  }
  return { vertices: verts, triangles: tris };
}

export const BRUSH_METHODS = { grab, inflate, pinch, flatten, smooth, noise, twist, bend, taper, wave, shear, spherify, thicken, subdivide, flipNormals };

/** Install chainable methods (part.twist({...}).noise({...})) on every part handle. */
export function installSculptMethods() {
  for (const [name, fn] of Object.entries(BRUSH_METHODS)) {
    if (NodeHandle.prototype[name]) continue;
    NodeHandle.prototype[name] = function (o) { fn(this, o); return this; };
  }
  if (!NodeHandle.prototype.displace) NodeHandle.prototype.displace = function (f, o) { displace(this, f, o); return this; };
}

export function sculptAPI() {
  installSculptMethods();
  return { ...BRUSH_METHODS, displace, blob, mesh, surface, heightfield, sdf, metaballs, meshStats, ...sdfHelpers };
}
