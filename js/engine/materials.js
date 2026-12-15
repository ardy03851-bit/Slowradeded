import * as THREE from 'three';

/** Mutable material-wide settings (wireframe view toggle). */
export const DEFAULT_GLOW = 1.4;
export const clampGlow = (g) => Math.min(4, Math.max(0.2, Number(g) || DEFAULT_GLOW));

// Emissive gain so neon clears the bloom threshold while lit surfaces never do.
export const NEON_GAIN = 1.35;
export const settings = { wireframe: false };

export const VALID_MATERIALS = ['plastic', 'metal', 'neon', 'glass'];

export function normalizeMatType(mat) {
  const m = String(mat || 'plastic').toLowerCase().trim();
  if (VALID_MATERIALS.includes(m)) return m;
  if (m === 'smoothplastic' || m === 'matte' || m === 'rubber') return 'plastic';
  if (m === 'chrome' || m === 'steel' || m === 'aluminum' || m === 'gold') return 'metal';
  if (m === 'emissive' || m === 'glow' || m === 'light') return 'neon';
  if (m === 'crystal' || m === 'transparent') return 'glass';
  return 'plastic';
}

export function createMaterial(matType = 'plastic', colorVal = '#d8dee9', opts = {}) {
  const type = normalizeMatType(matType);
  const col = new THREE.Color(colorVal ?? '#d8dee9');
  const opacity = opts.opacity !== undefined ? Number(opts.opacity) : 1.0;
  let mat;

  if (type === 'metal') {
    mat = new THREE.MeshPhysicalMaterial({
      color: col,
      metalness: 0.92,
      roughness: opts.roughness !== undefined ? Number(opts.roughness) : 0.22,
      clearcoat: 0.15,
      clearcoatRoughness: 0.2,
      envMapIntensity: 1.35,
      transparent: opacity < 1,
      opacity,
      wireframe: settings.wireframe,
    });
  } else if (type === 'neon') {
    const glow = opts.glow !== undefined ? clampGlow(opts.glow) : DEFAULT_GLOW;
    mat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col.clone(),
      emissiveIntensity: glow * NEON_GAIN,
      roughness: 0.15,
      metalness: 0.0,
      toneMapped: true,
      transparent: opacity < 1,
      opacity,
      wireframe: settings.wireframe,
    });
  } else if (type === 'glass') {
    mat = new THREE.MeshPhysicalMaterial({
      color: col,
      metalness: 0.0,
      roughness: opts.roughness !== undefined ? Number(opts.roughness) : 0.06,
      transmission: 0.88,
      ior: 1.5,
      thickness: 0.85,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.5,
      attenuationColor: col.clone(),
      attenuationDistance: 2.6,
      transparent: true,
      opacity: opacity < 1 ? opacity : 1.0,
      wireframe: settings.wireframe,
    });
  } else {
    // 'plastic'
    mat = new THREE.MeshPhysicalMaterial({
      color: col,
      metalness: 0.0,
      roughness: opts.roughness !== undefined ? Number(opts.roughness) : 0.32,
      clearcoat: 0.25,
      clearcoatRoughness: 0.22,
      reflectivity: 0.55,
      envMapIntensity: 0.9,
      transparent: opacity < 1,
      opacity,
      wireframe: settings.wireframe,
    });
  }

  mat.userData = {
    matType: type,
    baseColor: '#' + col.getHexString(),
    roughness: mat.roughness ?? 0.32,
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

