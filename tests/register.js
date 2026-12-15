// Node resolves three-bvh-csg / three-mesh-bvh to their (broken-in-Node) UMD builds.
// Map them to the same ES-module builds the browser import map uses.
import { register } from 'node:module';
register('./resolve-hooks.js', import.meta.url);
