// Shape library for the Studio editor.
//
// Every entry returns a centred BufferGeometry so a shape can be dropped anywhere, rotated about
// its own middle and scaled freely. Detail is a multiplier the editor exposes as Resolution, which
// keeps low-poly drafts genuinely low-poly instead of always building dense primitives.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  makeRoundedBoxGeometry, makeWedgeGeometry, makeCornerWedgeGeometry, makeDomeGeometry,
  makeRingGeometry, makeArchGeometry, makeGearGeometry, makePipeGeometry, makeTrussGeometry,
} from '../engine/geometry.js';

const seg = (base, detail) => Math.max(6, Math.round(base * detail));

function centre(geom) {
  geom.computeBoundingBox();
  const c = new THREE.Vector3();
  geom.boundingBox.getCenter(c);
  geom.translate(-c.x, -c.y, -c.z);
  return geom;
}

function extrude(points, depth, holes = []) {
  const shape = new THREE.Shape();
  points.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  shape.closePath();
  for (const hole of holes) {
    const path = new THREE.Path();
    hole.forEach(([x, y], i) => (i === 0 ? path.moveTo(x, y) : path.lineTo(x, y)));
    path.closePath();
    shape.holes.push(path);
  }
  return centre(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }));
}

function starGeometry(detail) {
  const n = 5, ro = 0.55, ri = 0.24;
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 === 0 ? ro : ri;
    const a = (i / (n * 2)) * Math.PI * 2 + Math.PI / 2;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return extrude(pts, 0.16);
}

function stairsGeometry(detail) {
  const steps = Math.max(3, Math.round(6 * Math.min(1.5, detail)));
  const rise = 0.16, run = 0.26, width = 1;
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
  return centre(g);
}

function helixGeometry(detail) {
  const radius = 0.42, pitch = 0.22, turns = 3.5;
  const steps = Math.max(16, Math.round(turns * 24 * detail));
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * turns * Math.PI * 2;
    pts.push([Math.cos(a) * radius, (i / steps) * turns * pitch - 0.4, Math.sin(a) * radius]);
  }
  return centre(makePipeGeometry(pts, 0.05, Math.min(240, steps * 2), seg(8, detail), false));
}

function frameGeometry() {
  const w = 1, h = 0.8, b = 0.14;
  return extrude(
    [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]],
    0.1,
    [[[-w / 2 + b, -h / 2 + b], [w / 2 - b, -h / 2 + b], [w / 2 - b, h / 2 - b], [-w / 2 + b, h / 2 - b]]],
  );
}

function bracketGeometry() {
  const w = 0.8, h = 0.8, t = 0.14, d = 0.3;
  const x = w / 2, y = h / 2;
  return extrude([[-x, -y], [x, -y], [x, -y + t], [-x + t, -y + t], [-x + t, y], [-x, y]], d);
}

function arrowGeometry() {
  const L = 1, sw = 0.12, hl = 0.34, hw = 0.26;
  const x0 = -L / 2, xh = L / 2 - hl;
  return extrude([[x0, -sw], [xh, -sw], [xh, -hw], [L / 2, 0], [xh, hw], [xh, sw], [x0, sw]], 0.14);
}

function crossGeometry() {
  const s = 0.9, a = 0.16;
  return extrude([[-a, -s / 2], [a, -s / 2], [a, -a], [s / 2, -a], [s / 2, a], [a, a], [a, s / 2], [-a, s / 2], [-a, a], [-s / 2, a], [-s / 2, -a], [-a, -a]], 0.16);
}

function boltGeometry(detail) {
  const shank = new THREE.CylinderGeometry(0.1, 0.1, 0.55, seg(16, detail));
  shank.translate(0, -0.12, 0);
  const head = new THREE.CylinderGeometry(0.19, 0.19, 0.12, 6);
  head.translate(0, 0.24, 0);
  return mergeGeometries([shank.toNonIndexed(), head.toNonIndexed()]);
}

function pipeGeometry(detail) {
  const pts = [[-0.45, -0.35, 0], [-0.45, 0.25, 0], [0.15, 0.25, 0], [0.15, 0.25, -0.3]];
  return centre(makePipeGeometry(pts, 0.09, seg(28, detail), seg(12, detail), false));
}

export const SHAPE_GROUPS = [
  { id: 'basic', label: 'Basic' },
  { id: 'round', label: 'Round' },
  { id: 'structure', label: 'Structure' },
  { id: 'detail', label: 'Detail' },
];

