import * as THREE from 'three';

export function ensureCSGReady(geom) {
  let g = geom;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Remove tangent or extra mismatched attributes that can upset CSG merging
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
      g.deleteAttribute(attr);
    }
  }
  return g;
}

export function orientAxis(geom, axis = 'y', defaultAxis = 'y') {
  const a = String(axis || defaultAxis).toLowerCase();
  if (a === defaultAxis) return geom;
  if (defaultAxis === 'y') {
    if (a === 'x') geom.rotateZ(-Math.PI / 2);
    else if (a === 'z') geom.rotateX(Math.PI / 2);
  } else if (defaultAxis === 'z') {
    if (a === 'y') geom.rotateX(-Math.PI / 2);
    else if (a === 'x') geom.rotateY(Math.PI / 2);
  }
  return geom;
}

export function makeRoundedBoxGeometry(w, h, d, r = 0.08, segs = 4) {
  const rad = Math.max(0.001, Math.min(r, w * 0.48, h * 0.48, d * 0.48));
  // ExtrudeGeometry bevels grow OUTWARD from the outline, so the outline is inset by `rad`
  // to make the finished block exactly w x h x d.
  const iw = w - 2 * rad, ih = h - 2 * rad;
  const rc = Math.max(0.0005, Math.min(rad, iw / 2, ih / 2) * 0.999);
  const shape = new THREE.Shape();
  const x = -iw / 2, y = -ih / 2;
  shape.moveTo(x + rc, y);
  shape.lineTo(x + iw - rc, y);
  shape.quadraticCurveTo(x + iw, y, x + iw, y + rc);
  shape.lineTo(x + iw, y + ih - rc);
  shape.quadraticCurveTo(x + iw, y + ih, x + iw - rc, y + ih);
  shape.lineTo(x + rc, y + ih);
  shape.quadraticCurveTo(x, y + ih, x, y + ih - rc);
  shape.lineTo(x, y + rc);
  shape.quadraticCurveTo(x, y, x + rc, y);

  const innerDepth = Math.max(0.001, d - 2 * rad);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelSegments: Math.max(1, Math.round(segs)),
    steps: 1,
    bevelSize: rad,
    bevelThickness: rad,
    curveSegments: Math.max(2, Math.round(segs) * 2),
  });
  g.center();
  return ensureCSGReady(g);
}

export function makeWedgeGeometry(w = 1, h = 1, d = 1) {
  // Back vertical face at -Z, bottom at -Y, slopes down toward +Z
  const hw = w / 2, hh = h / 2, hd = d / 2;
  const p = [
    // Bottom face (y = -hh)
    -hw,-hh,-hd,  hw,-hh,-hd,  hw,-hh, hd,
    -hw,-hh,-hd,  hw,-hh, hd, -hw,-hh, hd,
    // Back face (z = -hd)
    -hw,-hh,-hd, -hw, hh,-hd,  hw, hh,-hd,
    -hw,-hh,-hd,  hw, hh,-hd,  hw,-hh,-hd,
    // Slope face
    -hw, hh,-hd, -hw,-hh, hd,  hw,-hh, hd,
    -hw, hh,-hd,  hw,-hh, hd,  hw, hh,-hd,
    // Left face (x = -hw)
    -hw,-hh,-hd, -hw,-hh, hd, -hw, hh,-hd,
    // Right face (x = +hw)
     hw,-hh,-hd,  hw, hh,-hd,  hw,-hh, hd,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  return ensureCSGReady(g);
}

export function makeCornerWedgeGeometry(w = 1, h = 1, d = 1) {
  // Peak at (+hw, +hh, -hd)
  const hw = w / 2, hh = h / 2, hd = d / 2;
  const A = [-hw, -hh, -hd];
  const B = [ hw, -hh, -hd];
  const C = [ hw, -hh,  hd];
  const D = [-hw, -hh,  hd];
  const P = [ hw,  hh, -hd];
  const tris = [
    // Bottom
    ...A, ...B, ...C,
    ...A, ...C, ...D,
    // Back (z = -hd)
    ...A, ...P, ...B,
    // Right (x = +hw)
    ...B, ...P, ...C,
    // Front-slope
    ...C, ...P, ...D,
    // Left-slope
    ...D, ...P, ...A,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3));
  g.computeVertexNormals();
  return ensureCSGReady(g);
}

