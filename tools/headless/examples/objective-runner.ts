/**
 * Example policy for `npm run play:headless -- run --level L1 --policy tools/headless/examples/objective-runner.ts`.
 * Level-agnostic: it reads only the observation (what the HUD and the screen show) and plays with the player's controls.
 * - fight what is close with the best usable weapon; back off toward open ground when surrounded and hurt
 * - use objective rings, prompts and nearby pickups (weapons, medkits when hurt)
 * - take a nearby car or the bike for long legs, then drive along the route
 * - otherwise follow the street network (`routeTo`) to the objective marker; without a marker, search the open ground
 * A starting point for agent policies, not a completion bot: scripted beats need level knowledge it does not have.
 */
import type { Decision } from '../run';
import type { ActorView, Observation, WeaponView } from '../observation';
import type { Compass, Controls, Point } from '../controls';

/** Decide every 0.1 s. */
export const decisionTicks = 6;

const memory = {
  level: null as string | null,
  last: null as { x: number; z: number; tick: number } | null,
  unstickUntil: 0,
  unstickDir: 'N' as Compass,
  stuckCount: 0,
  boardTried: new Map<number, number>(),
  searchDir: 'N' as Compass,
  /** Ticks spent per 6 m cell: the search prefers ground it has not walked yet. */
  visited: new Map<string, number>(),
  searchUntil: 0,
};

const ranged = (w: WeaponView | null) => !!w && w.category !== 'melee' && w.category !== 'ability' && (w.ammo ?? 1) > 0;
/** The weapon to switch to, if any: a loaded gun for a threat beyond melee reach, melee when the gun is empty or absent. */
function betterWeapon(o: Observation, d: number): WeaponView | undefined {
  const p = o.player!,
    weapons = p.weapons.filter(w => w.key !== undefined);
  const current = p.weapon;
  const safe = (w: WeaponView | null) => ranged(w) && (!w!.splash || d > w!.splash + 1.5);
  if (safe(current)) return undefined;
  const gun = weapons.find(safe);
  if (gun && d > 4) return gun;
  if (ranged(current)) return gun ?? weapons.find(w => w.category === 'melee'); // an explosive too close: change weapons
  if (!current || (current.category !== 'melee' && !ranged(current))) return weapons.find(w => w.category === 'melee');
  return undefined;
}
/** The compass direction with the most open ground, preferring ones pointing away from `from`. */
function openWay(o: Observation, away?: Point): Compass {
  const p = o.player!,
    open = o.open ?? ({} as Record<Compass, number>);
  let best: Compass = 'N',
    score = -Infinity;
  for (const [dir, m] of Object.entries(open) as [Compass, number][]) {
    const v = unit[dir];
    const awayScore = away ? ((p.x - away.x) * v.x + (p.z - away.z) * v.z) / Math.max(1, Math.hypot(p.x - away.x, p.z - away.z)) : 0;
    const s = m + awayScore * 10;
    if (s > score) {
      score = s;
      best = dir;
    }
  }
  return best;
}
const cellKey = (x: number, z: number) => `${Math.floor(x / 6)},${Math.floor(z / 6)}`;
const unit: Record<Compass, Point> = {
  N: { x: 0, z: -1 },
  NE: { x: 0.7071, z: -0.7071 },
  E: { x: 1, z: 0 },
  SE: { x: 0.7071, z: 0.7071 },
  S: { x: 0, z: 1 },
  SW: { x: -0.7071, z: 0.7071 },
  W: { x: -1, z: 0 },
  NW: { x: -0.7071, z: -0.7071 },
};

/** Combat that must take over: a weapon switch, or backing off when surrounded and hurt. */
function fightFirst(o: Observation, enemies: ActorView[]): Decision | null {
  const p = o.player!;
  const nearest = enemies[0];
  if (!nearest) return null;
  const close = enemies.filter(e => e.d < 4);
  if (close.length >= 3 && p.hp < p.max * 0.45) {
    const centre = { x: close.reduce((s, e) => s + e.x, 0) / close.length, z: close.reduce((s, e) => s + e.z, 0) / close.length };
    return { move: openWay(o, centre), aim: { x: nearest.x, z: nearest.z }, attack: ranged(p.weapon) };
  }
  const want = betterWeapon(o, nearest.d);
  if (want && !want.selected && want.key !== undefined) return { controls: { weapon: want.key }, ticks: 2 };
  // A melee weapon against one or two bodies in reach: stand and swing.
  if (!ranged(p.weapon) && nearest.d <= 2.2 && close.length <= 2) return { aim: { x: nearest.x, z: nearest.z }, attack: true };
  return null;
}
/** Keep heading for the objective while shooting (or swinging at) the nearest threat in reach. */
function withAttack(o: Observation, enemies: ActorView[], d: Decision): Decision {
  const nearest = enemies[0];
  const w = o.player!.weapon;
  const reach = ranged(w) ? 14 : 2.4;
  if (!nearest || nearest.d > reach || (w?.splash && nearest.d <= w.splash + 1.5)) return d;
  const wrapped = 'controls' in d || 'ticks' in d || 'until' in d;
  const controls = wrapped ? (d as { controls?: Controls }).controls : (d as Controls);
  if (controls?.interact || controls?.holdInteract || controls?.weapon) return d;
  const attack: Controls = { ...controls, aim: { x: nearest.x, z: nearest.z }, attack: true };
  return wrapped ? { ...(d as object), controls: attack } : attack;
}

