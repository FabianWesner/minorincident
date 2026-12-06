/** Owns special district authoring inputs and retained layout build order for this level. */
import { layoutSpec, type LayoutBuildSpec } from '../layoutBuild';
export const layoutBuildSpecs: LayoutBuildSpec[] = [
  layoutSpec('D-CROSSING', 11, {
    hashInputs: [
      'layouts/D-CROSSING/routes.json',
      'layouts/D-CROSSING/dress.py',
      'assets/kit.river-terrain/model.glb',
      'assets/kit.crossing-crash/model.glb',
      'tools/layouts/compress.ts',
    ],
    terrainCommand: 'tools/assets/build-terrain.ts',
    terrainArgs: ['--simplify-horizon'],
  }),
];