export function makeDomeGeometry(radius = 0.5, height = null, segments = 32) {
  const h = height ?? radius;
  const pts = [];
  const steps = Math.max(8, Math.round(segments / 2));
  pts.push(new THREE.Vector2(0, 0));
  pts.push(new THREE.Vector2(radius, 0));
  for (let i = 1; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.cos(a) * radius, Math.sin(a) * h));
  }
  const g = new THREE.LatheGeometry(pts, Math.max(12, segments));
  g.center();
  return ensureCSGReady(g);
}

export function makeRingGeometry(outerR = 0.6, innerR = 0.4, height = 0.25, segments = 40, axis = 'y') {
  const rOut = Math.max(0.01, outerR);
  const rIn = Math.max(0.002, Math.min(innerR, rOut - 0.004));
  const shape = new THREE.Shape();
  shape.absarc(0, 0, rOut, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: Math.max(12, segments),
  });
  g.center();
  orientAxis(g, axis, 'z');
  return ensureCSGReady(g);
}

export function makeArchGeometry(width = 2, height = 1.5, depth = 0.4, thickness = 0.3, segments = 24) {
  const outerR = width / 2;
  const innerR = Math.max(0.05, outerR - thickness);
  const legH = Math.max(0.05, height - outerR);
  const shape = new THREE.Shape();
  shape.moveTo(-outerR, 0);
  shape.lineTo(-outerR, legH);
  shape.absarc(0, legH, outerR, Math.PI, 0, true);
  shape.lineTo(outerR, 0);
  shape.lineTo(innerR, 0);
  shape.lineTo(innerR, legH);
  shape.absarc(0, legH, innerR, 0, Math.PI, false);
  shape.lineTo(-innerR, 0);
  shape.closePath();

  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: Math.max(10, segments),
  });
  g.center();
  return ensureCSGReady(g);
}

export function makeGearGeometry(teeth = 16, radius = 0.6, toothDepth = 0.12, depth = 0.15, holeRadius = 0.15, axis = 'z') {
  const t = Math.max(4, Math.round(teeth));
  const rInner = Math.max(0.05, radius - toothDepth * 0.5);
  const rOuter = radius + toothDepth * 0.5;
  const shape = new THREE.Shape();
  const step = (Math.PI * 2) / t;
  for (let i = 0; i < t; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.18;
    const a2 = a0 + step * 0.32;
    const a3 = a0 + step * 0.68;
    const a4 = a0 + step * 0.82;
    const pts = [
      [Math.cos(a0) * rInner, Math.sin(a0) * rInner],
      [Math.cos(a1) * rInner, Math.sin(a1) * rInner],
      [Math.cos(a2) * rOuter, Math.sin(a2) * rOuter],
      [Math.cos(a3) * rOuter, Math.sin(a3) * rOuter],
      [Math.cos(a4) * rInner, Math.sin(a4) * rInner],
    ];
    if (i === 0) shape.moveTo(pts[0][0], pts[0][1]);
    else shape.lineTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) shape.lineTo(pts[k][0], pts[k][1]);
  }
  shape.closePath();
  if (holeRadius > 0.005 && holeRadius < rInner * 0.92) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, holeRadius, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 24 });
  g.center();
  orientAxis(g, axis, 'z');
  return ensureCSGReady(g);
}

export function makePipeGeometry(points = [[0,0,0],[0,1,0]], radius = 0.06, segments = 40, radialSegments = 16, closed = false) {
  const vecs = points.map(p => new THREE.Vector3(p[0], p[1], p[2]));
  const curve = new THREE.CatmullRomCurve3(vecs, closed, 'catmullrom', 0.35);
  const g = new THREE.TubeGeometry(curve, Math.max(8, segments), radius, Math.max(8, radialSegments), closed);
  if (!closed) {
    // Cap ends for clean watertight appearance
    const pos = g.attributes.position;
    const nonIdx = g.index ? g.toNonIndexed() : g;
    const arr = Array.from(nonIdx.attributes.position.array);
    const rs = Math.max(8, radialSegments);
    const ringLen = rs + 1;

    const addCap = (ringStartIdx, flip) => {
      const center = new THREE.Vector3();
      const ring = [];
      for (let i = 0; i < rs; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(pos, ringStartIdx + i);
        ring.push(v);
        center.add(v);
      }
      center.divideScalar(rs);
      for (let i = 0; i < rs; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % rs];
        if (flip) arr.push(center.x, center.y, center.z, b.x, b.y, b.z, a.x, a.y, a.z);
        else arr.push(center.x, center.y, center.z, a.x, a.y, a.z, b.x, b.y, b.z);
      }
    };
    addCap(0, true);
    addCap(Math.max(8, segments) * ringLen, false);
    const capped = new THREE.BufferGeometry();
    capped.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    capped.computeVertexNormals();
    return ensureCSGReady(capped);
  }
  return ensureCSGReady(g);
}