export const SHAPES = [
  { id: 'box', name: 'Box', icon: 'box', group: 'basic', build: (d) => new THREE.BoxGeometry(1, 1, 1) },
  { id: 'roundBox', name: 'Round box', icon: 'roundBox', group: 'basic', build: (d) => makeRoundedBoxGeometry(1, 1, 1, 0.12, Math.max(2, Math.round(4 * d))) },
  { id: 'slab', name: 'Slab', icon: 'floor', group: 'basic', build: (d) => new THREE.BoxGeometry(1.2, 0.06, 0.8) },
  { id: 'wedge', name: 'Wedge', icon: 'wedge', group: 'basic', build: (d) => makeWedgeGeometry(1, 1, 1) },
  { id: 'cornerWedge', name: 'Corner wedge', icon: 'wedge', group: 'basic', build: (d) => makeCornerWedgeGeometry(1, 1, 1) },
  { id: 'prism', name: 'Hex prism', icon: 'prism', group: 'basic', build: (d) => new THREE.CylinderGeometry(0.5, 0.5, 1, 6) },
  { id: 'pyramid', name: 'Pyramid', icon: 'pyramid', group: 'basic', build: (d) => { const g = new THREE.ConeGeometry(0.55, 1, 4); g.rotateY(Math.PI / 4); return g; } },

  { id: 'sphere', name: 'Sphere', icon: 'sphere', group: 'round', build: (d) => new THREE.SphereGeometry(0.5, seg(24, d), seg(16, d)) },
  { id: 'dome', name: 'Dome', icon: 'dome', group: 'round', build: (d) => makeDomeGeometry(0.5, 0.5, seg(28, d)) },
  { id: 'cylinder', name: 'Cylinder', icon: 'cylinder', group: 'round', build: (d) => new THREE.CylinderGeometry(0.5, 0.5, 1, seg(24, d)) },
  { id: 'cone', name: 'Cone', icon: 'cone', group: 'round', build: (d) => new THREE.ConeGeometry(0.5, 1, seg(24, d)) },
  { id: 'capsule', name: 'Capsule', icon: 'capsule', group: 'round', build: (d) => new THREE.CapsuleGeometry(0.28, 0.5, Math.max(4, Math.round(8 * d)), seg(16, d)) },
  { id: 'torus', name: 'Torus', icon: 'torus', group: 'round', build: (d) => new THREE.TorusGeometry(0.42, 0.14, seg(12, d), seg(32, d)) },
  { id: 'ring', name: 'Ring', icon: 'ring', group: 'round', build: (d) => makeRingGeometry(0.5, 0.32, 0.22, seg(32, d), 'y') },
  { id: 'disc', name: 'Disc', icon: 'ring', group: 'round', build: (d) => new THREE.CylinderGeometry(0.55, 0.55, 0.08, seg(32, d)) },
  { id: 'polyhedron', name: 'Crystal', icon: 'polyhedron', group: 'round', build: (d) => new THREE.IcosahedronGeometry(0.55, 0) },

  { id: 'arch', name: 'Arch', icon: 'arch', group: 'structure', build: (d) => makeArchGeometry(1.1, 1.2, 0.4, 0.28, seg(20, d)) },
  { id: 'truss', name: 'Truss', icon: 'frameShape', group: 'structure', build: (d) => makeTrussGeometry(0.6, 1.3, 0.6, 0.05) },
  { id: 'stairs', name: 'Stairs', icon: 'stairs', group: 'structure', build: (d) => stairsGeometry(d) },
  { id: 'helix', name: 'Coil', icon: 'helix', group: 'structure', build: (d) => helixGeometry(d) },
  { id: 'pipe', name: 'Pipe', icon: 'pipe', group: 'structure', build: (d) => pipeGeometry(d) },
  { id: 'gear', name: 'Gear', icon: 'gear', group: 'structure', build: (d) => makeGearGeometry(12, 0.5, 0.09, 0.16, 0.12, 'z') },

  { id: 'frame', name: 'Frame', icon: 'frameShape', group: 'detail', build: () => frameGeometry() },
  { id: 'bracket', name: 'Bracket', icon: 'bracket', group: 'detail', build: () => bracketGeometry() },
  { id: 'arrow', name: 'Arrow', icon: 'arrow', group: 'detail', build: () => arrowGeometry() },
  { id: 'cross', name: 'Cross', icon: 'cross', group: 'detail', build: () => crossGeometry() },
  { id: 'star', name: 'Star', icon: 'star', group: 'detail', build: () => starGeometry() },
  { id: 'bolt', name: 'Bolt', icon: 'bolt', group: 'detail', build: (d) => boltGeometry(d) },
];

export const SHAPE_IDS = SHAPES.map((s) => s.id);

export function shapeById(id) {
  return SHAPES.find((s) => s.id === id) || null;
}

/** Build a fresh geometry for a shape id. Unknown ids fall back to a box. */
export function makeShapeGeometry(id, detail = 1) {
  const shape = shapeById(id);
  const g = shape ? shape.build(Math.max(0.4, Math.min(2, detail))) : new THREE.BoxGeometry(1, 1, 1);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}
