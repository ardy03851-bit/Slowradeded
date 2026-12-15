/**
 * Icon set: 24x24, 1.6px rounded strokes, with a soft duotone fill on the main shape.
 * Shapes marked class="f" receive a translucent currentColor fill (see css `.ico .f`).
 * Inline SVG keeps the app dependency-free.
 */
const F = (d) => `<path class="f" d="${d}"/>`;
const P = {
  // ---- Interface ----
  sun: '<circle class="f" cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6L6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/>',
  sparkle: F('M12 3.5l1.9 5.2 5.2 1.9-5.2 1.9L12 17.7l-1.9-5.2-5.2-1.9 5.2-1.9z') + '<path d="M19 3v3M17.5 4.5h3M5 18v3M3.5 19.5h3"/>',
  grid: '<rect class="f" x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M3.5 9.2h17M3.5 14.8h17M9.2 3.5v17M14.8 3.5v17"/>',
  wire: '<path class="f" d="M12 3l8.5 4.5v9L12 21l-8.5-4.5v-9z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9"/>',
  frame: '<path d="M8 3.5H6A2.5 2.5 0 0 0 3.5 6v2M16 3.5h2A2.5 2.5 0 0 1 20.5 6v2M8 20.5H6A2.5 2.5 0 0 1 3.5 18v-2M16 20.5h2a2.5 2.5 0 0 0 2.5-2.5v-2"/><rect class="f" x="8.5" y="8.5" width="7" height="7" rx="1.5"/>',
  resize: '<rect class="f" x="8.5" y="8.5" width="7" height="7" rx="1.8"/><path d="M14.5 3.5h6v6M9.5 20.5h-6v-6" transform="rotate(180 12 12)"/><path d="M20.5 3.5l-6.2 6.2M3.5 20.5l6.2-6.2"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.6a5.4 5.4 0 0 1 0 10.8H11"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.4a5.4 5.4 0 0 0 0 10.8H13"/>',
  camera: '<path class="f" d="M4 8.5A2 2 0 0 1 6 6.5h1.6l1.2-2h6.4l1.2 2H18a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="12" cy="12.7" r="3.3"/>',
  orbit: '<ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(-20 12 12)"/><circle class="f" cx="12" cy="12" r="3.2"/><path d="M19.5 5.8l.4 3-3-.4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  trash: '<path class="f" d="M6 7l1 12.2a1.8 1.8 0 0 0 1.8 1.6h6.4a1.8 1.8 0 0 0 1.8-1.6L18 7z"/><path d="M4 7h16M9.5 7V4.8c0-.4.3-.8.8-.8h3.4c.5 0 .8.4.8.8V7M10 11v6M14 11v6"/>',
  play: F('M8 5.2v13.6a.9.9 0 0 0 1.4.8l10.2-6.8a.9.9 0 0 0 0-1.6L9.4 4.4A.9.9 0 0 0 8 5.2z'),
  append: '<rect class="f" x="3.5" y="3.5" width="17" height="17" rx="4.5"/><path d="M12 8v8M8 12h8"/>',
  expand: '<path d="M14.5 3.5h6v6M9.5 20.5h-6v-6M20.5 3.5L13.5 10.5M3.5 20.5l7-7"/>',
  terminal: '<rect class="f" x="3" y="4.5" width="18" height="15" rx="3"/><path d="M7.5 9.5l3 2.5-3 2.5M13 15h4"/>',
  list: '<path d="M4 6.5h16M4 12h11M4 17.5h14"/>',
  sliders: '<path d="M5 4v6M5 14v6M12 4v2M12 10v10M19 4v10M19 18v2"/><circle class="f" cx="5" cy="12" r="2"/><circle class="f" cx="12" cy="8" r="2"/><circle class="f" cx="19" cy="16" r="2"/>',
  download: '<path d="M12 3.5v11M7.5 10.5l4.5 4.5 4.5-4.5"/><path d="M4 16v2.5A2 2 0 0 0 6 20.5h12a2 2 0 0 0 2-2V16"/>',
  upload: '<path d="M12 15V4M7.5 8L12 3.5 16.5 8"/><path d="M4 16v2.5A2 2 0 0 0 6 20.5h12a2 2 0 0 0 2-2V16"/>',
  doc: '<path class="f" d="M7 3.5h6.5L19 9v10a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 6 19V5a1.5 1.5 0 0 1 1-1.5z"/><path d="M13.5 3.5V9H19M9 13h6M9 16.5h4"/>',
  folder: '<path class="f" d="M3.5 7.2A1.7 1.7 0 0 1 5.2 5.5h3.6c.5 0 .9.2 1.2.6l1 1.2h7.8a1.7 1.7 0 0 1 1.7 1.7v8.3a1.7 1.7 0 0 1-1.7 1.7H5.2a1.7 1.7 0 0 1-1.7-1.7z"/>',
  group: '<rect class="f" x="3.5" y="3.5" width="10" height="10" rx="2.2"/><rect x="10.5" y="10.5" width="10" height="10" rx="2.2"/>',
  copy: '<rect class="f" x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V6A2.5 2.5 0 0 0 13 3.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5"/>',
  mirror: '<path d="M12 3v18" stroke-dasharray="2.2 2.4"/><path class="f" d="M9 6.5L3.5 17H9z"/><path class="f" d="M15 6.5L20.5 17H15z"/>',
  ground: '<path d="M3.5 20.5h17"/><path d="M12 3.5v11M7.5 10.5l4.5 4.5 4.5-4.5"/>',
  image: '<rect class="f" x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 15.5l-4.5-4.5-8.5 8.5"/>',
  help: '<circle class="f" cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2-2.4 3.5M12 17.2v.1"/>',
  eye: '<path class="f" d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  eyeOff: '<path d="M3.5 3.5l17 17M10 5.7a8.8 8.8 0 0 1 2-.2c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.8M6.4 7A15.6 15.6 0 0 0 2.5 12S6 18.5 12 18.5c1.4 0 2.7-.3 3.8-.8M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  search: '<circle class="f" cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L20.5 20.5"/>',
  warn: '<path class="f" d="M12 4L2.8 19.5a1 1 0 0 0 .9 1.5h16.6a1 1 0 0 0 .9-1.5z"/><path d="M12 10v4.5M12 17.6v.1"/>',
  check: '<path d="M4.5 12.5l4.8 4.8L19.5 7"/>',
  layers: '<path class="f" d="M12 3.5l9 4.8-9 4.8-9-4.8z"/><path d="M3 12.3l9 4.8 9-4.8M3 16.3l9 4.8 9-4.8"/>',
  cursor: '<path class="f" d="M5 3.8l12.6 7.6-5.2 1.5-2.6 5.2z"/><path d="M13 13.5l4.5 6"/>',
  move: '<path d="M12 3v18M3 12h18"/><path d="M12 3l-2.4 2.8M12 3l2.4 2.8M12 21l-2.4-2.8M12 21l2.4-2.8M3 12l2.8-2.4M3 12l2.8 2.4M21 12l-2.8-2.4M21 12l-2.8 2.4"/>',
  rotate: '<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4.2V9h-4.8"/>',
  scale: '<rect x="4" y="4" width="9" height="9" rx="2"/><path d="M14 20l6-6M15.5 20H20v-4.5"/>',
  magnet: '<path d="M6 4v8a6 6 0 0 0 12 0V4"/><path d="M6 4h4v8a2 2 0 0 0 4 0V4h4"/>',
  hand: '<path d="M8 12.5V6.7a1.6 1.6 0 0 1 3.2 0v5.1M11.2 11.8V5.4a1.6 1.6 0 0 1 3.2 0v6.4M14.4 11.8V6.6a1.6 1.6 0 0 1 3.2 0v6.2M17.6 12.8v-.6a1.6 1.6 0 0 1 3.2 0v4.4A6.3 6.3 0 0 1 14.5 23h-1.4a6 6 0 0 1-4.6-2.2l-3.4-4.2a1.6 1.6 0 0 1 2.4-2.1l1.9 1.9"/>',
  axes: '<path d="M12 21V4"/><path d="M4 12h17"/><path d="M12 4l-2.2 3M12 4l2.2 3M21 12l-3-2.2M21 12l-3 2.2"/>',
  external: '<path d="M13.5 4.5H19.5V10.5"/><path d="M19.5 4.5L11 13"/><path d="M17 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 5 18.5v-9A1.5 1.5 0 0 1 6.5 8H11"/>',
  ruler: '<path d="M3.6 14.4L14.4 3.6a1 1 0 0 1 1.4 0l4.6 4.6a1 1 0 0 1 0 1.4L9.6 20.4a1 1 0 0 1-1.4 0L3.6 15.8a1 1 0 0 1 0-1.4z"/><path d="M8 7l2 2M11 10l2 2M6 9l1.5 1.5"/>',
  // ---- Solid modeling ----
  union: '<path class="f" d="M12 7.39A5.5 5.5 0 1 0 12 16.61 5.5 5.5 0 1 0 12 7.39z"/>',
  subtract: '<path class="f" d="M12 7.39A5.5 5.5 0 1 0 12 16.61 5.5 5.5 0 0 1 12 7.39z"/><circle cx="15" cy="12" r="5.5" stroke-dasharray="2.2 2.4" opacity=".65"/>',
  intersect: '<circle cx="9" cy="12" r="5.5" stroke-dasharray="2.2 2.4" opacity=".65"/><circle cx="15" cy="12" r="5.5" stroke-dasharray="2.2 2.4" opacity=".65"/><path class="f" d="M12 7.39A5.5 5.5 0 0 1 12 16.61 5.5 5.5 0 0 1 12 7.39z"/>',
  negate: '<rect x="4" y="4" width="16" height="16" rx="3.5" stroke-dasharray="3 2.6"/><path d="M8.5 12h7"/>',
  separate: '<rect class="f" x="3.5" y="3.5" width="8" height="8" rx="2"/><rect class="f" x="12.5" y="12.5" width="8" height="8" rx="2"/><path d="M14 7.5h6M17.5 4.5l3 3-3 3"/>',
  hollow: '<rect class="f" x="3.5" y="3.5" width="17" height="17" rx="3.5"/><rect x="8" y="8" width="8" height="8" rx="2" stroke-dasharray="2.4 2"/>',
  // ---- Shapes ----
  box: '<path class="f" d="M12 3l8.5 4.5v9L12 21l-8.5-4.5v-9z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9"/>',
  roundBox: '<rect class="f" x="3.5" y="3.5" width="17" height="17" rx="6"/><path d="M8 9.5c1.2-1 2.6-1.5 4-1.5"/>',
  sphere: '<circle class="f" cx="12" cy="12" r="8.5"/><ellipse cx="12" cy="12" rx="8.5" ry="3.2"/><path d="M12 3.5c2.6 2.2 2.6 14.8 0 17"/>',
  cylinder: '<path class="f" d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6z"/><ellipse class="f" cx="12" cy="6" rx="7" ry="3"/>',
  cone: '<path class="f" d="M12 3.5L5 17.500c0 1.7 3.1 3 7 3s7-1.3 7-3z"/><path d="M5 17.500c0-1.5 3.1-2.7 7-2.700s7 1.2 7 2.7"/>',
  capsule: '<rect class="f" x="7" y="3" width="10" height="18" rx="5"/><path d="M7 12h10" stroke-dasharray="2 2.4"/>',
  torus: '<ellipse class="f" cx="12" cy="12" rx="9" ry="5.5"/><path d="M7.5 12.500c1.2 1.6 2.6 2.4 4.5 2.400s3.3-.8 4.5-2.400M8.7 10.700c1-.9 2.1-1.3 3.3-1.300s2.3.4 3.3 1.3"/>',
  wedge: '<path class="f" d="M3.5 18.500V8l15.5 10.500z"/><path d="M3.5 8l5-3.5 12 14H19"/><path d="M8.5 4.500v8.5"/>',
  prism: '<path class="f" d="M12 3l7.5 4.300v9.400L12 21l-7.5-4.300V7.300z"/><path d="M12 12v9M4.5 7.300L12 12l7.5-4.7"/>',
  gear: '<path class="f" d="M12 2.800l1.7.3.6 2.3 1.9.8 2-1.3 2.1 2.1-1.3 2 .8 1.9 2.3.6.3 1.7-.3 1.7-2.3.6-.8 1.9 1.3 2-2.1 2.1-2-1.3-1.9.8-.6 2.3-1.7.3-1.7-.3-.6-2.3-1.9-.8-2 1.3-2.1-2.1 1.3-2-.8-1.9-2.3-.6L2.8 12l.3-1.7 2.3-.6.8-1.9-1.3-2 2.1-2.1 2 1.3 1.9-.8.6-2.300z"/><circle cx="12" cy="12" r="3"/>',
  star: F('M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.100L12 16.8 6.6 19.800l1.1-6.100L3.2 9.400l6.1-.8z'),
  stairs: '<path class="f" d="M3.5 20.500v-4h4.500v-4h4.500v-4H17V4.500h3.500v16z"/>',
  helix: '<path d="M6 4.500c8 0 12 1.5 12 3.500s-4 3.5-12 3.500c8 0 12 1.5 12 3.500s-4 3.5-12 3.5"/>',
  polyhedron: '<path class="f" d="M12 2.800l8.7 6.3-3.3 10.300H6.600L3.3 9.100z"/><path d="M12 2.800v8.700M3.3 9.100l8.7 2.4 8.7-2.400M6.6 19.400L12 11.500l5.4 7.9"/>',
  frameShape: '<rect class="f" x="3.500" y="4.500" width="17" height="15" rx="2"/><rect x="8" y="9" width="8" height="6" rx="1"/>',
  bracket: '<path class="f" d="M5 4h4v11h10v4H5z"/>',
  arrow: '<path class="f" d="M3.500 9.500h9V5.500l8 6.500-8 6.500v-4h-9z"/>',
  cross: '<path class="f" d="M9.500 3.500h5v6h6v5h-6v6h-5v-6h-6v-5h6z"/>',
  wheel: '<circle class="f" cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="2.200"/><path d="M12 3.500v6.300M12 14.200v6.300M3.500 12h6.300M14.200 12h6.300"/>',
  spiralStairs: '<path class="f" d="M12 3.500l8 3-8 3-8-3z"/><path d="M4 11l8 3 8-3M4 15.500l8 3 8-3"/>',
  motion: '<path d="M3.500 12c2.500-5 5-5 7.500 0s5 5 7.500 0"/><path d="M3.500 17c2.500-3 5-3 7.500 0s5 3 7.500 0" opacity=".55"/>',
  optimise: '<path d="M4 8V5.6A1.6 1.6 0 0 1 5.6 4H8M16 4h2.4A1.6 1.6 0 0 1 20 5.6V8M20 16v2.4a1.6 1.6 0 0 1-1.6 1.6H16M8 20H5.6A1.6 1.6 0 0 1 4 18.4V16"/><path class="f" d="M12 8.4l3.6 3.6-3.6 3.6L8.4 12z"/>',
  sculpt: '<path class="f" d="M12 3.500c4.500 0 8 3 8 7 0 3-2 4.500-4 5.500-1 .6-1.200 1.800-.8 3.500H9.800C9 17.500 8.700 16 8 15c-2-.8-4-2.500-4-4.500 0-4 3.500-7 8-7z"/><path d="M8.500 9.500c1.500-1.500 4-1.500 5.500 0"/>',
  bolt: '<path class="f" d="M13 2.500L4.5 13.500H11l-1 8 8.5-11H12z"/>',
  floor: '<path class="f" d="M12 5l9 4.500L12 14 3 9.500z"/><path d="M3 9.500v3L12 17l9-4.500v-3"/>',
  arch: '<path class="f" d="M4 20.500V11a8 8 0 0 1 16 0v9.500h-5V11a3 3 0 0 0-6 0v9.500z"/>',
  pyramid: '<path class="f" d="M12 3.500L3.5 17.5 12 21l8.5-3.500z"/><path d="M12 3.500V21"/>',
  ring: '<ellipse class="f" cx="12" cy="9" rx="8" ry="3.5"/><path d="M4 9v6c0 1.9 3.6 3.5 8 3.500s8-1.6 8-3.500V9"/><ellipse cx="12" cy="9" rx="3.8" ry="1.6"/>',
  dome: '<path class="f" d="M3.5 18.500a8.5 8.5 0 0 1 17 0z"/><path d="M3.5 18.500c0 1.2 3.8 2.2 8.5 2.200s8.5-1 8.5-2.2"/>',
  extrude: '<path class="f" d="M5 18.500V9l5-4h8v9.500l-5 4z"/><path d="M13 18.500V9M5 9h8M13 9l5-4"/>',
  lathe: '<path d="M12 3v18" stroke-dasharray="2.2 2.4"/><path class="f" d="M12 4.500c4 .5 6.5 2 6.5 4.3 0 3-3 3-3 5.5 0 2 1.5 2.7 1.5 4.200H12z"/>',
  pipe: '<path d="M4 18c0-6 4-4 8-8s2-6 8-6" stroke-width="5" opacity=".2"/><path d="M4 18c0-6 4-4 8-8s2-6 8-6"/>',
  light: '<path class="f" d="M9 17.500h6v1.500a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1z"/><path class="f" d="M12 3a6 6 0 0 0-3.5 10.900c.6.5 1 1.2 1 2V17.500h5v-1.600c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>',
  neon: '<path class="f" d="M13 2.500L4.5 13.500H11l-1 8 8.5-11H12z"/>',
  metal: '<circle class="f" cx="12" cy="12" r="8.5"/><path d="M6.5 9.500c2.5-3 8.5-3 11 0M7 15.500c2 1.5 6 1.5 8 0"/>',
  plastic: '<rect class="f" x="4" y="4" width="16" height="16" rx="5"/><path d="M8 9c.8-1 1.8-1.5 3-1.5"/>',
  glass: '<path class="f" d="M12 3.500l7.5 8.5-7.5 8.500L4.5 12z"/><path d="M4.5 12h15M12 3.500l-2.5 8.5 2.5 8.500M12 3.500l2.5 8.5-2.5 8.5"/>',
  brushed: '<circle class="f" cx="12" cy="12" r="8.5"/><path d="M6.5 9.5h11M5.5 12h13M6.5 14.5h11"/>',
  rubber: '<circle class="f" cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.2"/><path d="M12 3.5v2.4M12 18.1v2.4M3.5 12h2.4M18.1 12h2.4"/>',
  fabric: '<rect class="f" x="4" y="4" width="16" height="16" rx="3"/><path d="M4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16" opacity=".7"/>',
  pearl: '<circle class="f" cx="12" cy="12" r="8.5"/><path d="M7.5 9a6 6 0 0 1 4-3.3"/><path d="M8 15.5c2.5 2 6.500 1.500 8.500-1.500" opacity=".6"/>',
  frosted: '<rect class="f" x="4" y="4" width="16" height="16" rx="3.500"/><path d="M8 9h.01M12 8h.01M16 10h.01M9 13h.01M14 14h.01M11 17h.01M17 16h.01M7 17h.01" stroke-width="2.200"/>',
  negative: '<rect x="4" y="4" width="16" height="16" rx="3.5" stroke-dasharray="3 2.6"/><path d="M8.5 12h7"/>',
};

export function icon(name) {
  const body = P[name];
  if (!body) return '';
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;
}

/** Replace every <i data-icon="name"> placeholder with its inline SVG. */
export function hydrateIcons(root = document) {
  root.querySelectorAll('i[data-icon]').forEach(el => {
    el.innerHTML = icon(el.dataset.icon);
    el.classList.add('ico');
  });
}

export const ICON_NAMES = Object.keys(P);
