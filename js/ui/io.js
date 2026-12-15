import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { PLYExporter } from 'three/addons/exporters/PLYExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { modelRoot, NodeHandle, nextId } from '../engine/scene-graph.js';
import { createMaterial } from '../engine/materials.js';
import { ensureCSGReady } from '../engine/geometry.js';
import { selectionBox, applyEnv, view, canvas, renderFrame, frameObject, updateSelectionHelper, renderer } from '../render/stage.js';
import { clearScene, refreshAll } from '../scene-ops.js';
import { runScript } from '../runner.js';
import { showToast, downloadBlob } from './toast.js';
import { autoOptimise } from '../engine/optimise.js';
import { AI_SPEC } from '../data/spec.js';

const $ = (id) => document.getElementById(id);

/** Scene copy without the red "negative" ghost cutters, so exports contain only real solids. */
function exportScene() {
  const copy = modelRoot.clone(true);
  const ghosts = [];
  copy.traverse(o => { if (o.isMesh && o.userData.isNegative) ghosts.push(o); });
  ghosts.forEach(g => g.parent?.remove(g));
  return copy;
}

function bind(id, fn) {
  $(id).addEventListener('click', async () => {
    try { await fn(); } catch (err) { console.error(err); showToast(`Export failed: ${err.message || err}`); }
  });
}

const gltf = (binary) => () => new Promise((resolve, reject) => {
  new GLTFExporter().parse(exportScene(), res => {
    downloadBlob(binary
      ? new Blob([res], { type: 'model/gltf-binary' })
      : new Blob([JSON.stringify(res, null, 2)], { type: 'application/json' }), binary ? 'model.glb' : 'model.gltf');
    resolve();
  }, reject, { binary });
});

export function initIO() {
  bind('expGLB', gltf(true));
  bind('expGLTF', gltf(false));
  bind('expOBJ', () => downloadBlob(new Blob([new OBJExporter().parse(exportScene())], { type: 'text/plain' }), 'model.obj'));
  bind('expSTL', () => downloadBlob(new Blob([new STLExporter().parse(exportScene(), { binary: true })], { type: 'application/octet-stream' }), 'model.stl'));
  bind('expPLY', () => new Promise(resolve => {
    new PLYExporter().parse(exportScene(), res => {
      downloadBlob(new Blob([res], { type: 'application/octet-stream' }), 'model.ply');
      resolve();
    }, { binary: true });
  }));
  bind('expJSON', () => {
    const bundle = { version: 1, env: view.env, script: $('codeEditor').value, scene: modelRoot.toJSON() };
    downloadBlob(new Blob([JSON.stringify(bundle)], { type: 'application/json' }), 'project-bundle.json');
  });
  bind('expJS', () => downloadBlob(new Blob([$('codeEditor').value], { type: 'text/javascript' }), 'model-script.js'));
  bind('expPNG', () => {
    selectionBox.visible = false;
    renderFrame(true);
    canvas.toBlob(blob => {
      if (blob) downloadBlob(blob, 'studio-render.png');
      updateSelectionHelper();
    }, 'image/png');
  });

  bind('btnDownloadSpec', () => downloadBlob(new Blob([AI_SPEC.text], { type: 'text/plain;charset=utf-8' }), 'ai-3d-modeling-spec.txt'));
  bind('btnCopySpec', async () => {
    try {
      await navigator.clipboard.writeText(AI_SPEC.text);
    } catch {
      const ta = $('specPreview');
      ta.select();
      document.execCommand('copy');
    }
    showToast('Copied AI spec to clipboard');
  });

  const dropZone = $('dropZone');
  const fileInput = $('fileInput');
  dropZone.addEventListener('click', () => fileInput.click());
  dropZone.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } });
  fileInput.addEventListener('change', () => { if (fileInput.files.length) importFiles([...fileInput.files]); fileInput.value = ''; });
  ['dragover', 'dragenter'].forEach(ev => window.addEventListener(ev, e => { e.preventDefault(); dropZone.classList.add('dragover'); }));
  ['dragleave', 'drop'].forEach(ev => window.addEventListener(ev, e => { e.preventDefault(); dropZone.classList.remove('dragover'); }));
  window.addEventListener('drop', e => { if (e.dataTransfer?.files?.length) importFiles([...e.dataTransfer.files]); });
}

