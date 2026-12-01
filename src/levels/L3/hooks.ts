/** Level 3 decisions inside the shared systems (LevelSimHooks in src/sim/missions/level.ts). */
import type { LevelSimHooks } from '../../sim/missions/level';
import type { SimWorld } from '../../sim/world/SimWorld';
import { markDestructible } from '../../sim/district/destruction';
import { l3 } from './data';
import { levelThreeLayouts } from './layout';
import { l3Of } from './access';

/** The L3 mission state while the L3 story runs. */
const story = (world: SimWorld) => (l3Of(world.missions) ? world.missions!.state.l3 : undefined);

export const level3Hooks: LevelSimHooks = {
  /** No district stock is destructible; the copy keeps the shared source layouts untouched. */
  layout: {
    prepare: layouts =>
      markDestructible(
        levelThreeLayouts(layouts),
        () => {},
        district => district !== 'D-CORRIDOR',
      ),
  },
  infected: {
    /** The following squad officers. */
    squadMember: (world, id) => !!world.missions?.state.l3?.squad.some(m => m.id === id),
    /** The short retreat lunge: always on the high tier, from the second segment on the low tier. */
    retreatLunge: (world, tier) => tier === 'high' || (world.missions?.state.l3?.segment ?? -1) >= 1,
    /** Far crowds decide at full rate again for the finale. */
    crowdSlotsSuspended: world => !!l3Of(world.missions) && !!story(world)?.finaleAt,
  },
  respawn: { rescueSquad: world => world.missions?.state.l3?.squadIds },
  /** The survivors waiting for the evacuation are no target; they and the squad leader (until the fallback) stay human. */
  protects(world, e, how, playing) {
    const l3s = world.missions?.state.l3;
    if (how === 'untargeted') return !!l3s?.waitingIds?.includes(e.id);
    if (!playing || !l3s) return false;
    return !!l3s.waitingIds?.includes(e.id) || (!l3s.fallbackAt && e.id === l3s.squadIds[0]);
  },
  civilians: {
    /** The survivors waiting for the evacuation keep their routine. */
    step: (world, e, point) =>
      l3Of(world.missions) && point === 'calm' && story(world)?.waitingIds?.includes(e.id) ? 'routine' : undefined,
  },
  allies: {
    /** Once the retreat reaches the streets, targetless officers regroup rather than finishing the station's old firing position. */
    officersHoldSteps: world => !!l3Of(world.missions) && story(world)?.phase !== 'corridor',
    /** The army covers the retreat: following officers keep running through the open checkpoint while firing. */
    coversRetreat: (world, e, player) => !!l3Of(world.missions) && player.transform.x > l3.finale.passX && e.transform.x < l3.map.zoneX,
    /** Station-wave arrivals barely stagger under rifle fire. */
    stagger: (world, victim) =>
      l3Of(world.missions) && story(world)?.waves.some(q => q.dir === 'station' && q.id === victim.id) ? 0.1 : undefined,
  },
};
