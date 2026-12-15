import * as THREE from 'three';

/** Mutable material-wide settings (wireframe view toggle). */
export const DEFAULT_GLOW = 1.4;
export const clampGlow = (g) => Math.min(4, Math.max(0.2, Number(g) || DEFAULT_GLOW));

// Emissive gain so neon clears the bloom threshold while lit surfaces never do.
export const NEON_GAIN = 1.35;
export const settings = { wireframe: false };

/**
 * Nine non-textured materials. They differ by PHYSICAL PROPERTIES (not by colour):
 *   plastic   satin polymer with clearcoat
 *   metal     polished conductive metal, strong reflections
 *   brushed   anisotropic metal: stretched, directional highlights (machined / brushed alloy)
 *   rubber    fully matte, no specular, soaks up light (tyres, grips, seals)
 *   fabric    soft cloth with a sheen rim (upholstery, felt, velvet)
 *   pearl     iridescent thin-film coating that shifts hue with view angle (pearlescent paint)
 *   glass     clear refractive solid (transmission, IOR 1.5)
 *   frosted   translucent diffusing glass (transmission with high roughness)
 *   neon      self-luminous emissive that drives bloom
 */
export const VALID_MATERIALS = ['plastic', 'metal', 'brushed', 'rubber', 'fabric', 'pearl', 'glass', 'frosted', 'neon'];

export const MATERIAL_INFO = {
  plastic: { roughness: 0.32, blurb: 'Satin polymer with clearcoat. Bodies, housings, furniture.' },
  metal: { roughness: 0.22, blurb: 'Polished metal, mirror-like reflections. Frames, hardware, chrome.' },
  brushed: { roughness: 0.38, blurb: 'Anisotropic brushed alloy with stretched highlights. Machined parts.' },
  rubber: { roughness: 0.92, blurb: 'Fully matte, no specular. Tyres, grips, seals, soles.' },
  fabric: { roughness: 0.85, blurb: 'Soft cloth with a sheen rim. Upholstery, felt, curtains.' },
  pearl: { roughness: 0.22, blurb: 'Iridescent pearlescent coating. Car paint, shells, cosmetics.' },
  glass: { roughness: 0.04, blurb: 'Clear refractive glass. Windows, lenses, bottles.' },
  frosted: { roughness: 0.5, blurb: 'Translucent frosted glass that diffuses what is behind it.' },
  neon: { roughness: 0.15, blurb: 'Self-luminous light source. Small accents only.' },
};

const ALIASES = {
  smoothplastic: 'plastic', matte: 'plastic', ceramic: 'plastic', paint: 'plastic', resin: 'plastic', acrylic: 'plastic',
  chrome: 'metal', steel: 'metal', gold: 'metal', silver: 'metal', copper: 'metal', iron: 'metal', titanium: 'metal',
  aluminum: 'brushed', aluminium: 'brushed', brushedmetal: 'brushed', anisotropic: 'brushed', satinmetal: 'brushed', machined: 'brushed',
  tire: 'rubber', tyre: 'rubber', silicone: 'rubber', foam: 'rubber', leather: 'rubber',
  cloth: 'fabric', velvet: 'fabric', felt: 'fabric', cotton: 'fabric', suede: 'fabric', textile: 'fabric', carpet: 'fabric',
  iridescent: 'pearl', pearlescent: 'pearl', opal: 'pearl', soapbubble: 'pearl', nacre: 'pearl',
  crystal: 'glass', transparent: 'glass', water: 'glass', ice: 'glass',
  frostedglass: 'frosted', milkglass: 'frosted', translucent: 'frosted', acrylicglass: 'frosted', opaline: 'frosted',
  emissive: 'neon', glow: 'neon', light: 'neon', led: 'neon',
};

/** Returns a valid material name. Unknown names fall back to plastic (see isKnownMaterial to detect that). */
export function normalizeMatType(mat) {
  const m = String(mat || 'plastic').toLowerCase().trim().replace(/[\s_-]+/g, '');
  if (VALID_MATERIALS.includes(m)) return m;
  return ALIASES[m] || 'plastic';
}
export function isKnownMaterial(mat) {
  if (mat == null) return true;
  const m = String(mat).toLowerCase().trim().replace(/[\s_-]+/g, '');
  return VALID_MATERIALS.includes(m) || m in ALIASES;
}