/** Not moving for 2 s: side-step (rotating through the open directions on repeats), then try the straight line. */
function stuck(o: Observation): Decision | null {
  const p = o.player!;
  if (!memory.last || o.tick - memory.last.tick >= 120) {
    const still = !!memory.last && Math.hypot(p.x - memory.last.x, p.z - memory.last.z) < 0.5;
    memory.last = { x: p.x, z: p.z, tick: o.tick };
    memory.stuckCount = still ? memory.stuckCount + 1 : 0;
    if (still) {
      memory.unstickUntil = o.tick + 60;
      const ways = (Object.entries(o.open ?? {}) as [Compass, number][]).filter(([, m]) => m >= 2).map(([dir]) => dir);
      memory.unstickDir = ways.length ? ways[memory.stuckCount % ways.length]! : openWay(o);
    }
  }
  if (o.tick >= memory.unstickUntil) return null;
  const target = o.objective?.target;
  // Every other attempt walks the straight line (a route planner without a route stands still).
  return memory.stuckCount % 2 === 0 && target ? { moveTo: target } : { move: memory.unstickDir };
}

export default function objectiveRunner(o: Observation): Decision {
  if (memory.level !== o.level) {
    memory.level = o.level;
    memory.last = null;
    memory.unstickUntil = memory.searchUntil = memory.stuckCount = 0;
    memory.boardTried.clear();
    memory.visited.clear();
  }
  const p = o.player;
  if (!p || p.dead || o.phase !== 'playing' || o.story?.lockInput) return {};
  const enemies = o.actors.filter(a => a.role === 'enemy');
  if (p.vehicle) return navigate(o);
  return fightFirst(o, enemies) ?? withAttack(o, enemies, navigate(o));
}

/** Where to go and what to use: rings, prompts, pickups, rides, survivor cues, the marker, or the unsearched ground. */
function navigate(o: Observation): Decision {
  const p = o.player!;
  const enemies = o.actors.filter(a => a.role === 'enemy');
  // Rings complete while standing still or holding E; prompts take a tap.
  if (o.objective?.ring) return { holdInteract: true };
  if (o.prompt && !p.vehicle) return { interact: true, ticks: 2 };
  const target = o.objective?.target ?? null;
  const far = target ? (o.objective!.distance ?? 0) : 0;
  // Pickups in view: weapons always, medkits when hurt.
  const pickup = o.actors.find(
    a => a.role === 'pickup' && a.d < 12 && (a.label?.startsWith('weapon.') ? !p.weapons.some(w => w.id === a.label) : p.hp < p.max * 0.6),
  );
  if (pickup && !p.vehicle && !enemies.some(e => e.d < 5))
    return pickup.d < 1.2 ? { controls: { interact: true }, ticks: 2 } : { moveTo: { x: pickup.x, z: pickup.z } };
  // A long leg: board a free car or the bike close by.
  if (!p.vehicle && far > 60) {
    const ride = o.actors.find(a => (a.role === 'vehicle' || a.role === 'bicycle') && a.d < 10 && (memory.boardTried.get(a.id) ?? 0) < 6);
    if (ride) {
      if (ride.d < 2.5) {
        memory.boardTried.set(ride.id, (memory.boardTried.get(ride.id) ?? 0) + 1);
        return { controls: { interact: true }, ticks: 10 };
      }
      return { routeTo: { x: ride.x, z: ride.z } };
    }
  }
  const here = cellKey(p.x, p.z);
  memory.visited.set(here, (memory.visited.get(here) ?? 0) + decisionTicks);
  const unstick = stuck(o);
  if (unstick) return unstick;
  // The HUD calls back to the group: a survivor under attack, or one left behind (escorts end only with the group).
  const callback = o.cues?.alarm ?? (o.cues?.find && o.cues.find.d > 12 ? o.cues.find : undefined);
  if (callback) return { routeTo: { x: callback.x, z: callback.z } };
  if (!target) {
    // The HUD's survivor cues: a heard sign of life or the next person to find.
    const cue = o.cues?.find ?? o.cues?.heard;
    if (cue) return cue.d < 2 ? { controls: { interact: true }, ticks: 2 } : { routeTo: { x: cue.x, z: cue.z } };
    // No marker: walk the open ground toward places not yet searched until something shows up.
    if (o.tick >= memory.searchUntil) {
      let best = -Infinity;
      for (const [dir, m] of Object.entries(o.open ?? {}) as [Compass, number][]) {
        if (m < 3) continue;
        const v = unit[dir],
          ahead = cellKey(p.x + v.x * Math.min(m, 12), p.z + v.z * Math.min(m, 12));
        const score = m / 4 - (memory.visited.get(ahead) ?? 0) / 30 + (((o.tick * 7919 + dir.length * 104729) % 1000) / 1000) * 0.5; // deterministic jitter
        if (score > best) {
          best = score;
          memory.searchDir = dir;
        }
      }
      memory.searchUntil = o.tick + 150;
    }
    return { move: memory.searchDir };
  }
  // Near the marker, press E now and then (pickups, doors, vehicles use E).
  if (far < 2.5) return { moveTo: target, interact: o.tick % 60 < 6 };
  return { routeTo: target };
}
