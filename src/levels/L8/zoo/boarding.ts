/**
 * L8 zoo boarding: the APC boarding of the group and their wait slots. Functions of the LevelEightZoo controller.
 */
import { dCos, dHypot, dSin } from '../../../core/deterministicMath';
import { l8EncounterGates, l8Route, inRect } from '../data/bosses';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { Point } from '../../../sim/npc/types';
import { dist as distance } from '../../../core/maths';
import { findClear } from '../../../core/findClear';
import { Boarding } from '../../../sim/vehicles/Boarding';
import { perceivedThreat } from '../../../sim/npc/threatReaction';
import { arenaBoss } from '../actorState';
import { type LevelEightZoo, jamWindow, releaseArenaWait } from '../LevelEightZoo';

/** The APC boarding (the one boarding service at the L7 cadence): a queue four abreast running out from the passenger
 * door, the seat hand-over, the jam nudge and the PO 2026-11-30 P1 guard (nobody climbed in for 5 s while members wait:
 * the nearest is recovered). Created when boarding first starts: the parked hull has settled by then. */
export function apcBoarding(controller: LevelEightZoo): Boarding {
  if (controller.boardingService) return controller.boardingService;
  const w = controller.w,
    door = w.systems.vehicles!.passengerDoor(controller.state.carId),
    car = w.entities.get(controller.state.carId)!.transform,
    length = dHypot(door.x - car.x, door.z - car.z) || 1,
    back = { x: (door.x - car.x) / length, z: (door.z - car.z) / length };
  return (controller.boardingService = new Boarding(w, {
    vehicleId: controller.state.carId,
    handover: 'seat',
    door,
    queue: { at: { x: door.x + back.x * 1.7, z: door.z + back.z * 1.7 }, back, columns: 4, rowM: 0.9, colM: 0.85 },
    config: { jam: jamWindow, idleTicks: 300 },
  }));
}

/** The wait spot outside the next cage while its fight runs or the courier is at its gate (null otherwise): only the
 * courier and the corgi enter; followers resume after it is clear. Sets and clears the arena-wait marks. */
/** How many armed soldiers of the same half (even or odd slots) come before this one: everybody has a place of his own. */
function fighterRank(controller: LevelEightZoo, slot: number): number {
  return controller.followers().filter(f => {
    const c = f.civilian!,
      own = c.survivor?.slot ?? slot;
    return own < slot && own % 2 === slot % 2 && c.ally?.role === 'soldier' && !!c.ally.gun;
  }).length;
}

