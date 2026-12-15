# 3D Modeling Bench

A browser-based 3D modeling bench built on three.js. Describe or script a model, see it instantly, and combine solids with union, subtract, intersect and negate. No build step.

## Run

```
npm install
npm start      # serves http://localhost:8080
npm test       # headless engine tests (node:test)
npm run lint
```

The app loads three.js and three-bvh-csg from a CDN through an import map, so it needs internet access in the browser.

## Structure

- `index.html`, `css/style.css`: layout and theme (calm, low-bloom palette)
- `js/boot.js`, `js/main.js`: entry point and UI wiring
- `js/render/stage.js`: renderer, lights, grid, bloom, nine scenes
- `js/render/quality.js`: graphics presets (Performance, Balanced, Quality, Studio) and fine controls, saved per device
- `js/engine/`: geometry, materials, scene graph, CSG, script API, extra tools, mesh sculpting (`sculpt.js`), automatic repairs (`autofix.js`)
- `js/ui/`: icons, hierarchy tree, inspector, import/export, toasts, actions
- `js/data/`: demo presets and the AI spec loader
- `assets/`: favicons, manifest icons, `ai-3d-modeling-spec.txt`
- `tests/`: geometry, CSG, API, tools, presets (runs every demo) and structure checks

## Features

- Script console (Ctrl/Cmd+Enter to run), autosaved
- Shapes: box, round box, sphere, cylinder, cone, torus, plus helix, stairs, spiral stairs, star, polyhedron, bolt, floor, frame, bracket, arrow, cross, wheel
- Nine non-textured materials that differ by physics: plastic, metal, brushed (anisotropic), rubber, fabric (sheen), pearl (iridescent), glass, frosted, neon
- Script safety net: misspelled options, unknown materials and bad vectors are reported as `Option:` warnings with suggestions, followed by `Check:` placement warnings
- Everything in the UI is scriptable, including `view({ bloom, grid, wireframe })`, `hide()` and `show()`; a test keeps the AI spec in sync with the API
- Solid modeling: union (U), subtract, intersect, negate (N), hollow, separate, plus merge, unionAll, shell, cutHole, slice
- Placement helpers for scripts and AIs: `place(part, { on | nextTo | inside | at | ground })`, `part.nextTo()`, `onGround()`, `setSize()`, `size()`, `center()`, `groundAll()`
- Detailing: `vents`, `rivets`, `cutHole`, `slice`
- Self-check: `check()` runs after every script and warns about floating, sunken or duplicated parts and neon overuse; `outline()` prints the model tree
- Layout and inspection helpers: stack, distribute, scaleTo, centerAt, find, measure, volume, info, gradient, palette, snap
- Duplicate (Ctrl/Cmd+D), mirror, ground, frame (F), wireframe (W), delete
- Import/export of models (negative cutters are not exported)
- Hierarchy with kind and material icons, collapsible groups, per-part visibility toggles and a filter
- Animations keep working with iOS Reduce Motion on; a top-bar toggle switches to gentle motion (fades only). Tuned for iPad (44 px touch targets, 16 px inputs)
- Mesh sculpting for AIs: brushes (grab, inflate, pinch, flatten, smooth, noise), deformers (twist, bend, taper, wave, shear, spherify, displace, thicken, subdivide), creators (blob, surface, heightfield, mesh, sdf, metaballs), chainable on any part
- Automatic repairs, logged as `Auto-fix:` lines: variables named like a tool are renamed, option typos corrected, tiny models scaled up, small gaps snapped, the model grounded. Start a script with `// autofix: off` to disable
- Scripts have no length limit; fenced code blocks and `javascript` labels are stripped when pasted
- Graphics modal with four presets and detailed controls (resolution, antialiasing, shadows, glass quality, bloom, tone mapping, exposure); scenes: obsidian, studio, gallery, showroom, daylight, golden, dusk, blueprint, void
- Spec file for AI assistants (`assets/ai-3d-modeling-spec.txt`): API reference only (output format, shapes, materials, CSG, sculpting, scenes) with three worked examples that the test suite runs

## Workflow extras

- Undo / redo for hand edits (Ctrl/Cmd+Z, Shift to redo): deletes, CSG operations, transforms, materials, visibility. Running a script starts a fresh history.
- Camera rail: Iso, Front, Right and Top views (keys 1-4) with smooth glides, turntable (R) and PNG export (P).
- Select all (Ctrl/Cmd+A), hide or show (H), arrow-key nudging (Shift bigger, Alt vertical), live size readout of the selection.
- Editor: auto-indent, multi-line Tab and Shift+Tab, Ctrl/Cmd+/ comment toggle.
- Panel layout and lighting scene are remembered between visits.
