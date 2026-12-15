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
- `js/render/stage.js`: renderer, lights, grid, bloom, environments
- `js/engine/`: geometry, materials, scene graph, CSG, script API, extra tools
- `js/ui/`: icons, hierarchy tree, inspector, import/export, toasts, actions
- `js/data/`: demo presets and the AI spec loader
- `assets/`: favicons, manifest icons, `ai-3d-modeling-spec.txt`
- `tests/`: geometry, CSG, API, tools, presets (runs every demo) and structure checks

## Features

- Script console (Ctrl/Cmd+Enter to run), autosaved
- Shapes: box, round box, sphere, cylinder, cone, torus, plus helix, stairs, star, polyhedron, bolt, floor
- Solid modeling: union (U), subtract, intersect, negate (N), hollow, separate, plus merge, unionAll, shell, cutHole, slice
- Layout and inspection helpers: stack, distribute, scaleTo, centerAt, find, measure, volume, info, gradient, palette, snap
- Duplicate (Ctrl/Cmd+D), mirror, ground, frame (F), wireframe (W), delete
- Import/export of models (negative cutters are not exported)
- Spec file for AI assistants that generate scripts for the bench
