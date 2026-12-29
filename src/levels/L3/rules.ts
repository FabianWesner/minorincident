/** Level 3 values for the shared systems (src/sim/level/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/level/levelRules';
import { npcTable } from '../../data/npcs';
import { l3 } from './data';
import { l3BaseCollision } from './collision';

function deckSpots(): { x: number; z: number }[] {
  const spots: { x: number; z: number }[] = [];
  for (let x = 168.4; x < 179.3; x += 1.3) for (const z of [-1.7, -0.55, 0.7, 1.85]) spots.push({ x, z });
  return spots;
}
/** The narrow elevated span beside l3-highway-car; the van divides the deck, the spots stay clear of the van and rails. */
const restingDeck = { x0: 167.5, x1: 179.5, spots: deckSpots() };

export const level3Rules = levelRules({
  perception: { concealedSightM: Infinity, openSightM: Infinity },
  allies: {
    restingDeck,
    leaderRunFromMs: 0.5,
    regroupBeyondMaxM: 0,
    squadPace: { sidestepScale: 1, regroupScale: 1, leadBaseM: 0.65, leadDivisor: 12, leadMaxM: 1.1, catchUpScale: 1.15, calmSecondRow: { behindM: 3.9, laneM: 0.7 } },
  },
  weather: {
    timeline: [
      { tick: 0, kind: 'haze' },
      { tick: 90 * 60, kind: 'ash', blend: 45, preset: { fog: 0.4, wind: 0.4, clouds: 0.3 } },
    ],
  },
  companion: { brakeResponse: { acceleration: 6, jerk: 48 }, leadUnderThreatS: 0.6 },
  respawn: { threatDelayS: l3.mercy.respawnDelayS },
  world: { npcTable: npcTable(3) },
  infected: {
    alphaMix: ['brute', 'brute', 'thrower'],
    infectedOnlyWalls: l3BaseCollision,
    ignoresDistantShots: true,
    arrivalsKeepDestination: true,
    pressHoldsTarget: true,
    focusRetention: 'authored-or-same-target',
  },
});
