import * as THREE from 'three';
import { Brush, Evaluator, ADDITION, SUBTRACTION, INTERSECTION } from 'three-bvh-csg';
import { createMaterial, createNegativeMaterial } from './materials.js';
import { ensureCSGReady } from './geometry.js';
import { modelRoot, nextId, NodeHandle, unwrap, getHandle, deepCloneNode, computeWorldBounds } from './scene-graph.js';

const csgEvaluator = new Evaluator();
csgEvaluator.useGroups = true;
csgEvaluator.consolidateGroups = true;
csgEvaluator.removeUnusedMaterials = true;

export function negateAPI(input) {
  const items = Array.isArray(input) ? input : [input];
  for (const item of items) {
    const obj = unwrap(item);
    if (!obj) continue;
    obj.traverse(ch => {
      if (ch.isMesh) {
        if (!ch.userData.isNegative) {
          ch.userData.savedMaterial = ch.material;
          ch.material = createNegativeMaterial();
          ch.userData.isNegative = true;
          ch.castShadow = false;
        }
      }
    });
  }
  return input;
}

export function unnegateNode(obj) {
  obj.traverse(ch => {
    if (ch.isMesh && ch.userData.isNegative) {
      if (ch.userData.savedMaterial) ch.material = ch.userData.savedMaterial;
      ch.userData.isNegative = false;
      const m = Array.isArray(ch.material) ? ch.material[0] : ch.material;
      ch.castShadow = m?.userData?.matType !== 'neon';
    }
  });
}

export function collectWorldBrushes(node) {
  const obj = unwrap(node);
  if (!obj) return [];
  obj.updateWorldMatrix(true, true);
  const brushes = [];
  obj.traverse(ch => {
    if (ch.isMesh && ch.geometry) {
      const geom = ensureCSGReady(ch.geometry.clone());
      // Apply world transform directly into brush via matrix
      const mat = ch.userData.isNegative && ch.userData.savedMaterial
        ? ch.userData.savedMaterial
        : ch.material;
      const b = new Brush(geom, mat);
      ch.matrixWorld.decompose(b.position, b.quaternion, b.scale);
      b.updateMatrixWorld(true);
      b.userData = { isNegative: Boolean(ch.userData.isNegative) };
      brushes.push(b);
    }
  });
  return brushes;
}

function finalizeCSGMesh(resultBrush, sourceObjects, kind, opts = {}) {
  const geom = ensureCSGReady(resultBrush.geometry);
  // The evaluator returns geometry in the local frame of the first brush: bake that transform so the result keeps its world position.
  resultBrush.updateMatrixWorld(true);
  geom.applyMatrix4(resultBrush.matrixWorld);
  // Recenter geometry around its bounding-box center so inspector transforms are clean!
  geom.computeBoundingBox();
  const center = new THREE.Vector3();
  geom.boundingBox.getCenter(center);
  geom.translate(-center.x, -center.y, -center.z);

  let finalMat = resultBrush.material;
  if (opts.usePartColor || opts.color || opts.mat) {
    const firstSrc = sourceObjects.find(o => o.isMesh && !o.userData.isNegative);
    const fallbackMat = firstSrc ? (Array.isArray(firstSrc.material) ? firstSrc.material[0] : firstSrc.material) : null;
    finalMat = createMaterial(
      opts.mat || fallbackMat?.userData?.matType || 'plastic',
      opts.color || fallbackMat?.userData?.baseColor || '#dce2ec',
      { roughness: opts.roughness, opacity: opts.opacity, glow: opts.glow }
    );
    geom.clearGroups();
  }

  const mesh = new THREE.Mesh(geom, finalMat);
  mesh.position.copy(center);
  mesh.name = opts.name || `${kind}_${nextId()}`;
  const primaryMat = Array.isArray(finalMat) ? finalMat[0] : finalMat;
  mesh.castShadow = primaryMat?.userData?.matType !== 'neon';
  mesh.receiveShadow = true;

  // Snapshot source objects in world space so `separate()` works non-destructively!
  const storedSources = [];
  for (const src of sourceObjects) {
    src.updateWorldMatrix(true, true);
    const parentWas = src.parent;
    const savedClone = deepCloneNode(src);
    // Bake world transform into savedClone
    src.matrixWorld.decompose(savedClone.position, savedClone.quaternion, savedClone.scale);
    savedClone.updateMatrixWorld(true);
    storedSources.push(savedClone);
    if (parentWas) parentWas.remove(src);
  }

  mesh.userData = {
    id: nextId(),
    kind,
    isCSG: true,
    isNegative: false,
    csgOp: kind,
    csgSources: storedSources,
    csgOriginCenter: center.clone(),
  };

  const handle = new NodeHandle(mesh);
  const parent = unwrap(opts.parent) || modelRoot;
  parent.add(mesh);
  mesh.updateMatrixWorld(true);
  return handle;
}

export function unionAPI(parts, opts = {}) {
  const list = (Array.isArray(parts) ? parts : [parts]).map(unwrap).filter(Boolean);
  if (list.length === 0) throw new Error('union() requires at least 1 part.');

  const allBrushes = [];
  for (const obj of list) allBrushes.push(...collectWorldBrushes(obj));

  const positives = allBrushes.filter(b => !b.userData.isNegative);
  const negatives = allBrushes.filter(b => b.userData.isNegative);
  if (positives.length === 0) throw new Error('union() requires at least 1 positive (non-negated) part.');

  csgEvaluator.useGroups = !(opts.usePartColor || opts.color || opts.mat);
  let acc = positives[0];
  for (let i = 1; i < positives.length; i++) {
    acc = csgEvaluator.evaluate(acc, positives[i], ADDITION);
    acc.updateMatrixWorld(true);
  }
  for (let i = 0; i < negatives.length; i++) {
    acc = csgEvaluator.evaluate(acc, negatives[i], SUBTRACTION);
    acc.updateMatrixWorld(true);
  }
  return finalizeCSGMesh(acc, list, 'Union', opts);
}

