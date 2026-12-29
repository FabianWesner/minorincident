import { installGroveOutbreak } from '../../sim/root/installGroveOutbreak';
import { performanceScenes, defaultPerformance } from './performanceFixture';
import type { LevelSceneSpec, LabLayoutRules } from '../../sim/level/labFixture';
import { setupFixture } from './labFixtures';
/** Exposes the authored geometry and controllers needed by Scene Lab through the level package. */
import { doorRoute } from './doorRoute';
import { routeAt } from '../../core/polyline';
import { routeLength } from '../../core/polyline';
export const labTools = {
  'outbreak-fixture': installGroveOutbreak,
  'sandbox-radio': 'L1.briefing',
  'performance-scenes': performanceScenes,
  'performance-default': defaultPerformance,
  'fixture-depot': setupFixture,
  'door-route': doorRoute,
  'door-route-at': routeAt,
  'door-route-length': routeLength,
};
declare module '../../sim/level/levelTools' {
  interface LevelTools {
    'outbreak-fixture': typeof installGroveOutbreak;
    'sandbox-radio': string;
    'fixture-depot': typeof setupFixture;
    'door-route': typeof doorRoute;
    'door-route-at': typeof routeAt;
    'door-route-length': typeof routeLength;
  }
}

export const labLayout = (spec: LevelSceneSpec): Partial<LabLayoutRules> => ({
  compositionId: spec.layout?.level === 'L1' ? 'L1' : undefined,
  authoredStart: !!spec.l1Placement,
  fullColliders: !!spec.l1Placement,
  allAnchors: !!spec.l1Placement,
});
