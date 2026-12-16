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
- `js/render/stage.js`: renderer, lights, grid, bloom, cinematic grade and optional Advanced WebGL pass, on-demand render loop, nine scenes
- `js/render/quality.js`: graphics presets (Performance, Balanced, Quality, Studio, Ultra), fine controls and the Advanced WebGL Lab, saved per device
- `js/render/webgl-lab.js`: the pure WebGL effect language — effect definitions, stack validation, saved looks and fragment-shader generation
- `js/workspace.js`, `js/studio/workspace.js`: autosave and exact restore of the bench and Studio workspaces
- `js/engine/`: geometry, materials, scene graph, CSG, script API, extra tools, mesh sculpting (`sculpt.js`), automatic repairs (`autofix.js`), automatic optimisation (`optimise.js`), whole-model resize (`resize.js`), saved imports (`import-store.js`), workspace snapshots (`workspace-store.js`)
- `js/ui/`: icons, hierarchy tree, inspector, Deep Inspect (`deep-inspect.js`), import/export, toasts, actions, the Model panel (`model.js`), the viewport resize handles (`resize-gizmo.js`) and the Studio hand-off (`studio-bridge.js`)
- `studio.html`, `css/studio.css`, `js/studio/`: the Studio editor — its own page, viewport, shape library, material library, document history, pointer tools and export/import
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
- Whole-model resize (Model panel): type an exact width, height or depth, or keep proportions locked and change one axis; every part scales together and keeps its materials, UVs and relative placement. Snap chips jump to 1 m, 2 m or 5 m or halve and double the model, and Reset scale returns to the authored size
- Drag handles in the viewport: dotted arrows sit just outside the model on each axis and the dot grip at the corner scales the whole model uniformly, all drawn in the bench's own style rather than a stock gizmo. The handles only appear while something is selected, so an unselected model stays clean; drags update the Model panel live and the whole overlay switches off from the Model panel
- Duplicate (Ctrl/Cmd+D), mirror, ground, frame (F), wireframe (W), delete
- Import of GLB, GLTF, FBX, OBJ, STL, PLY, DAE, 3MF and JSON project or script files, by picker or drag and drop; textured and skinned assets keep their materials. Drop textures along with the model (OBJ + MTL + images, glTF + BIN + images, FBX + images) and they are matched by file name, decoded as sRGB where they carry colour, and filtered with the GPU's maximum anisotropy so they stay sharp. Export to GLB, GLTF, OBJ, STL, PLY, a project bundle, the script or a PNG (negative cutters are not exported)
- Imported models are saved on the device as self-contained GLBs (`bench.imports.v1`), so they come back after a reload or a script rebuild with the same materials, textures and transforms. Deleting one from the scene forgets its saved copy, Clear scene forgets them all, and a project bundle carries them along
- The whole bench workspace autosaves to IndexedDB and comes back exactly as you left it: imported and edited models, transforms, materials, lights and deletions. It restores the scene itself rather than re-running the last script, so a deleted demo model stays deleted and an intentionally empty workspace stays empty
- Deep Inspect (dock button or I): a right-side sheet beside the live scene with far more control than the Inspector. Metalness, roughness, reflection strength, clearcoat and coat roughness, iridescence, sheen, self-glow, opacity, transmission and refraction (IOR), plus an Advanced tab for thickness, dispersion, anisotropy, sheen roughness, iridescence IOR and specular strength. Shading and shadow switches (flat shading, wireframe, double-sided, tone mapping, cast and receive shadows), eight one-tap finish presets (Chrome, Satin, Matte, Car paint, Ceramic, Velvet, Hologram, Wet look), copy and paste a finish between parts, reset a finish, frame the selected part and isolate it from the rest. Transform and placement live in a Form tab, and every change is undoable. The Inspector is untouched and stays the quick panel
- Hierarchy with kind and material icons, collapsible groups, per-part visibility toggles and a filter
- Animations keep working with iOS Reduce Motion on; a top-bar toggle switches to gentle motion (fades only). Tuned for iPad (44 px touch targets, 16 px inputs)
- Mesh sculpting for AIs: brushes (grab, inflate, pinch, flatten, smooth, noise), deformers (twist, bend, taper, wave, shear, spherify, displace, thicken, subdivide), creators (blob, surface, heightfield, mesh, sdf, metaballs), chainable on any part
- Automatic repairs, logged as `Auto-fix:` lines: variables named like a tool are renamed, option typos corrected, tiny models scaled up, small gaps snapped, the model grounded. Start a script with `// autofix: off` to disable
- Scripts have no length limit; fenced code blocks and `javascript` labels are stripped when pasted
- Graphics side sheet that tunes against the visible live scene, with five presets (Performance, Balanced, Quality, Studio, Ultra), detailed controls (resolution, antialiasing, shadows, glass quality, bloom, tone mapping, exposure, cinematic grade) and a reset to the default preset; scenes: obsidian, studio, gallery, showroom, daylight, golden, dusk, blueprint, void. An Advanced WebGL Lab builds looks from a stack of nine modules — neon edge, colour split, scanlines, posterise, pixelate, kaleidoscope, ripple, duotone and Custom GLSL — with bypass, reordering, two live parameters per effect and four starting looks. Custom GLSL can be compiled against the same stack, up to eight effects compile into one extra fullscreen pass with no new render targets, and up to six named looks are saved with the rest of the graphics settings. The look stays independent of the quality presets, and Reset to default turns effects off
- Ultra preset: film-style grading with a soft highlight shoulder, lens vignette, fine static grain, AgX tone mapping and 4x MSAA at 2x resolution, tuned to stay smooth rather than just heavy
- Auto-optimise (switch in the Model panel, on by default): after every script and every import each mesh is welded with `mergeVertices`, so duplicate vertices collapse into an indexed buffer that draws identically with less work. Skinned, morph and multi-material meshes are left alone; switch it off to keep raw geometry
- Optimise (dock): acts on the model that is already there. It welds duplicate vertices, decimates heavy meshes to about half their triangles with `SimplifyModifier`, then checks the result against the original bounds and surface area and rejects any mesh whose shape would visibly change. Skinned, morph, multi-material and grouped meshes are skipped, and a mesh that has already been simplified is not touched again
- On-demand rendering: the loop only redraws while something changes (orbit, selection, a settings change), so an idle bench costs almost no battery
- Spec file for AI assistants (`assets/ai-3d-modeling-spec.txt`): API reference only (output format, shapes, materials, CSG, sculpting, scenes) with three worked examples that the test suite runs