export function waitSlot(controller: LevelEightZoo, e: EntitySnapshot, slot: number): Point | null {
  const w = controller.w,
    s = controller.state,
    c = e.civilian!,
    p = w.entities.get(1)!;
  const active = s.arenas.find(a => a.phase === 1 || a.phase === 2);
  const next = active ?? s.arenas.find(a => a.phase !== 3);
  const nextIndex = next ? s.arenas.indexOf(next) : -1,
    prior = nextIndex > 0 ? s.arenas[nextIndex - 1] : undefined;
  const routeOpen = nextIndex === 0 ? !!s.sealedAt : prior?.phase === 3;
  const stage = next && l8Route.find(r => r.id === next.id);
  const gate = stage?.entry ?? (next?.id === 'elephant' ? l8EncounterGates.elephantEntry : undefined);
  const waiting = routeOpen && !!stage && !!gate && (!!active || inRect(p.transform, stage.zone) || distance(p.transform, gate) <= 12);
  const ally = c.ally;
  if (!waiting || !stage || !gate) {
    if (c.survivor!.arenaWait || ally?.arenaWait) releaseArenaWait(c);
    return null;
  }
  // PO 2026-12-16 ("even the soldiers can join and help me fighting these four animals"): every other armed soldier of the
  // group (odd slots) follows her into the cage once its fight runs (the fences are walls to its sight, so it could only
  // fire through the gate from outside) and takes a spot 4-6 m behind her, on the gate side. The rest guard the waiting
  // civilians from the gate's inner mouth (lane/l8-survivors: with all of them behind her, runners bit 6-19 of 28 at the
  // gates). Hale keeps his yard beat.
  // Even slots hold the gate's inner mouth instead (sight into the cage and out over the waiting group).
  const fighter = ally?.role === 'soldier' && !!ally.gun && active && inRect(p.transform, stage.zone);
  if (fighter && slot % 2 === 0 && !(e.id === s.haleId && next?.id === 'elephant')) {
    const ix = (stage.zone.x0 + stage.zone.x1) / 2 - gate.x,
      iz = (stage.zone.z0 + stage.zone.z1) / 2 - gate.z,
      il = dHypot(ix, iz) || 1,
      rank = fighterRank(controller, slot),
      along = ((rank % 3) - 1) * 1.5,
      deep = 1.8 + Math.floor(rank / 3) * 1.5;
    const at = { x: gate.x + (ix / il) * deep - (iz / il) * along, z: gate.z + (iz / il) * deep + (ix / il) * along };
    if (w.systems.infected!.nav.clear(at.x, at.z, 0.35)) {
      if (c.survivor!.arenaWait || ally!.arenaWait) releaseArenaWait(c);
      return standOff(controller, e, active!.ids, at, stage.zone);
    }
  }
  if (fighter && slot % 2 === 1 && !(e.id === s.haleId && next?.id === 'elephant')) {
    const bx = gate.x - p.transform.x,
      bz = gate.z - p.transform.z,
      bl = dHypot(bx, bz) || 1,
      rank = fighterRank(controller, slot),
      side = ((rank % 3) - 1) * 2,
      back = 6 - Math.floor(rank / 3) * 1.6;
    const at = {
      x: p.transform.x + (bx / bl) * back - (bz / bl) * side,
      z: p.transform.z + (bz / bl) * back + (bx / bl) * side,
    };
    if (c.survivor!.arenaWait || ally!.arenaWait) releaseArenaWait(c);
    if (inRect(at, stage.zone) && w.systems.infected!.nav.clear(at.x, at.z, 0.35))
      return standOff(controller, e, active!.ids, at, stage.zone);
    const near = { x: p.transform.x + (bx / bl) * 3 - (bz / bl) * side * 0.6, z: p.transform.z + (bz / bl) * 3 + (bx / bl) * side * 0.6 };
    return standOff(controller, e, active!.ids, near, stage.zone);
  }
  const outwardX = gate.x - (stage.zone.x0 + stage.zone.x1) / 2,
    outwardZ = gate.z - (stage.zone.z0 + stage.zone.z1) / 2;
  const length = dHypot(outwardX, outwardZ) || 1,
    nx = outwardX / length,
    nz = outwardZ / length,
    tx = -nz,
    tz = nx;
  const goal = {
    x: gate.x + nx * (2.8 + Math.floor(slot / 5) * 1.6) + tx * (((slot % 5) - 2) * 1.2),
    z: gate.z + nz * (2.8 + Math.floor(slot / 5) * 1.6) + tz * (((slot % 5) - 2) * 1.2),
  };
  // Hale's first elephant charge beat requires him at the yard entrance,
  // including when he has joined the survivor roster.
  if (e.id === s.haleId && next?.id === 'elephant') Object.assign(goal, { x: gate.x + nx * 4, z: gate.z + nz * 4 });
  c.survivor!.arenaWait = true;
  if (ally) {
    ally.arenaWait = true;
    ally.hold = true;
  }
  // PO 2026-11-30 ("in the primate cage some are just standing outside"): a wait spot must also be in direct reach of
  // the ground in front of the gate (rear rows of a full roster landed beyond the corridor fence in the next lane);
  // otherwise the nearest such spot is used (cached per stage and slot).
  const key = `${stage.id}:${slot}`,
    cached = controller.waitSlots.get(e.id);
  if (cached?.key === key) Object.assign(goal, cached.at);
  else {
    const nav = w.systems.infected!.nav;
    const front = { x: gate.x + nx * 1.6, z: gate.z + nz * 1.6 };
    const usable = (q: Point) => !inRect(q, stage.zone) && nav.clear(q.x, q.z, 0.35) && nav.visible(front, q, 0.35);
    if (!usable(goal)) {
      const candidate = findClear({ ...goal }, { from: 1, to: 8, step: 1 }, usable);
      if (candidate) Object.assign(goal, candidate);
      if (!usable(goal)) Object.assign(goal, front);
    }
    controller.waitSlots.set(e.id, { key, at: { x: goal.x, z: goal.z } });
  }
  // PO 2026-12-16 (open arena gates): the shared threat reaction (npc/threatReaction.ts) runs a held person to the courier,
  // which here is into the cage. A civilian waiting outside who sees a live animal or infected within 8 m backs off along
  // the gate's outward line instead (9 m out, its row and column kept), showing fear, and returns once it is gone.
  // Only an arena animal (coming out through the open gate) drives them back; runners at the wait are the guards' work, and
  // backing away from them walked the group out of the guards' cover into the next runners (12-16: 19 of 28 bitten).
  const threat = !ally?.gun ? perceivedThreat(w, e, 8) : undefined;
  if (threat && arenaBoss(threat)) {
    const back = {
      x: gate.x + nx * (9 + Math.floor(slot / 5) * 1.6) + tx * (((slot % 5) - 2) * 1.2),
      z: gate.z + nz * (9 + Math.floor(slot / 5) * 1.6) + tz * (((slot % 5) - 2) * 1.2),
    };
    c.dangerUntil = Math.max(c.dangerUntil ?? 0, w.tick + 30);
    if (!inRect(back, stage.zone) && w.systems.infected!.nav.clear(back.x, back.z, 0.35)) return back;
  }
  // A blocked wait spot never falls back to the courier inside the cage: the follower stands where it is.
  return w.systems.infected!.nav.clear(goal.x, goal.z, 0.35) ? goal : { x: e.transform.x, z: e.transform.z };
}

