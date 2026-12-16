/**
 * L4 camp gate: the jersey barriers that close the convoy gap behind the parked column and open at "Fall back!". PO 2026-12-16 ("I'm not
 * a big fan of these stone walls anymore. Maybe we can just not have them."): the military wall is gone; `perimeter` only clears wall
 * segments a checkpoint saved by an older build may still hold. Functions of the LevelFourWar controller.
 */
import { l4, l4ConvoyGate } from '../data';
import { spawnSetPiece } from '../../../sim/missions/kit/setPiece';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { CoverWall } from '../../../sim/combat/HitQuery';
import { type LevelFourWar, NAV_GATE } from '../LevelFourWar';

/** Clear any wall segment restored from an older checkpoint (no wall is built any more). */
export function perimeter(war: LevelFourWar): void {
  for (const e of [...war.world.entities.values()].filter(x => x.barricade?.slot.groupId === 'l4-wall')) {
    if (!e.barricade) continue;
    war.world.solids.setBarrier(e.barricade.slot.id, null);
    war.world.systems.interactables?.unblock(e.id);
    war.world.spatial.delete(e.id);
    war.world.entities.delete(e.id);
  }
  war.infected.nav.setPlayerBounds(null);
}

export function gateWalls(war: LevelFourWar): CoverWall[] {
  return war.s.gateIds
    .map(id => war.world.entities.get(id))
    .filter((e): e is EntitySnapshot => !!e)
    .map(e => ({ x: e.transform.x, y: 0.5, z: e.transform.z, halfX: 0.4, halfY: 0.5, halfZ: 1.5 }));
}

/**
 * "The gate closes behind the convoy": jersey barriers close the gap the column turned in through, from the last bus inside to the south
 * (a navigation blocker for everyone, removed at the line break).
 */
export function closeGate(war: LevelFourWar): void {
  const { world } = war,
    s = war.s,
    p = l4.perimeter;
  if (!s.gateIds.length)
    for (const z of l4ConvoyGate.z) s.gateIds.push(spawnSetPiece(world, p.barrier, { x: l4ConvoyGate.x, z, yaw: Math.PI / 2 }).id);
  gateNav(war, true);
}

export function gateNav(war: LevelFourWar, blocked: boolean): void {
  for (const [k, wall] of gateWalls(war).entries())
    war.world.events.emit({ type: 'world.blocker.changed', tick: war.world.tick, id: NAV_GATE + k, blocked, wall });
}

/** "Fall back!": the soldiers open the gate (the barriers go). */
export function openGate(war: LevelFourWar): void {
  gateNav(war, false);
  for (const id of war.s.gateIds) {
    const e = war.world.entities.get(id);
    if (e) e.hidden = true;
  }
}
