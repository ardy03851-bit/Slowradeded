// Material library for the Studio editor.
//
// Built on the bench's nine physical materials so the same shaders, environment reflections and
// bloom thresholds apply, then widened with a set of named looks (metals, stones, textiles,
// neons) that also carry sensible roughness and metalness starting points for the inspector.
import { createMaterial } from '../engine/materials.js';

export const MATERIAL_GROUPS = [
  { id: 'studio', label: 'Studio' },
  { id: 'metal', label: 'Metal' },
  { id: 'stone', label: 'Stone & clay' },
  { id: 'colour', label: 'Colour' },
  { id: 'soft', label: 'Soft' },
  { id: 'light', label: 'Light & glass' },
];

// mat = physical material family, color = swatch and starting colour.
export const MATERIAL_PRESETS = [
  { id: 'studio-white', name: 'Studio white', group: 'studio', mat: 'plastic', color: '#e9edf3', roughness: 0.3 },
  { id: 'graphite', name: 'Graphite', group: 'studio', mat: 'plastic', color: '#2b3038', roughness: 0.42 },
  { id: 'obsidian', name: 'Obsidian', group: 'studio', mat: 'plastic', color: '#14161b', roughness: 0.16 },
  { id: 'carbon', name: 'Carbon', group: 'studio', mat: 'plastic', color: '#1d2026', roughness: 0.56 },

  { id: 'chrome', name: 'Chrome', group: 'metal', mat: 'metal', color: '#e7eaf0', roughness: 0.06, metalness: 1 },
  { id: 'steel', name: 'Brushed steel', group: 'metal', mat: 'brushed', color: '#b9c0ca', roughness: 0.34 },
  { id: 'gunmetal', name: 'Gunmetal', group: 'metal', mat: 'metal', color: '#4d5560', roughness: 0.28, metalness: 0.95 },
  { id: 'titanium', name: 'Titanium', group: 'metal', mat: 'brushed', color: '#9aa2ad', roughness: 0.4 },
  { id: 'gold', name: 'Gold', group: 'metal', mat: 'metal', color: '#d9b46a', roughness: 0.2, metalness: 1 },
  { id: 'copper', name: 'Copper', group: 'metal', mat: 'metal', color: '#c07a52', roughness: 0.24, metalness: 1 },
  { id: 'bronze', name: 'Bronze', group: 'metal', mat: 'metal', color: '#9a6b3f', roughness: 0.32, metalness: 0.95 },

  { id: 'concrete', name: 'Concrete', group: 'stone', mat: 'plastic', color: '#8d8f8a', roughness: 0.82 },
  { id: 'terracotta', name: 'Terracotta', group: 'stone', mat: 'plastic', color: '#b46a4d', roughness: 0.68 },
  { id: 'sand', name: 'Sand', group: 'stone', mat: 'plastic', color: '#d8c29a', roughness: 0.7 },
  { id: 'slate', name: 'Slate', group: 'stone', mat: 'plastic', color: '#5a616b', roughness: 0.6 },
  { id: 'jade', name: 'Jade', group: 'stone', mat: 'pearl', color: '#4f9b82', roughness: 0.24 },

  { id: 'cobalt', name: 'Cobalt', group: 'colour', mat: 'metal', color: '#3f6fb5', roughness: 0.3, metalness: 0.7 },
  { id: 'crimson', name: 'Crimson', group: 'colour', mat: 'pearl', color: '#a8323c', roughness: 0.22 },
  { id: 'emerald', name: 'Emerald', group: 'colour', mat: 'pearl', color: '#2f7d63', roughness: 0.22 },
  { id: 'saffron', name: 'Saffron', group: 'colour', mat: 'plastic', color: '#d99a3c', roughness: 0.34 },
  { id: 'sage', name: 'Sage', group: 'colour', mat: 'plastic', color: '#8fa793', roughness: 0.45 },
  { id: 'pearl-white', name: 'Pearl white', group: 'colour', mat: 'pearl', color: '#f2eee6', roughness: 0.2 },

  { id: 'velvet', name: 'Velvet', group: 'soft', mat: 'fabric', color: '#5b3a63', roughness: 0.85 },
  { id: 'linen', name: 'Linen', group: 'soft', mat: 'fabric', color: '#cfc6b4', roughness: 0.88 },
  { id: 'leather', name: 'Leather', group: 'soft', mat: 'rubber', color: '#5a4436', roughness: 0.72 },
  { id: 'rubber', name: 'Rubber', group: 'soft', mat: 'rubber', color: '#23262b', roughness: 0.93 },
  { id: 'foam', name: 'Foam', group: 'soft', mat: 'rubber', color: '#cfd4da', roughness: 0.96 },

  { id: 'glass', name: 'Clear glass', group: 'light', mat: 'glass', color: '#cfe6ef', roughness: 0.04 },
  { id: 'frosted', name: 'Frosted', group: 'light', mat: 'frosted', color: '#dfe8ee', roughness: 0.5 },
  { id: 'neon-cyan', name: 'Neon cyan', group: 'light', mat: 'neon', color: '#5fe4de', glow: 2 },
  { id: 'neon-coral', name: 'Neon coral', group: 'light', mat: 'neon', color: '#ff7a5c', glow: 1.8 },
  { id: 'neon-violet', name: 'Neon violet', group: 'light', mat: 'neon', color: '#a78bfa', glow: 1.8 },
];