/** The route toward a wait spot (g-l8-campaign, campaign seed 1: the courier reached the zebra gate while 17 survivors were
 * still at the primate door; their spot 65 m on was searched on the crowd grid, which a thrown debris crate in the 1.6 m
 * door closes, and they stood there for the rest of the level). A spot over 10 m away routes like a separated follower:
 * the survivor-body grid, the long search, and the unjam nudge that shoves loose debris ahead. */
export function waitRoute(controller: LevelEightZoo, e: EntitySnapshot, wait: Point): { budget: number; nav?: 'body'; unjam?: boolean } {
  return controller.breached && distance(e.transform, wait) > 10 ? { budget: 16000, nav: 'body', unjam: true } : { budget: 2400 };
}

/** Distance (m) a fighting soldier keeps from an arena animal's body. */
const standOffM = 7;
/** Margin (m) a soldier keeps outside a drawn telegraph (circle or charge lane). */
const tellMarginM = 1.2;

/** True when `q` lies in a live telegraph or active move of an arena animal (its circle swept along the move's lane). */
function inTell(a: NonNullable<NonNullable<EntitySnapshot['infected']>['specialAttack']>, q: Point): boolean {
  if (a.stage === 'recovery' || !a.area) return false;
  const end = a.destination ?? a.area,
    lx = end.x - a.area.x,
    lz = end.z - a.area.z,
    len2 = lx * lx + lz * lz,
    t = len2 > 0 ? Math.max(0, Math.min(1, ((q.x - a.area.x) * lx + (q.z - a.area.z) * lz) / len2)) : 0;
  return dHypot(q.x - (a.area.x + lx * t), q.z - (a.area.z + lz * t)) <= a.area.radius + tellMarginM;
}

/**
 * PO 2026-12-17 ("They also do not find very clever, they do not try to protect themselves"): an armed soldier in a cage
 * fight keeps ~7 m from every live animal and stands outside every drawn tell (circle or charge lane). When its spot is
 * unsafe it takes the nearest safe spot on rings round it (inside the cage, on clear ground); none: it backs off behind
 * the courier, away from the nearest animal.
 */
export function standOff(
  controller: LevelEightZoo,
  e: EntitySnapshot,
  ids: number[],
  at: Point,
  zone: Parameters<typeof inRect>[1],
): Point {
  const w = controller.w;
  const animals = ids
    .map(id => w.entities.get(id))
    .filter((a): a is EntitySnapshot => !!a && a.health.current > 0 && !!a.infected && !!arenaBoss(a));
  if (!animals.length) return at;
  const safe = (q: Point) =>
    animals.every(a => distance(a.transform, q) >= standOffM && !(a.infected!.specialAttack && inTell(a.infected!.specialAttack, q)));
  if (safe(at)) return at;
  const others = controller.followers().filter(f => f.id !== e.id && f.civilian?.ally);
  const taken = (q: Point) => others.some(f => distance(f.transform, q) < 1.1);
  const nav = w.systems.infected!.nav;
  for (const r of [2, 4, 6, 8])
    for (let k = 0; k < 12; k++) {
      const angle = (k * Math.PI) / 6;
      const q = { x: at.x + dCos(angle) * r, z: at.z + dSin(angle) * r };
      if (inRect(q, zone) && nav.clear(q.x, q.z, 0.35) && safe(q) && !taken(q)) return q;
    }
  const p = w.entities.get(1)!.transform;
  const near = animals.reduce((m, a) => (distance(a.transform, e.transform) < distance(m.transform, e.transform) ? a : m));
  const ax = p.x - near.transform.x,
    az = p.z - near.transform.z,
    al = dHypot(ax, az) || 1;
  const back = { x: p.x + (ax / al) * 4, z: p.z + (az / al) * 4 };
  return nav.clear(back.x, back.z, 0.35) ? back : at;
}