## Studio editor

Open it from the dock's Studio button, or from Open in Studio in the Model panel. It carries the current bench model across in its own window.

- 28 shapes in four groups (basic, round, structure, detail) with a numeric resolution setting, from boxes and wedges to gears, trusses, helices and bolts
- 32 material looks across six groups, plus colour, roughness, metalness, opacity and glow; four lighting environments and a wireframe view
- Pointer tools for select, move, rotate, scale and pan on mouse, pen and touch, with grid snapping and a live numeric inspector for exact transforms
- Solid tools: union, cut and intersect through three-bvh-csg; weld vertices; reduce triangles to half with a shape-preservation check; array in a line or a ring
- Full undo / redo history for every edit, a scene list with per-object visibility, and duplicate, hide and delete actions. Graphics, environment and WebGL Lab changes share the same history, and imported models and whole-model resizes undo cleanly
- Imports GLB, GLTF, OBJ, STL and PLY; exports GLB, OBJ and STL; Send to Bench posts the model straight back into the main editor, where it arrives as a normal import
- Your Studio document autosaves too: shapes, imports, names, transforms, materials and deletions come back after a reload, and an intentionally empty document stays empty. Launching Studio from the bench still opens the bench model; opening Studio on its own restores your saved document
- Its own layout for iPad and desktop: a bottom rail and dock on touch widths, side panels on desktop, 40 px targets throughout

## Workflow extras

- Undo / redo for hand edits (Ctrl/Cmd+Z, Shift to redo): deletes, CSG operations, transforms, whole-model resizes, imports, materials, visibility, graphics settings, environment and WebGL looks. Running a script starts a fresh history.
- Camera views: Iso, Front, Right and Top (keys 1-4) with smooth glides, docked with the panels; turntable (R) and PNG export (P) sit in the top bar.
- Select all (Ctrl/Cmd+A), hide or show (H), arrow-key nudging (Shift bigger, Alt vertical), live size readout of the selection.
- Editor: auto-indent, multi-line Tab and Shift+Tab, Ctrl/Cmd+/ comment toggle.
- Panel layout and lighting scene are remembered between visits.