// Textures and material side-cars that travel with a model. Dropping them alongside the model
// (OBJ + MTL + JPG, glTF + BIN + PNG, FBX + textures) keeps the authored materials instead of
// falling back to a plain bench material.
const AUX_EXT = new Set(['mtl', 'bin', 'png', 'jpg', 'jpeg', 'webp', 'tga', 'bmp', 'gif', 'ktx2', 'avif', 'hdr', 'exr', 'tif', 'tiff']);
const extOf = (file) => file.name.split('.').pop().toLowerCase();

// Blob URLs must outlive the loaders' async image fetches, so they are released on the next import
// rather than straight away.
let assetUrls = [];
function releaseAssets() {
  assetUrls.forEach((url) => { try { URL.revokeObjectURL(url); } catch { /* ignore */ } });
  assetUrls = [];
}

/** Loading manager that resolves relative texture/bin paths to the dropped files by name or path. */
function makeManager(aux) {
  const map = new Map();
  for (const file of aux) {
    const url = URL.createObjectURL(file);
    assetUrls.push(url);
    map.set(file.name.toLowerCase(), url);
    const path = (file.webkitRelativePath || '').toLowerCase();
    if (path) map.set(path, url);
  }
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    if (/^(data:|blob:|https?:)/i.test(url)) return url;
    const clean = decodeURIComponent(url.split(/[?#]/)[0]).replace(/^\.\//, '');
    const base = clean.split('/').pop().toLowerCase();
    return map.get(clean.toLowerCase()) || map.get(base) || url;
  });
  return manager;
}

export async function importFiles(files) {
  const list = (files || []).filter((f) => f && f.name);
  if (!list.length) return;
  const aux = list.filter((f) => AUX_EXT.has(extOf(f)));
  const primary = list.filter((f) => !AUX_EXT.has(extOf(f)));
  releaseAssets();
  if (!primary.length) {
    showToast('Those are textures or a material file — add the model they belong to');
    return;
  }
  const manager = makeManager(aux);
  for (const file of primary) {
    await importOne(file, aux, manager);
  }
  document.dispatchEvent(new CustomEvent('close-modals'));
}

async function importOne(file, aux, manager) {
  const ext = extOf(file);
  try {
    if (ext === 'js' || ext === 'txt') {
      const text = await file.text();
      $('codeEditor').value = text;
      document.dispatchEvent(new CustomEvent('open-panel', { detail: 'cmd' }));
      await runScript(text);
      showToast(`Loaded script ${file.name}`);
    } else if (ext === 'json') {
      const data = JSON.parse(await file.text());
      if (data.env) applyEnv(data.env);
      if (data.script) {
        $('codeEditor').value = data.script;
        await runScript(data.script);
      } else if (data.scene) {
        clearScene();
        const loaded = new THREE.ObjectLoader().parse(data.scene);
        while (loaded.children.length) {
          const ch = loaded.children[0];
          modelRoot.add(ch);
          ch.traverse(o => new NodeHandle(o));
        }
        refreshAll();
        frameObject(modelRoot);
      } else {
        throw new Error('JSON has neither a script nor a scene');
      }
      showToast(`Imported ${file.name}`);
    } else if (ext === 'glb' || ext === 'gltf') {
      const buf = await file.arrayBuffer();
      const res = await new Promise((ok, fail) => new GLTFLoader(manager).parse(buf, '', ok, fail));
      normalizeImportedObject(res.scene, file.name);
    } else if (ext === 'obj') {
      // A dropped .mtl gives OBJ the materials and texture maps it was authored with.
      const mtlFile = aux.find((f) => extOf(f) === 'mtl');
      const loader = new OBJLoader(manager);
      if (mtlFile) {
        const { MTLLoader } = await import('three/addons/loaders/MTLLoader.js');
        const materials = new MTLLoader(manager).parse(await mtlFile.text(), '');
        materials.preload();
        loader.setMaterials(materials);
      }
      normalizeImportedObject(loader.parse(await file.text()), file.name);
    } else if (ext === 'fbx') {
      // Lazy-loaded so the app start stays light; FBX keeps embedded textures and skinning.
      const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js');
      normalizeImportedObject(new FBXLoader(manager).parse(await file.arrayBuffer(), ''), file.name);
    } else if (ext === 'dae') {
      const { ColladaLoader } = await import('three/addons/loaders/ColladaLoader.js');
      const res = new ColladaLoader(manager).parse(await file.text(), '');
      normalizeImportedObject(res.scene, file.name);
    } else if (ext === '3mf') {
      const { ThreeMFLoader } = await import('three/addons/loaders/3MFLoader.js');
      normalizeImportedObject(new ThreeMFLoader(manager).parse(await file.arrayBuffer()), file.name);
    } else if (ext === 'stl' || ext === 'ply') {
      const buf = await file.arrayBuffer();
      const geom = ensureCSGReady(ext === 'stl' ? new STLLoader(manager).parse(buf) : new PLYLoader(manager).parse(buf));
      const mesh = new THREE.Mesh(geom, createMaterial('plastic', '#dce2ec'));
      mesh.name = file.name.replace(/\.[^.]+$/, '');
      normalizeImportedObject(mesh, file.name);
    } else {
      showToast(`Unsupported format: .${ext}`);
    }
  } catch (err) {
    console.error(err);
    showToast(`Import failed: ${err.message}`);
  }
}

/** Best-guess bench material for an imported material, used for badges and later edits. */
function guessMatType(m) {
  if (!m) return 'plastic';
  if ((m.transmission ?? 0) > 0.2) return 'glass';
  if ((m.metalness ?? 0) > 0.6) return 'metal';
  if ((m.roughness ?? 1) > 0.85) return 'rubber';
  return 'plastic';
}

// Colour maps must be sRGB or textures import washed out, and every map gets the widest
// anisotropic filtering the GPU offers so they stay sharp at grazing angles.
const SRGB_MAPS = ['map', 'emissiveMap', 'specularMap', 'sheenColorMap'];
const TEXTURE_MAPS = [...SRGB_MAPS, 'normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'aoMap',
  'alphaMap', 'displacementMap', 'lightMap', 'clearcoatMap', 'clearcoatNormalMap',
  'clearcoatRoughnessMap', 'iridescenceMap', 'iridescenceThicknessMap', 'transmissionMap',
  'thicknessMap', 'specularIntensityMap', 'anisotropyMap'];

function tuneTextures(material) {
  const maxAniso = Math.min(16, renderer?.capabilities?.getMaxAnisotropy?.() ?? 1);
  for (const key of TEXTURE_MAPS) {
    const tex = material[key];
    if (!tex) continue;
    if (SRGB_MAPS.includes(key) && 'colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
    if (maxAniso > 1) tex.anisotropy = Math.max(tex.anisotropy || 1, maxAniso);
    tex.needsUpdate = true;
  }
  material.needsUpdate = true;
}

export function normalizeImportedObject(obj, filename) {
  obj.name = obj.name || filename.replace(/\.[^.]+$/, '');
  obj.traverse(ch => {
    if (ch.isMesh) {
      // Keep the asset exactly as authored. Textured materials and skinned geometry are never
      // rebuilt, so FBX / Collada / 3MF models keep their maps, UVs and bones; plain meshes are
      // mapped onto the bench's nine physical materials so they match the studio look.
      const srcMat = Array.isArray(ch.material) ? ch.material[0] : ch.material;
      const textured = !!(srcMat && (srcMat.map || srcMat.normalMap || srcMat.emissiveMap || srcMat.alphaMap));
      if (textured && ch.material) {
        const keep = Array.isArray(ch.material) ? ch.material : [ch.material];
        keep.forEach(m => { if (m) { tuneTextures(m); m.userData = { ...m.userData, matType: guessMatType(m) }; } });
      } else {
        const col = srcMat?.color ? '#' + srcMat.color.getHexString() : '#dce2ec';
        const isMetal = (srcMat?.metalness ?? 0) > 0.5;
        const isGlass = (srcMat?.transmission ?? 0) > 0.2 || (srcMat?.opacity ?? 1) < 0.8;
        ch.material = createMaterial(isGlass ? 'glass' : (isMetal ? 'metal' : 'plastic'), col);
      }
      if (!ch.geometry.attributes.normal) ch.geometry.computeVertexNormals();
      ch.castShadow = true;
      ch.receiveShadow = true;
      ch.userData = { ...ch.userData, id: nextId(), kind: 'Imported', isNegative: false, isCSG: false };
    } else {
      ch.userData = { ...ch.userData, id: nextId(), kind: 'Group' };
    }
    new NodeHandle(ch);
  });
  modelRoot.add(obj);
  autoOptimise(modelRoot);
  refreshAll();
  frameObject(obj);
  showToast(`Imported ${filename}`);
}
