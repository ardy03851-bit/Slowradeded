export const PRESETS = {
  aegis: `// Aegis Optical Reactor Core — Showcasing CSG, Bloom Neon, Glass, Metal & Plastic
const C = {
  shell: '#e8ecf2',
  dark: '#191e28',
  titanium: '#8e98a8',
  gold: '#d4af68',
  neon: '#22d3ee',
  glass: '#b8ecff',
};

env('obsidian');
const root = group('AegisCore');

// 1. Machined octagonal pedestal with CSG recessed channels
const baseOuter = prism({ sides: 8, radius: 1.55, height: 0.34, mat: 'metal', color: C.dark });
const baseRecess = cylinder({ radius: 1.05, height: 0.22, pos: [0, 0.14, 0], mat: 'metal', color: '#242b38' });
const baseCut = subtract(baseOuter, baseRecess, { name: 'PedestalBase' }).addTo(root);

// Glowing plasma trench ring
ring({ outerRadius: 1.02, innerRadius: 0.90, height: 0.06, pos: [0, 0.06, 0], mat: 'neon', color: C.neon, glow: 1.6, parent: root });

// 2. Sculpted upper crown collar with 4 CSG viewing ports
const collarOuter = cylinder({ radius: 1.02, height: 1.48, segments: 40, pos: [0, 0.92, 0], mat: 'plastic', color: C.shell });
const collarBore = cylinder({ radius: 0.80, height: 1.62, segments: 40, pos: [0, 0.92, 0], mat: 'metal', color: C.dark });
const ports = [];
for (let i = 0; i < 4; i++) {
  const ang = i * 90 + 45;
  ports.push(roundBox({ size: [0.68, 0.96, 2.4], radius: 0.14, segments: 4, pos: [0, 0.95, 0], rot: [0, ang, 0], mat: 'metal', color: C.dark }));
}
const housing = subtract(collarOuter, [collarBore, ...ports], { name: 'ReactorHousing' }).addTo(root);

// 3. Inner optical glass containment cylinder + floating neon plasma core
cylinder({ radius: 0.68, height: 1.32, segments: 40, pos: [0, 0.92, 0], mat: 'glass', color: C.glass, parent: root });
sphere({ radius: 0.30, pos: [0, 0.94, 0], mat: 'neon', color: C.neon, glow: 2.0, parent: root });
torus({ radius: 0.48, tube: 0.028, pos: [0, 0.94, 0], rot: [62, 24, 0], mat: 'metal', color: C.gold, parent: root });
torus({ radius: 0.56, tube: 0.022, pos: [0, 0.94, 0], rot: [-54, -35, 18], mat: 'metal', color: C.titanium, parent: root });

// 4. Radial precision cooling fins & titanium structural struts
radial(() => roundBox({ size: [0.16, 0.42, 0.05], radius: 0.015, segments: 2, mat: 'metal', color: C.titanium, parent: root }),
  { count: 16, radius: 1.12, axis: 'y', center: [0, 0.36, 0] });

radial((i, t, degA) => {
  const a = rad(degA);
  connect([cos(a) * 1.38, 0.14, sin(a) * 1.38], [cos(a) * 0.98, 1.68, sin(a) * 0.98],
    { radius: 0.045, mat: 'metal', color: C.dark, parent: root });
  return null;
}, { count: 4, startAngle: 0, endAngle: 360 });

// 5. Top cap ring & optical lens dome
ring({ outerRadius: 1.06, innerRadius: 0.62, height: 0.14, pos: [0, 1.72, 0], mat: 'metal', color: C.dark, parent: root });
ring({ outerRadius: 0.72, innerRadius: 0.64, height: 0.05, pos: [0, 1.80, 0], mat: 'neon', color: C.neon, glow: 1.4, parent: root });
dome({ radius: 0.62, height: 0.28, pos: [0, 1.86, 0], mat: 'glass', color: C.glass, parent: root });

ground(root, 0);
camera({ pos: [3.6, 2.5, 3.8], target: [0, 0.95, 0] });
`,

  caliper: `// Precision CSG Billet Gear Reducer — Roblox-style Negate + Union + Gears
const C = {
  billet: '#9ba5b4',
  anodized: '#1e2430',
  copper: '#c97b4b',
  accent: '#ff5e3a',
  glass: '#d2e4ff',
};

env('gallery');
const root = group('GearReducer');

// 1. Billet housing carved using Roblox-style negate() + union()
const block = roundBox({ size: [2.4, 1.3, 0.72], radius: 0.12, segments: 4, mat: 'metal', color: C.billet });
const mainCavity = negate(cylinder({ radius: 0.46, height: 0.9, axis: 'z', pos: [-0.45, 0, 0], mat: 'metal', color: C.anodized }));
const secCavity = negate(cylinder({ radius: 0.34, height: 0.9, axis: 'z', pos: [0.48, 0, 0], mat: 'metal', color: C.anodized }));
const windowRecess = negate(roundBox({ size: [1.75, 0.92, 0.26], radius: 0.18, segments: 4, pos: [0, 0, 0.32], mat: 'metal', color: C.anodized }));

const bolts = [];
for (const x of [-1.02, 1.02]) {
  for (const y of [-0.46, 0.46]) {
    bolts.push(negate(cylinder({ radius: 0.065, height: 0.95, axis: 'z', pos: [x, y, 0], mat: 'metal', color: C.anodized })));
  }
}
const housing = union([block, mainCavity, secCavity, windowRecess, ...bolts], { name: 'MachinedHousing' }).addTo(root);

// 2. Meshing Precision Gears inside the carved chambers
gear({ teeth: 18, radius: 0.42, toothDepth: 0.09, depth: 0.26, holeRadius: 0.12, pos: [-0.45, 0, 0.02], mat: 'metal', color: C.copper, parent: root });
gear({ teeth: 12, radius: 0.29, toothDepth: 0.09, depth: 0.26, holeRadius: 0.09, pos: [0.48, 0, 0.02], rot: [0, 0, 15], mat: 'metal', color: C.anodized, parent: root });

// 3. Drive shafts & glowing telemetry ring
cylinder({ radius: 0.115, height: 1.05, axis: 'z', pos: [-0.45, 0, -0.08], mat: 'metal', color: '#cfd6e2', parent: root });
cylinder({ radius: 0.088, height: 0.98, axis: 'z', pos: [0.48, 0, -0.08], mat: 'metal', color: '#cfd6e2', parent: root });
ring({ outerRadius: 0.19, innerRadius: 0.14, height: 0.06, axis: 'z', pos: [-0.45, 0, 0.20], mat: 'neon', color: C.accent, glow: 1.3, parent: root });

// 4. Inspection glass cover plate + mounting stand
roundBox({ size: [1.72, 0.88, 0.04], radius: 0.16, segments: 4, pos: [0, 0, 0.34], mat: 'glass', color: C.glass, parent: root });

const footR = roundBox({ size: [0.42, 0.22, 0.88], radius: 0.04, segments: 3, pos: [0.85, -0.72, 0], mat: 'plastic', color: C.anodized, parent: root });
mirror(footR, 'x');

// 5. Hydraulic manifold pipe
pipe({
  points: [[-0.45, 0.65, 0], [-0.45, 0.92, 0], [0.48, 0.92, 0], [0.48, 0.65, 0]],
  radius: 0.045, mat: 'metal', color: C.copper, parent: root
});

ground(root, 0);
camera({ pos: [2.7, 1.85, 3.1], target: [0, 0.72, 0] });
`,

  pavilion: `// Brutalist Glass & Warm Neon Architectural Pavilion
const C = {
  concrete: '#d8dce2',
  slate: '#1e232c',
  bronze: '#8a7254',
  warmNeon: '#ffb86c',
  glass: '#cde5f5',
};

env('dusk');
const root = group('Pavilion');

// Stepped plinth
box({ size: [7.6, 0.18, 5.6], anchor: 'bottom', mat: 'plastic', color: C.slate, roughness: 0.65, parent: root });
box({ size: [6.8, 0.22, 4.8], pos: [0, 0.18, 0], anchor: 'bottom', mat: 'plastic', color: C.concrete, roughness: 0.7, parent: root });

// Cantilevered roof with CSG skylight oculus
const roofSlab = roundBox({ size: [7.4, 0.32, 5.2], radius: 0.04, segments: 2, pos: [0, 3.15, 0], mat: 'plastic', color: C.concrete, roughness: 0.68 });
const oculusCut = cylinder({ radius: 1.25, height: 0.6, pos: [0, 3.15, 0], mat: 'metal', color: C.slate });
subtract(roofSlab, oculusCut, { name: 'RoofWithOculus' }).addTo(root);

// Warm recessed neon cove around the skylight
ring({ outerRadius: 1.24, innerRadius: 1.18, height: 0.08, pos: [0, 3.04, 0], mat: 'neon', color: C.warmNeon, glow: 1.4, parent: root });

// Sculptural colonnade arches along front & back
const frontArches = group('FrontArches', g => {
  array(i => arch({ width: 1.85, height: 2.6, depth: 0.28, thickness: 0.24, mat: 'plastic', color: C.concrete, roughness: 0.65, parent: g }),
    { count: 3, step: [1.92, 0, 0], center: true }
  );
}, { pos: [0, 1.70, 2.05], parent: root });
mirror(frontArches, 'z');

// Curtain-wall glass enclosure & bronze mullions
box({ size: [5.4, 2.58, 0.04], pos: [0, 1.69, 1.55], mat: 'glass', color: C.glass, parent: root });
box({ size: [5.4, 2.58, 0.04], pos: [0, 1.69, -1.55], mat: 'glass', color: C.glass, parent: root });
box({ size: [0.04, 2.58, 3.1], pos: [2.7, 1.69, 0], mat: 'glass', color: C.glass, parent: root });
box({ size: [0.04, 2.58, 3.1], pos: [-2.7, 1.69, 0], mat: 'glass', color: C.glass, parent: root });

// Central reflecting pool & bronze sculpture
box({ size: [2.8, 0.05, 1.9], pos: [0, 0.42, 0], mat: 'glass', color: '#3a7ca5', roughness: 0.04, parent: root });
torus({ radius: 0.58, tube: 0.085, pos: [0, 1.15, 0], rot: [15, 32, 0], mat: 'metal', color: C.bronze, roughness: 0.24, parent: root });

// Subtle perimeter warm floor strip
box({ size: [6.75, 0.04, 0.05], pos: [0, 0.20, 2.42], mat: 'neon', color: C.warmNeon, glow: 1.2, parent: root });

ground(root, 0);
camera({ pos: [6.8, 3.6, 7.2], target: [0, 1.5, 0] });
`,

  drone: `// CSG Autonomous Recon Drone — DRY Symmetry + Def/Use + Pipe Landing Skids
const C = {
  hull: '#e4e8ef',
  chassis: '#1c212b',
  titanium: '#8f98a6',
  neon: '#22d3ee',
};

env('obsidian');
const root = group('ReconDrone');

const outerHull = roundBox({ size: [1.1, 0.34, 1.35], radius: 0.09, segments: 4, mat: 'plastic', color: C.hull });
const bayCut = roundBox({ size: [0.58, 0.22, 0.42], radius: 0.05, segments: 3, pos: [0, -0.02, 0.56], mat: 'metal', color: C.chassis });
const topVent = box({ size: [0.44, 0.14, 0.45], pos: [0, 0.14, -0.18], mat: 'metal', color: C.chassis });
subtract(outerHull, [bayCut, topVent], { name: 'MainHull' }).addTo(root);

array(() => box({ size: [0.40, 0.02, 0.05], rot: [22, 0, 0], mat: 'metal', color: C.titanium, parent: root }),
  { count: 6, step: [0, 0, 0.07], center: true }
).forEach(p => p.move(0, 0.14, -0.18));

group('Optics', g => {
  sphere({ radius: 0.13, mat: 'metal', color: C.chassis, parent: g });
  ring({ outerRadius: 0.115, innerRadius: 0.095, height: 0.05, axis: 'z', pos: [0, 0, 0.09], mat: 'neon', color: C.neon, glow: 1.6, parent: g });
  dome({ radius: 0.092, rot: [90, 0, 0], pos: [0, 0, 0.08], mat: 'glass', color: '#a8e6ff', parent: g });
}, { pos: [0, -0.02, 0.52], parent: root });

def('RotorPod', ({ pos }) => group('RotorPod', g => {
  ring({ outerRadius: 0.36, innerRadius: 0.30, height: 0.14, segments: 36, mat: 'plastic', color: C.hull, parent: g });
  ring({ outerRadius: 0.305, innerRadius: 0.292, height: 0.03, pos: [0, 0.04, 0], mat: 'neon', color: C.neon, glow: 1.2, parent: g });
  cylinder({ radius: 0.06, height: 0.12, mat: 'metal', color: C.titanium, parent: g });
  radial(() => box({ size: [0.24, 0.012, 0.055], rot: [16, 0, 0], mat: 'metal', color: C.chassis, parent: g }),
    { count: 4, radius: 0.14, axis: 'y' });
}, { pos, parent: root }));

const rightSide = group('RightArms', g => {
  use('RotorPod', { pos: [0.92, 0.06, 0.62] }).addTo(g);
  use('RotorPod', { pos: [0.88, 0.12, -0.68] }).addTo(g);
  connect([0.46, 0.02, 0.28], [0.68, 0.06, 0.45], { radius: 0.045, mat: 'metal', color: C.chassis, parent: g });
  connect([0.44, 0.04, -0.32], [0.66, 0.12, -0.50], { radius: 0.045, mat: 'metal', color: C.chassis, parent: g });
  pipe({ points: [[0.34, -0.14, 0.35], [0.42, -0.44, 0.35], [0.42, -0.44, -0.42], [0.34, -0.14, -0.42]], radius: 0.024, mat: 'metal', color: C.titanium, parent: g });
}, { parent: root });

mirror(rightSide, 'x');

ground(root, 0);
camera({ pos: [2.6, 1.7, 2.8], target: [0, 0.45, 0] });
`,

  blank: `// Write your procedural 3D model script here
env('obsidian');
const root = group('Model');

roundBox({ size: [1.2, 1.2, 1.2], radius: 0.12, anchor: 'bottom', mat: 'plastic', color: '#e2e8f0', parent: root });

frameAll();
`
};

