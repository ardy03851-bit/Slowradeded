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
import { selectionBox, applyEnv, view, canvas, renderFrame, frameObject, updateSelectionHelper } from '../render/stage.js';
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

export async function importFiles(files) {
  for (const file of files) {
    const ext = file.name.split('.').pop().toLowerCase();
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
        const res = await new Promise((ok, fail) => new GLTFLoader().parse(buf, '', ok, fail));
        normalizeImportedObject(res.scene, file.name);
      } else if (ext === 'obj') {
        normalizeImportedObject(new OBJLoader().parse(await file.text()), file.name);
      } else if (ext === 'fbx') {
        // Lazy-loaded so the app start stays light; FBX keeps embedded textures and skinning.
        const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js');
        normalizeImportedObject(new FBXLoader().parse(await file.arrayBuffer(), ''), file.name);
      } else if (ext === 'dae') {
        const { ColladaLoader } = await import('three/addons/loaders/ColladaLoader.js');
        const res = new ColladaLoader().parse(await file.text(), '');
        normalizeImportedObject(res.scene, file.name);
      } else if (ext === '3mf') {
        const { ThreeMFLoader } = await import('three/addons/loaders/3MFLoader.js');
        normalizeImportedObject(new ThreeMFLoader().parse(await file.arrayBuffer()), file.name);
      } else if (ext === 'stl' || ext === 'ply') {
        const buf = await file.arrayBuffer();
        const geom = ensureCSGReady(ext === 'stl' ? new STLLoader().parse(buf) : new PLYLoader().parse(buf));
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
  document.dispatchEvent(new CustomEvent('close-modals'));
}

/** Best-guess bench material for an imported material, used for badges and later edits. */
function guessMatType(m) {
  if (!m) return 'plastic';
  if ((m.transmission ?? 0) > 0.2) return 'glass';
  if ((m.metalness ?? 0) > 0.6) return 'metal';
  if ((m.roughness ?? 1) > 0.85) return 'rubber';
  return 'plastic';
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
        keep.forEach(m => { if (m) m.userData = { ...m.userData, matType: guessMatType(m) }; });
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