export function subtractAPI(base, cutters, opts = {}) {
  const baseObj = unwrap(base);
  const cutList = (Array.isArray(cutters) ? cutters : [cutters]).map(unwrap).filter(Boolean);
  if (!baseObj || cutList.length === 0) throw new Error('subtract() requires a base part and at least one cutter.');

  const baseBrushes = collectWorldBrushes(baseObj);
  if (!baseBrushes.length) throw new Error('subtract() base contains no meshes.');

  csgEvaluator.useGroups = !(opts.usePartColor || opts.color || opts.mat);
  let acc = baseBrushes[0];
  for (let i = 1; i < baseBrushes.length; i++) {
    acc = csgEvaluator.evaluate(acc, baseBrushes[i], ADDITION);
    acc.updateMatrixWorld(true);
  }
  for (const cObj of cutList) {
    const cBrushes = collectWorldBrushes(cObj);
    for (const cb of cBrushes) {
      acc = csgEvaluator.evaluate(acc, cb, SUBTRACTION);
      acc.updateMatrixWorld(true);
    }
  }
  // Mark cutters as negative in stored sources so `separate()` shows them cleanly as cutters!
  cutList.forEach(c => negateAPI(getHandle(c) || c));
  return finalizeCSGMesh(acc, [baseObj, ...cutList], 'Subtract', opts);
}

export function intersectAPI(partA, partB, opts = {}) {
  const objA = unwrap(partA);
  const objB = unwrap(partB);
  if (!objA || !objB) throw new Error('intersect() requires two parts.');
  const bA = collectWorldBrushes(objA);
  const bB = collectWorldBrushes(objB);
  if (!bA.length || !bB.length) throw new Error('intersect() inputs must contain meshes.');

  csgEvaluator.useGroups = !(opts.usePartColor || opts.color || opts.mat);
  let accA = bA[0];
  for (let i = 1; i < bA.length; i++) accA = csgEvaluator.evaluate(accA, bA[i], ADDITION);
  let accB = bB[0];
  for (let i = 1; i < bB.length; i++) accB = csgEvaluator.evaluate(accB, bB[i], ADDITION);

  const res = csgEvaluator.evaluate(accA, accB, INTERSECTION);
  return finalizeCSGMesh(res, [objA, objB], 'Intersect', opts);
}

export function hollowAPI(part, wallThickness = 0.08, opts = {}) {
  const obj = unwrap(part);
  if (!obj) throw new Error('hollow() requires a valid part.');
  const b = computeWorldBounds(obj);
  const t = Math.max(0.005, Number(wallThickness));
  const sx = Math.max(0.05, (b.size[0] - 2 * t) / Math.max(0.001, b.size[0]));
  const sy = Math.max(0.05, (b.size[1] - 2 * t) / Math.max(0.001, b.size[1]));
  const sz = Math.max(0.05, (b.size[2] - 2 * t) / Math.max(0.001, b.size[2]));

  const inner = deepCloneNode(obj);
  obj.updateWorldMatrix(true, true);
  obj.matrixWorld.decompose(inner.position, inner.quaternion, inner.scale);
  inner.scale.multiply(new THREE.Vector3(sx, sy, sz));

  // Optional open face extends inner cutter outward through that wall
  const open = opts.open ? String(opts.open).toLowerCase() : null;
  if (open === 'top') inner.position.y += t * 1.4;
  else if (open === 'bottom') inner.position.y -= t * 1.4;
  else if (open === 'front') inner.position.z += t * 1.4;
  else if (open === 'back') inner.position.z -= t * 1.4;
  else if (open === 'right') inner.position.x += t * 1.4;
  else if (open === 'left') inner.position.x -= t * 1.4;

  modelRoot.add(inner);
  inner.updateMatrixWorld(true);
  return subtractAPI(obj, inner, { ...opts, name: opts.name || `${obj.name}_Hollow` });
}

export function separateAPI(csgPart) {
  const obj = unwrap(csgPart);
  if (!obj || !obj.userData.isCSG || !obj.userData.csgSources?.length) {
    throw new Error('separate() can only be called on a CSG Union, Subtract, or Intersect part.');
  }
  const parent = obj.parent || modelRoot;
  obj.updateWorldMatrix(true, true);

  // Compute delta matrix if user moved/rotated/scaled the CSG solid after creation
  const origCenter = obj.userData.csgOriginCenter || new THREE.Vector3();
  const origMat = new THREE.Matrix4().makeTranslation(origCenter.x, origCenter.y, origCenter.z);
  const deltaMat = new THREE.Matrix4().multiplyMatrices(obj.matrixWorld, origMat.clone().invert());

  const restored = [];
  for (const src of obj.userData.csgSources) {
    const clone = deepCloneNode(src);
    clone.applyMatrix4(deltaMat);
    parent.add(clone);
    clone.updateMatrixWorld(true);
    restored.push(getHandle(clone));
  }
  parent.remove(obj);
  return restored;
}