export function createMaterial(matType = 'plastic', colorVal = '#d8dee9', opts = {}) {
  const type = normalizeMatType(matType);
  let col;
  try { col = new THREE.Color(colorVal ?? '#d8dee9'); } catch { col = new THREE.Color('#d8dee9'); }
  const opacity = opts.opacity !== undefined && Number.isFinite(Number(opts.opacity)) ? Math.min(1, Math.max(0, Number(opts.opacity))) : 1.0;
  const rough = (def) => (opts.roughness !== undefined && Number.isFinite(Number(opts.roughness)) ? Math.min(1, Math.max(0, Number(opts.roughness))) : def);
  const common = { color: col, transparent: opacity < 1, opacity, wireframe: settings.wireframe };
  let mat;

  switch (type) {
    case 'metal':
      mat = new THREE.MeshPhysicalMaterial({ ...common, metalness: 0.92, roughness: rough(0.22), clearcoat: 0.15, clearcoatRoughness: 0.2, envMapIntensity: 1.35 });
      break;
    case 'brushed':
      mat = new THREE.MeshPhysicalMaterial({ ...common, metalness: 1.0, roughness: rough(0.38), anisotropy: 0.85, anisotropyRotation: 0, envMapIntensity: 1.25 });
      break;
    case 'rubber':
      mat = new THREE.MeshStandardMaterial({ ...common, metalness: 0.0, roughness: rough(0.92), envMapIntensity: 0.35 });
      break;
    case 'fabric':
      mat = new THREE.MeshPhysicalMaterial({
        ...common, metalness: 0.0, roughness: rough(0.85), envMapIntensity: 0.4,
        sheen: 1.0, sheenRoughness: 0.45, sheenColor: col.clone().lerp(new THREE.Color('#ffffff'), 0.55),
      });
      break;
    case 'pearl':
      mat = new THREE.MeshPhysicalMaterial({
        ...common, metalness: 0.15, roughness: rough(0.22), clearcoat: 1.0, clearcoatRoughness: 0.08,
        iridescence: 1.0, iridescenceIOR: 1.35, iridescenceThicknessRange: [180, 520], envMapIntensity: 1.1,
      });
      break;
    case 'neon': {
      const glow = opts.glow !== undefined ? clampGlow(opts.glow) : DEFAULT_GLOW;
      mat = new THREE.MeshStandardMaterial({
        ...common, emissive: col.clone(), emissiveIntensity: glow * NEON_GAIN, roughness: 0.15, metalness: 0.0, toneMapped: true,
      });
      break;
    }
    case 'glass':
      mat = new THREE.MeshPhysicalMaterial({
        ...common, transparent: true, opacity: opacity < 1 ? opacity : 1.0,
        metalness: 0.0, roughness: rough(0.04), transmission: 0.95, ior: 1.5, thickness: 0.3,
        clearcoat: 0.6, clearcoatRoughness: 0.05, specularIntensity: 0.9, envMapIntensity: 0.9,
        attenuationColor: col.clone(), attenuationDistance: 3.5,
      });
      break;
    case 'frosted':
      mat = new THREE.MeshPhysicalMaterial({
        ...common, transparent: true, opacity: opacity < 1 ? opacity : 1.0,
        metalness: 0.0, roughness: rough(0.5), transmission: 0.88, ior: 1.45, thickness: 0.45,
        clearcoat: 0.3, clearcoatRoughness: 0.35, envMapIntensity: 0.9,
        attenuationColor: col.clone(), attenuationDistance: 2.0,
      });
      break;
    default: // plastic
      mat = new THREE.MeshPhysicalMaterial({
        ...common, metalness: 0.0, roughness: rough(0.32), clearcoat: 0.25, clearcoatRoughness: 0.22, reflectivity: 0.55, envMapIntensity: 0.9,
      });
  }

  mat.userData = {
    matType: type,
    baseColor: '#' + col.getHexString(),
    roughness: mat.roughness ?? MATERIAL_INFO[type].roughness,
    opacity,
    glow: opts.glow !== undefined ? clampGlow(opts.glow) : DEFAULT_GLOW,
  };
  return mat;
}

export function createNegativeMaterial() {
  return new THREE.MeshPhysicalMaterial({
    color: 0xff3b4e,
    emissive: 0x660b14,
    emissiveIntensity: 0.4,
    roughness: 0.25,
    metalness: 0.0,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

