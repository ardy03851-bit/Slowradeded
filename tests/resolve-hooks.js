import { pathToFileURL } from 'node:url';
import { join, resolve as resolvePath } from 'node:path';

const root = resolvePath(import.meta.dirname, '..');
const MAP = {
  'three-bvh-csg': 'node_modules/three-bvh-csg/build/index.module.js',
  'three-mesh-bvh': 'node_modules/three-mesh-bvh/build/index.module.js',
};

export async function resolve(specifier, context, nextResolve) {
  if (MAP[specifier]) return { url: pathToFileURL(join(root, MAP[specifier])).href, shortCircuit: true };
  return nextResolve(specifier, context);
}
