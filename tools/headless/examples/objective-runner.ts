/**
 * Example policy for `npm run play:headless -- run --level L1 --policy tools/headless/examples/objective-runner.ts`.
 * It reads only the observation (what the HUD would show) and plays with the player's controls: fight what is close,
 * use rings and prompts, otherwise follow the street network to the objective marker. A starting point for agent
 * policies, not a completion bot: scripted beats (vehicles, escorts, bosses) need level knowledge it does not have.
 */
import type { Decision } from '../run';
import type { Observation } from '../observation';

/** Decide every 0.1 s. */
export const decisionTicks = 6;

let last: { x: number; z: number; tick: number } | null = null;
let unstickUntil = 0;

export default function objectiveRunner(o: Observation): Decision {
  const p = o.player;
  if (!p || p.dead || o.phase !== 'playing') return {};
  const ranged = p.weapon !== null && p.weapon.category !== 'melee' && (p.weapon.ammo ?? 1) > 0;
  const reach = ranged ? 14 : 2.6;
  const threat = o.actors.find(a => a.role === 'enemy' && a.d <= reach);
  if (threat && !p.vehicle) {
    // No weapon at all (unarmed start): attacking still swings fists; keep moving away from crowds otherwise.
    return { aim: { x: threat.x, z: threat.z }, attack: true };
  }
  // Rings complete while standing still or holding E.
  if (o.objective?.ring) return { holdInteract: true };
  if (o.prompt) return { interact: true, ticks: 2 };
  const target = o.objective?.target;
  if (!target) return {};
  // Stuck for 2 s: side-step for half a second.
  if (last && o.tick - last.tick >= 120) {
    if (Math.hypot(p.x - last.x, p.z - last.z) < 0.5) unstickUntil = o.tick + 30;
    last = { x: p.x, z: p.z, tick: o.tick };
  } else if (!last) last = { x: p.x, z: p.z, tick: o.tick };
  if (o.tick < unstickUntil) return { move: { x: -(target.z - p.z), z: target.x - p.x } };
  // Near the marker, press E now and then (pickups, doors, vehicles use E).
  if (o.objective!.distance !== null && o.objective!.distance < 2.5) return { moveTo: target, interact: o.tick % 60 < 6 };
  return { routeTo: target };
}
