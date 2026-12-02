import type { SimWorld } from '../../sim/root/SimWorld';
import type { LevelSceneSpec, LabLayoutRules } from '../../sim/level/labFixture';
import { setupFixture } from './labFixtures';
/** Exposes the authored geometry and controllers needed by Scene Lab through the level package. */
import { l4 } from './data';
import { convoyFootprint } from './L4ConvoyClearance';
import { convoyOverlaps } from './L4ConvoyClearance';
export const labTools = {
  'convoy-overlap-sample': convoyOverlap,
  'fixture-convoy': setupFixture,
  'convoy-data': l4,
  'convoy-footprint': convoyFootprint,
  'convoy-overlaps': convoyOverlaps,
};
declare module '../../sim/level/levelTools' {
  interface LevelTools {
    'convoy-overlap-sample': typeof convoyOverlap;
    'fixture-convoy': typeof setupFixture;
    'convoy-data': typeof l4;
    'convoy-footprint': typeof convoyFootprint;
    'convoy-overlaps': typeof convoyOverlaps;
  }
}

export const labLayout = (spec: LevelSceneSpec): Partial<LabLayoutRules> => ({
  fullColliders: !!spec.l4Convoy,
  allAnchors: !!spec.l4Convoy,
});

function convoyOverlap(world: SimWorld): boolean {
  const convoy = world.systems.missions?.state.l4?.convoyIds;
  return !!(
    convoy &&
    [...world.entities.iterate()].some(
      e =>
        !e.hidden &&
        !e.corpse &&
        e.health.current > 0 &&
        (e.civilian || e.infected || e.companion || e.escort || e.id === 1) &&
        convoy.some((id, i) => {
          const v = world.entities.get(id);
          return !!v && convoyOverlaps(v.transform, i, e.transform, convoyFootprint(e));
        }),
    )
  );
}