export const PRESET_IDS = MATERIAL_PRESETS.map((p) => p.id);

export function presetById(id) {
  return MATERIAL_PRESETS.find((p) => p.id === id) || MATERIAL_PRESETS[0];
}

/** Build a fresh material from a preset, with its named look applied. */
export function materialFromPreset(id) {
  const preset = presetById(id);
  const mat = createMaterial(preset.mat, preset.color, { roughness: preset.roughness, glow: preset.glow });
  if (Number.isFinite(preset.metalness) && 'metalness' in mat) mat.metalness = preset.metalness;
  mat.userData.preset = preset.id;
  return mat;
}

/** Point a mesh at a new look without touching its geometry or transform. */
export function applyPreset(mesh, id) {
  if (!mesh || !mesh.isMesh) return null;
  const next = materialFromPreset(id);
  const old = mesh.material;
  if (old && old.dispose && old !== next) old.dispose();
  mesh.material = next;
  return next;
}

/** Live tweaks from the inspector. Only touches properties the material actually has. */
export function tuneMaterial(material, key, value) {
  if (!material) return;
  if (key === 'color') {
    material.color.set(value);
    if (material.emissive) material.emissive.set(value);
    material.userData.baseColor = value;
    return;
  }
  if (key === 'glow') {
    material.emissiveIntensity = Number(value) * 1.35;
    material.userData.glow = Number(value);
    return;
  }
  if (key in material) {
    let next = Number(value);
    if (key === 'roughness' || key === 'metalness' || key === 'opacity') next = Math.min(1, Math.max(0, next));
    material[key] = next;
    if (key === 'opacity') {
      material.transparent = next < 1;
      material.depthWrite = next >= 1;
    }
    material.userData[key] = next;
  }
}

/** Read the current slider values for the inspector. */
export function readMaterial(material) {
  const num = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
  return {
    color: '#' + (material?.color ? material.color.getHexString() : 'dce2ec'),
    roughness: num(material?.roughness, 0.4),
    metalness: num(material?.metalness, 0),
    opacity: num(material?.opacity, 1),
    glow: num(material?.userData?.glow, 1.4),
    preset: material?.userData?.preset || null,
    hasColor: Boolean(material?.color),
  };
}

/** A soft swatch colour for the material grid. */
export function swatchOf(preset) {
  return preset.color;
}

export function isNeon(material) {
  return Boolean(material && material.emissive && material.emissiveIntensity > 0.01);
}

export const DEFAULT_PRESET = 'studio-white';