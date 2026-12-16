// WebGL Lab: a tiny, pure effect language for the Advanced WebGL pass.
//
// Every effect is a snippet that reads the current `col`, `uv`, `c` and `uTexel`, then writes
// `col`. Effects are composed in stack order into one fragment shader, so a look can be built from
// any combination of modules without adding render targets. Custom GLSL uses the same contract.
// Nothing here touches the DOM or WebGL, which keeps the compiler and its tests fast.

export const MAX_EFFECTS = 8;
export const MAX_LOOKS = 6;
export const MAX_CODE = 4000;

const clamp = (v, lo, hi, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

export const DEFAULT_CUSTOM_CODE = `// uv, c, col, uTexel, luma(), a and b are ready to use.
float wave = sin((uv.x + uv.y) * mix(8.0, 40.0, b)) * 0.5 + 0.5;
vec3 tint = mix(vec3(0.3, 0.8, 1.0), vec3(1.0, 0.35, 0.75), wave);
col = mix(col, col * tint * 1.8, a);`;

export const FX_TYPES = {
  edge: {
    label: 'Neon edge', note: 'Luminous outlines from a four-tap cross.',
    aLabel: 'Glow', bLabel: 'Reach', a: 0.6, b: 0.5,
    code: `
      vec2 px = uTexel * mix(0.75, 3.0, b);
      float left = luma(texture2D(tDiffuse, uv - vec2(px.x, 0.0)).rgb);
      float right = luma(texture2D(tDiffuse, uv + vec2(px.x, 0.0)).rgb);
      float down = luma(texture2D(tDiffuse, uv - vec2(0.0, px.y)).rgb);
      float up = luma(texture2D(tDiffuse, uv + vec2(0.0, px.y)).rgb);
      float edge = clamp(length(vec2(right - left, up - down)) * mix(2.0, 8.0, a), 0.0, 1.0);
      vec3 neon = mix(vec3(0.28, 0.9, 1.0), vec3(1.0, 0.3, 0.82), smoothstep(-0.4, 0.5, c.x + c.y * 0.45));
      col += neon * edge * a * 1.15;
    `,
  },
  split: {
    label: 'Colour split', note: 'Lens-style red and blue separation.',
    aLabel: 'Blend', bLabel: 'Distance', a: 0.85, b: 0.3,
    code: `
      float dist = 0.002 + 0.01 * b;
      vec3 shifted;
      shifted.r = texture2D(tDiffuse, uv + c * dist).r;
      shifted.g = texture2D(tDiffuse, uv).g;
      shifted.b = texture2D(tDiffuse, uv - c * dist).b;
      col = mix(col, shifted, a * 0.9);
    `,
  },
  scan: {
    label: 'Scanlines', note: 'Fine horizontal display lines.',
    aLabel: 'Strength', bLabel: 'Density', a: 0.15, b: 0.25,
    code: `
      float line = 0.5 + 0.5 * sin(uv.y * (700.0 + 3200.0 * b));
      col *= 1.0 - a * 0.45 * (1.0 - line);
    `,
  },
  poster: {
    label: 'Posterise', note: 'Quantise colour into flat bands.',
    aLabel: 'Blend', bLabel: 'Bands', a: 0.2, b: 0.2,
    code: `
      float levels = mix(32.0, 3.0, b);
      vec3 poster = floor(col * levels + 0.5) / levels;
      col = mix(col, poster, a * 0.9);
    `,
  },
  pixel: {
    label: 'Pixelate', note: 'Square sampled blocks with a square pixel grid.',
    aLabel: 'Blend', bLabel: 'Block size', a: 0.75, b: 0.35,
    code: `
      float cellsX = mix(900.0, 55.0, b);
      vec2 cells = vec2(cellsX, max(1.0, cellsX * uTexel.x / uTexel.y));
      vec2 puv = (floor(uv * cells) + 0.5) / cells;
      col = mix(col, texture2D(tDiffuse, puv).rgb, a);
    `,
  },
  kaleido: {
    label: 'Kaleidoscope', note: 'Mirror the view into radial wedges.',
    aLabel: 'Blend', bLabel: 'Segments', a: 0.8, b: 0.3,
    code: `
      float seg = mix(3.0, 12.0, b);
      float sector = 6.2831853 / seg;
      float ang = atan(c.y, c.x);
      ang = abs(mod(ang + sector * 0.5, sector) - sector * 0.5);
      vec2 kuv = vec2(cos(ang), sin(ang)) * length(c) + 0.5;
      col = mix(col, texture2D(tDiffuse, kuv).rgb, a);
    `,
  },
  ripple: {
    label: 'Ripple', note: 'A glassy wave through the whole frame.',
    aLabel: 'Blend', bLabel: 'Frequency', a: 0.6, b: 0.3,
    code: `
      float wave = sin((uv.y + uv.x * 0.35) * mix(18.0, 80.0, b));
      vec2 q = uv + c * 0.03 * a * wave;
      col = mix(col, texture2D(tDiffuse, q).rgb, a * 0.85);
    `,
  },
  duotone: {
    label: 'Duotone', note: 'Map light and shadow onto two colours.',
    aLabel: 'Blend', bLabel: 'Heat', a: 0.7, b: 0.5,
    code: `
      vec3 dark = vec3(0.03, 0.06, 0.12);
      vec3 light = mix(vec3(0.2, 0.9, 1.0), vec3(1.0, 0.3, 0.8), b);
      vec3 duo = mix(dark, light, smoothstep(0.02, 0.95, luma(col)));
      col = mix(col, duo, a);
    `,
  },
  custom: {
    label: 'Custom GLSL', note: 'Write your own statement block.',
    aLabel: 'Amount', bLabel: 'Detail', a: 0.6, b: 0.4, custom: true,
  },
};

let seq = 0;
const newId = () => `fx${Date.now().toString(36)}${(seq++).toString(36)}`;
const validId = (id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,40}$/.test(id);

/** Create one effect with the type's defaults and optional overrides. */
export function createEffect(type, overrides = {}) {
  const meta = FX_TYPES[type];
  if (!meta) return null;
  return {
    id: validId(overrides.id) ? overrides.id : newId(),
    type,
    on: overrides.on !== false,
    a: clamp(overrides.a, 0, 1, meta.a),
    b: clamp(overrides.b, 0, 1, meta.b),
    ...(meta.custom ? { code: String(overrides.code ?? DEFAULT_CUSTOM_CODE).slice(0, MAX_CODE) } : {}),
  };
}

/** Build a fresh stack from compact descriptors such as { type: 'edge', a: 0.7 }. */
export function stackFrom(specs = []) {
  return specs.slice(0, MAX_EFFECTS).map(spec => createEffect(spec.type, spec)).filter(Boolean);
}

/** The starting lab look: the four effects that shipped before the stack existed. */
export function defaultStack() {
  return stackFrom([
    { type: 'edge', a: 0.6, b: 0.5 },
    { type: 'split', a: 0.85, b: 0.3 },
    { type: 'scan', a: 0.15, b: 0.25 },
    { type: 'poster', a: 0.2, b: 0.2 },
  ]);
}

/** Deep clone through the normaliser so saved stacks never share objects with the live one. */
export function cloneStack(stack) {
  return normalizeStack(stack);
}

/** Validate, clamp and de-duplicate a stack from storage or the UI. */
export function normalizeStack(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  const ids = new Set();
  for (const item of value) {
    if (out.length >= MAX_EFFECTS) break;
    const type = String(item?.type || '');
    if (!FX_TYPES[type]) continue;
    const next = createEffect(type, item);
    if (ids.has(next.id)) next.id = newId();
    ids.add(next.id);
    out.push(next);
  }
  return out;
}

/** Saved looks are small named stacks; names are unique case-insensitively. */
export function normalizeLooks(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  const names = new Set();
  for (const item of value) {
    if (out.length >= MAX_LOOKS) break;
    const name = String(item?.name || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    const key = name.toLowerCase();
    const stack = normalizeStack(item?.stack);
    if (!name || !stack.length || names.has(key)) continue;
    names.add(key);
    out.push({ name, stack });
  }
  return out;
}

/** Compact, serialisable stack summary for the UI. */
export function stackSignature(stack, looks = []) {
  const fx = (Array.isArray(stack) ? stack : []).map(f => `${f.id}:${f.type}:${f.code || ''}`).join('|');
  const saved = (Array.isArray(looks) ? looks : []).map(l => `${l.name}:${stackSignature(l.stack)}`).join('|');
  return `${fx}::${saved}`;
}

/**
 * Compile the enabled stack into one fragment shader.
 * @returns {{fragmentShader:string, slots:Array<{index:number,a:number,b:number}>, active:number}}
 */
export function buildWebGLLook(stack) {
  const items = Array.isArray(stack) ? stack : [];
  const decl = [];
  const body = [];
  const slots = [];
  items.forEach((item, index) => {
    if (!item || item.on === false || !FX_TYPES[item.type]) return;
    const a = clamp(item.a, 0, 1, FX_TYPES[item.type].a);
    const b = clamp(item.b, 0, 1, FX_TYPES[item.type].b);
    decl.push(`uniform float uA${index};\nuniform float uB${index};`);
    const code = item.type === 'custom'
      ? String(item.code || '').slice(0, MAX_CODE)
      : FX_TYPES[item.type].code;
    body.push(`{
      float a = uA${index};
      float b = uB${index};
      ${code}
    }`);
    slots.push({ index, a, b });
  });
  const fragmentShader = `uniform sampler2D tDiffuse;
uniform vec2 uTexel;
${decl.join('\n')}
varying vec2 vUv;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  vec2 uv = vUv;
  vec2 c = uv - 0.5;
  vec3 col = texture2D(tDiffuse, uv).rgb;
  ${body.join('\n')}
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;
  return { fragmentShader, slots, active: slots.length };
}

/** Named starting points. Each is just a stack, so every value stays editable. */
export const LOOKS = {
  neon: {
    label: 'Neon noir',
    stack: [
      { type: 'edge', a: 0.75, b: 0.55 },
      { type: 'split', a: 0.35, b: 0.45 },
      { type: 'scan', a: 0.12, b: 0.2 },
      { type: 'poster', a: 0.1, b: 0.15 },
    ],
  },
  vhs: {
    label: 'VHS',
    stack: [
      { type: 'split', a: 0.4, b: 0.65 },
      { type: 'scan', a: 0.45, b: 0.4 },
      { type: 'ripple', a: 0.16, b: 0.18 },
      { type: 'poster', a: 0.12, b: 0.3 },
    ],
  },
  comic: {
    label: 'Comic',
    stack: [
      { type: 'poster', a: 0.85, b: 0.55 },
      { type: 'edge', a: 0.55, b: 0.3 },
      { type: 'duotone', a: 0.22, b: 0.45 },
    ],
  },
  dream: {
    label: 'Dream',
    stack: [
      { type: 'ripple', a: 0.24, b: 0.22 },
      { type: 'split', a: 0.2, b: 0.25 },
      { type: 'duotone', a: 0.35, b: 0.62 },
    ],
  },
};

/** Turn a named look into a fresh editable stack. */
export function lookStack(name) {
  const look = LOOKS[name];
  return look ? stackFrom(look.stack) : null;
}
