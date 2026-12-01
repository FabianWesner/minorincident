/** Level 3 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';
import { npcTable } from '../../data/npcs';
import { l3 } from './data';
import { l3BaseCollision } from './collision';

function deckSpots(): { x: number; z: number }[] {
  const spots: { x: number; z: number }[] = [];
  for (let x = 168.4; x < 179.3; x += 1.3) for (const z of [-1.7, -0.55, 0.7, 1.85]) spots.push({ x, z });
  return spots;
}

export const level3Rules = levelRules({
  director: { lowTierCap: l3.density.caps.low },
  followers: { routeFollowers: 'companion-and-squad' },
  squad: { catchUpCapMs: 1.5, aimsWhileFollowing: true },
  companion: { leadUnderThreatS: 0.6 },
  respawn: { threatDelayS: l3.mercy.respawnDelayS },
  world: { npcTable: npcTable(3) },
  allies: {
    escortSquad: true,
    tracksCourierStep: true,
    // The narrow elevated span beside l3-highway-car; the van divides the deck, the spots stay clear of the van and rails.
    restingDeck: { x0: 167.5, x1: 179.5, spots: deckSpots() },
    compound: { minX: l3.map.zoneX, coverM: l3.soldiers.coverM },
  },
  infected: {
    infectedOnlyWalls: l3BaseCollision,
    sprinterEvery: l3.infected.sprinterEvery,
    farCrowdSlots: true,
    ignoresDistantShots: true,
    sightingKeepsFocus: 'same-target',
    arrivalHold: 'courier-focus',
    arrivalsKeepDestination: true,
    pressHoldsTarget: true,
  },
});
