/** Owns special district authoring inputs and retained layout build order for this level. */
import { layoutSpec, type LayoutBuildSpec } from '../layoutBuild';
import { finale } from '../../../../../src/levels/L10/data/finale';
export const layoutBuildSpecs: LayoutBuildSpec[] = [
  layoutSpec('D-CURE', 12, {
    hashInputs: ['layouts/D-CURE/routes.json', 'tools/assets/build-terrain.ts', { value: finale }],
    extraAssets: finale.props.map(p => p.asset),
    prepareFiles: [{ path: '.cache/layouts/D-CURE-finale.json', value: finale }],
    terrainCommand: 'tools/assets/build-terrain.ts',
    terrainArgs: ['--road-horizon'],
  }),
];
