/** Level 3 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { LevelSimHooks } from '../../sim/level/level';
import type { SimWorld } from '../../sim/root/SimWorld';
import { markDestructible } from '../../sim/district/destruction';
import { l3 } from './data';
import { levelThreeLayouts } from './layout';
import { l3Of } from './access';

function deckSpots(): { x: number; z: number }[] {
  const spots: { x: number; z: number }[] = [];
  for (let x = 168.4; x < 179.3; x += 1.3) for (const z of [-1.7, -0.55, 0.7, 1.85]) spots.push({ x, z });
  return spots;
}
/** The narrow elevated span beside l3-highway-car; the van divides the deck, the spots stay clear of the van and rails. */
const restingDeck = { x0: 167.5, x1: 179.5, spots: deckSpots() };
const compound = { minX: l3.map.zoneX, coverM: l3.soldiers.coverM };

/** The L3 mission state while the L3 story runs. */
const story = (world: SimWorld) => (l3Of(world.systems.missions) ? world.systems.missions!.state.l3 : undefined);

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
    squadMember: (world, id) => !!world.systems.missions?.state.l3?.squad.some(m => m.id === id),
    /** The short retreat lunge, on throughout the level. */
    retreatLunge: () => true,
    /** Far crowds decide on stable slots; at full rate again for the finale. */
    farCrowdSlots: world => !(l3Of(world.systems.missions) && story(world)?.finaleAt),
    sprinterEvery: () => l3.infected.sprinterEvery,
  },
  companion: { leadUnderThreatS: () => 0.6 },
  followers: { squadCatchUpCapMs: () => 1.5, squadAimsWhileFollowing: () => true },
  respawn: { rescueSquad: world => world.systems.missions?.state.l3?.squadIds },
  /** The survivors waiting for the evacuation are no target; they and the squad leader (until the fallback) stay human. */
  protects(world, e, how, playing) {
    const l3s = world.systems.missions?.state.l3;
    if (how === 'untargeted') return !!l3s?.waitingIds?.includes(e.id);
    if (!playing || !l3s) return false;
    return !!l3s.waitingIds?.includes(e.id) || (!l3s.fallbackAt && e.id === l3s.squadIds[0]);
  },
  civilians: {
    /** The survivors waiting for the evacuation keep their routine. */
    step: (world, e, point) =>
      l3Of(world.systems.missions) && point === 'calm' && story(world)?.waitingIds?.includes(e.id) ? 'routine' : undefined,
  },
  allies: {
    escortSquad: () => true,
    tracksCourierStep: () => true,
    restingDeck: () => restingDeck,
    compound: () => compound,
    /** Once the retreat reaches the streets, targetless officers regroup rather than finishing the station's old firing position. */
    officersHoldSteps: world => !!l3Of(world.systems.missions) && story(world)?.phase !== 'corridor',
    /** The army covers the retreat: following officers keep running through the open checkpoint while firing. */
    coversRetreat: (world, e, player) =>
      !!l3Of(world.systems.missions) && player.transform.x > l3.finale.passX && e.transform.x < l3.map.zoneX,
    /** Station-wave arrivals barely stagger under rifle fire. */
    stagger: (world, victim) =>
      l3Of(world.systems.missions) && story(world)?.waves.some(q => q.dir === 'station' && q.id === victim.id) ? 0.1 : undefined,
  },
};
