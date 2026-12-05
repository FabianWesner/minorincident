import subway from '../../../public/assets/layouts/D-SUBWAY.layout.json' with { type: 'json' };
import type { PlacementTransform } from '../../content/districts/types';

/** The exit observation point handed to the ruined city on the other side of the subway stairs. */
export const subwayExitView = structuredClone(subway.anchors['photo-l6-exit-night']) as PlacementTransform;

declare module '../../sim/level/level' {
  interface LevelPackage {
    readonly subwayExitView?: PlacementTransform;
  }
}
