import { compoundDefence } from './allyTactics';
import { squadTravel } from './travel';
/** Level 3 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { LevelSimHooks } from '../../sim/level/level';
import type { SimWorld } from '../../sim/root/SimWorld';
import { markDestructible } from '../../sim/district/destruction';
import { levelThreeLayouts } from './layout';
import { l3Of } from './access';
import { infectedTraits } from '../../data/infected';
import { l3 } from './data';

/** The L3 mission state while the L3 story runs. */
const story = (world: SimWorld) => (l3Of(world.systems.missions) ? world.systems.missions!.state.l3 : undefined);

export const level3Hooks: LevelSimHooks = {
  infected: {
    spawnArchetype(id, admitted) {
      if (!infectedTraits(id)?.regular) return undefined;
      return (admitted + 1) % l3.infected.sprinterEvery === 0 ? 'infected.sprinter' : 'infected.runner';
    },
  },
  followers: { travel: squadTravel },
  /** No district stock is destructible; the copy keeps the shared source layouts untouched. */
  layout: {
    geometry: {
      prepare: layouts =>
        markDestructible(
          levelThreeLayouts(layouts),
          () => {},
          district => district !== 'D-CORRIDOR',
        ),
    },
  },
  /** The survivors waiting for the evacuation are no target; they and the squad leader (until the fallback) stay human. */
  protects(world, e, how, playing) {
    const l3s = world.systems.missions?.state.l3;
    if (how === 'untargeted') return !!l3s?.waitingIds?.includes(e.id);
    if (!playing || !l3s) return false;
    return !!l3s.waitingIds?.includes(e.id) || (!l3s.fallbackAt && e.id === l3s.squadIds[0]);
  },
  allies: {
    tactics: compoundDefence,
    /** Station-wave arrivals barely stagger under rifle fire. */
    stagger: (world, victim) =>
      l3Of(world.systems.missions) && story(world)?.waves.some(q => q.dir === 'station' && q.id === victim.id) ? 0.1 : undefined,
  },
};