export function makeLoftGeometry(sections, closed = false) {
  if (!Array.isArray(sections) || sections.length < 2) {
    return ensureCSGReady(new THREE.BoxGeometry(1, 1, 1));
  }
  const nRings = sections.length;
  const nPts = sections[0].length;
  const tris = [];
  const pushTri = (a, b, c) => tris.push(a[0],a[1],a[2], b[0],b[1],b[2], c[0],c[1],c[2]);

  const ringCount = closed ? nRings : nRings - 1;
  for (let r = 0; r < ringCount; r++) {
    const r0 = sections[r];
    const r1 = sections[(r + 1) % nRings];
    for (let i = 0; i < nPts; i++) {
      const j = (i + 1) % nPts;
      pushTri(r0[i], r0[j], r1[j]);
      pushTri(r0[i], r1[j], r1[i]);
    }
  }
  if (!closed) {
    const cap = (ring, flip) => {
      const c = [0, 0, 0];
      for (const p of ring) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }
      c[0] /= ring.length; c[1] /= ring.length; c[2] /= ring.length;
      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length;
        if (flip) pushTri(c, ring[j], ring[i]);
        else pushTri(c, ring[i], ring[j]);
      }
    };
    cap(sections[0], true);
    cap(sections[nRings - 1], false);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3));
  g.computeVertexNormals();
  return ensureCSGReady(g);
}

export function mergeSimpleGeometries(geoms) {
  const positions = [];
  const normals = [];
  const uvs = [];
  for (const raw of geoms) {
    const g = ensureCSGReady(raw.index ? raw.toNonIndexed() : raw);
    positions.push(...g.attributes.position.array);
    normals.push(...g.attributes.normal.array);
    uvs.push(...g.attributes.uv.array);
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return merged;
}

export function makeTrussGeometry(w = 0.5, h = 2, d = 0.5, t = 0.05) {
  const geoms = [];
  const hw = w / 2 - t / 2, hd = d / 2 - t / 2, hh = h / 2;
  // 4 vertical rails
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const b = new THREE.BoxGeometry(t, h, t);
    b.translate(sx * hw, 0, sz * hd);
    geoms.push(b);
  }
  // Horizontal rungs & diagonals
  const bays = Math.max(1, Math.round(h / Math.max(w, d)));
  const bayH = h / bays;
  for (let i = 0; i <= bays; i++) {
    const y = -hh + i * bayH;
    const clampedY = Math.max(-hh + t/2, Math.min(hh - t/2, y));
    for (const sz of [-1, 1]) {
      const b = new THREE.BoxGeometry(w, t, t);
      b.translate(0, clampedY, sz * hd);
      geoms.push(b);
    }
    for (const sx of [-1, 1]) {
      const b = new THREE.BoxGeometry(t, t, d);
      b.translate(sx * hw, clampedY, 0);
      geoms.push(b);
    }
    if (i < bays) {
      const yMid = -hh + (i + 0.5) * bayH;
      const diagLenX = Math.hypot(w - t, bayH);
      const angX = Math.atan2(bayH, w - t) * (i % 2 === 0 ? 1 : -1);
      for (const sz of [-1, 1]) {
        const b = new THREE.BoxGeometry(diagLenX, t * 0.78, t * 0.78);
        b.rotateZ(angX);
        b.translate(0, yMid, sz * hd);
        geoms.push(b);
      }
      const diagLenZ = Math.hypot(d - t, bayH);
      const angZ = Math.atan2(bayH, d - t) * (i % 2 === 0 ? 1 : -1);
      for (const sx of [-1, 1]) {
        const b = new THREE.BoxGeometry(t * 0.78, t * 0.78, diagLenZ);
        b.rotateX(angZ);
        b.translate(sx * hw, yMid, 0);
        geoms.push(b);
      }
    }
  }
  return mergeSimpleGeometries(geoms);
}

