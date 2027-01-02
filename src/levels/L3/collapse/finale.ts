import { snapToClear } from '../../../core/findClear';
/**
 * L3 finale: pullback slots, the barrier, the finale and surge, the evacuation zone and the evacuation. Functions of
 * the LevelThreeCollapse controller.
 */
import { ArmyCheckpointBoom } from '../ArmyCheckpointBoom';
import { l3, l3ArmyOffset, l3PopulationCount } from '../data';
import type { EntitySnapshot } from '../../../sim/world/types';
import { isHealthySurvivor, type Point } from '../../../sim/npc/types';
import { TICKS_PER_SECOND as TICKS, dist, ticks } from '../../../core/maths';
import { findClear } from '../../../core/findClear';
import type { LevelThreeCollapse } from '../LevelThreeCollapse';
import { rushPursuer } from './horde';
import { mercyFraction } from './mercy';
import { climbIn, doorPlane, wayInto } from '../../../sim/vehicles/climbIn';
import { l3Dressing } from '../layout';

/** Distinct resting spots inside the arm, clear of the checkpoint's parked van. */
export function pullbackSlot(controller: LevelThreeCollapse, e: EntitySnapshot, slot: number): Point {
  const previous = controller.retry.pullbackSlots.get(e.id);
  if (previous) return previous;
  const w = controller.world,
    at = { x: l3.map.zoneX + 3 + Math.floor(slot / 4) * 1.8, z: ((slot % 4) - 1.5) * 1.8 };
  const p = findClear(
    at,
    { from: 0, to: 6, step: 0.5, startAngle: slot * 2.399963229728653 },
    p =>
      p.x >= l3.map.zoneX + 1.3 &&
      w.systems.infected!.nav.clear(p.x, p.z, 0.4) &&
      w.solids.clear({ ...p, y: e.transform.y }, 0.4, e.id, false) &&
      ![...controller.retry.pullbackSlots.values()].some(other => dist(other, p) < 1.6),
  );
  if (p) {
    controller.retry.pullbackSlots.set(e.id, p);
    return p;
  }
  return e.transform;
}

export function barrier(controller: LevelThreeCollapse, closed: boolean): void {
  controller.boom ??= new ArmyCheckpointBoom(controller.world, l3.finale.barrierX);
  controller.boom.set(closed);
}

export function finale(controller: LevelThreeCollapse): void {
  const s = controller.s,
    w = controller.world,
    p = w.entities.get(1)!.transform,
    f = l3.finale;
  if (p.x < f.rescueX) return;
  s.finalePacks ??= [];
  s.finaleIds ??= [];
  s.finaleAt ??= w.tick;
  w.systems.infected!.setFarBrainCadence(1);
  const nav = w.systems.infected!.nav,
    height = (x: number, z: number) => w.systems.districts?.groundHeight(x, z) ?? 0;
  controller.rescueReachable ??= nav.reachableFrom(nav.nearestCell(f.barrierX + 2, 0));

  // Trigger on each avenue. Pursuers appear behind/alongside, leaving the army line as the escape.
  for (const [index, [x, authored]] of f.packs.entries()) {
    if (!w.systems.infected!.population.admits(1, 'reserved')) break;
    const count = Math.ceil(authored * (1 - mercyFraction(controller)));
    if (p.x < x + l3ArmyOffset || w.tick < (s.finaleNextAt ?? 0) || (s.finalePacks[index] ?? 0) >= count) continue;
    let n = 0;
    const burst = Math.min([5, 10, 15][index], count - (s.finalePacks[index] ?? 0));
    const sources = f.sources.some(([x, z]) => w.systems.infected!.director.unwatched({ x, z }, height(x, z))) ? f.sources : f.farSources;
    for (let i = 0; i < sources.length * burst && n < burst; i++) {
      const [x, z] = sources[(s.finaleIds.length + i) % sources.length],
        at = { x, z };
      const snapped = snapToClear(controller.world.systems.infected!.nav, at, 0.45),
        cell = nav.nearestCell(snapped.x, snapped.z);
      if (cell < 0 || !controller.rescueReachable[cell] || (snapped.x > 155 && height(snapped.x, snapped.z) < 3)) continue;
      const id = controller.emerge(snapped, { running: true, clearM: 12 });
      if (!id) continue;
      s.finaleIds.push(id);
      n++;
      rushPursuer(controller, id);
    }
    s.finalePacks[index] = (s.finalePacks[index] ?? 0) + n;
    if (n) {
      s.finaleNextAt = w.tick + ticks(f.streamS[index] * n);
      break;
    }
  }
  controller.boom ??= new ArmyCheckpointBoom(w, f.barrierX);
  // Close behind the entire rescued group; an outside survivor always reopens the boom.
  // The group is the squad still following the courier (a separated officer holding a street far behind is no longer waited for).
  const following = new Set(s.squad.map(m => m.id));
  const group = [
    1,
    ...s.officerIds.filter(id => {
      const e = w.entities.get(id);
      return following.has(id) && !!e?.civilian?.ally && !e.infection && e.health.current > 0;
    }),
    ...[...w.entities.iterate()].filter(e => !!e.companion).map(e => e.id),
  ];
  const inside = group.every(id => {
    const e = w.entities.get(id);
    return !e || e.health.current <= 0 || e.transform.x >= l3.map.zoneX;
  });
  // After minFightS with the group inside, the staged column holds outside reach so the line clears and the boom can close.
  if (!(inside && w.tick - s.finaleAt! >= ticks(f.minFightS))) finaleSurge(controller);
  if (s.barrierClosedAt && !inside) {
    s.barrierClosedAt = 0;
    barrier(controller, false);
    w.events.emit({ type: 'gate.changed', tick: w.tick, id: 'l3-army-boom', open: true });
  }
  // PO 10-15: acknowledge the ring and close behind the group immediately; hold the 15-second evacuation inside.
  const arrived =
    !!s.crossedAt ||
    inZone(controller, p) ||
    w.tick - s.finaleAt! >= ticks(f.minFightS) ||
    f.packs.every(([, count], i) => (s.finalePacks![i] ?? 0) >= Math.ceil(count * (1 - mercyFraction(controller))));
  if (
    !s.barrierClosedAt &&
    inside &&
    arrived &&
    (controller.boom.ready(group) || (controller.boom.clearBystanders(group), controller.boom.ready(group)))
  ) {
    s.barrierClosedAt = w.tick;
    barrier(controller, true);
    w.events.emit({ type: 'gate.changed', tick: w.tick, id: 'l3-army-boom', open: false });
  }
}

/** Release the staged finale horde once enough have gathered (or the first has waited `maxWaitS`): all run at the line. */
export function finaleSurge(controller: LevelThreeCollapse): void {
  const s = controller.s,
    w = controller.world,
    f = l3.finale.surge,
    released = (s.surgedIds ??= []);
  const need = l3PopulationCount(f.count),
    staged: number[] = [];
  for (const id of s.finaleIds ?? []) {
    const e = w.entities.get(id);
    if (e && e.health.current > 0 && !released.includes(id) && Math.abs(e.transform.x - f.stageX) < 6) staged.push(id);
  }
  if (!staged.length) {
    s.stagedAt = 0;
    return;
  }
  s.stagedAt ||= w.tick;
  if (staged.length < need && w.tick - s.stagedAt < ticks(f.maxWaitS)) return;
  s.surgeAt = w.tick;
  s.stagedAt = 0;
  released.push(...staged);
  for (const id of staged) rushPursuer(controller, id);
  w.events.emit({ type: 'l3.surge', tick: w.tick, count: staged.length });
}

export function inZone(controller: LevelThreeCollapse, p: Point): boolean {
  const ring = controller.anchor('l3-zone');
  return dist(p, ring) <= ring.radius;
}

export function zone(controller: LevelThreeCollapse, tick: number, player: EntitySnapshot): void {
  const s = controller.s;
  if (!s.crossedAt && player.health.current > 0 && inZone(controller, player.transform)) {
    s.crossedAt = tick;
    s.segmentSquad[2] ??= s.squad.length;
    controller.world.events.emit({ type: 'l3.crossed', tick });
    controller.mission.radio('L3.army');
  }
  // The countdown begins at arrival, independently of the horde and group stragglers.
  if (s.crossedAt && !s.doneAt && s.barrierClosedAt && tick - s.crossedAt >= ticks(l3.finale.evacuationS)) {
    s.doneAt = tick;
    s.phase = 'done';
    if (!controller.mission.state.states.crossed) controller.mission.setState('crossed', true);
  }
  if (s.crossedAt && !s.doneAt && s.barrierClosedAt) evacuation(controller, tick);
  // Arrival is already achieved; closing the boom must not leave a waypoint under the courier.
  if (s.crossedAt && (controller.mission.state.marker === 'l3-zone' || controller.mission.state.marker === 'l3-route'))
    controller.mission.setMarker(null);
}

/**
 * The 15 s evacuation beat (PO 11-30: "I'm staying here and waiting a few seconds and nothing happens"): the radio calls the
 * boarding, the officers and nearby civilians walk to the door of the EVAC bus and climb in one after another, and the
 * last call tells the courier she is next. Countdown and finish are unchanged.
 */
export function evacuation(controller: LevelThreeCollapse, tick: number): void {
  const s = controller.s,
    w = controller.world,
    since = (tick - s.barrierClosedAt!) / TICKS,
    // Both doors are on the left: only that of the southern bus opens to the lane between the two.
    bus = l3Dressing.filter(d => d.assetId === 'veh.evac-bus').reduce((a, b) => (a.z > b.z ? a : b)),
    pose = { x: bus.x, z: bus.z, yaw: bus.yaw ?? 0 },
    into = (from: Point) => wayInto(bus.assetId, pose, from)!,
    door = into(pose).at(-4)!,
    from = (s.evacFrom ??= {}),
    way = (s.evacWay ??= {});
  // The boom can close before she reaches the ring. Leave the arrival call its first second.
  const radioSince = Math.min(since, (tick - (s.crossedAt ?? tick)) / TICKS);
  for (const [i, at] of [1, 6, 11.5].entries())
    if (radioSince >= at && (s.evacRadio ?? 0) === i) {
      s.evacRadio = i + 1;
      controller.mission.radio(`L3.evac${i + 1}`);
    }
  if (!s.evacIds) {
    const ring = controller.anchor('l3-zone'),
      ids = new Set<number>(s.officerIds);
    for (const e of w.entities.iterate()) {
      const c = e.civilian;
      if (!c || c.ally?.role === 'soldier' || e.companion || e.survivor) continue;
      if (c.ally?.role !== 'officer' && dist(e.transform, ring) > 14) continue;
      ids.add(e.id);
    }
    s.evacIds = [...ids]
      .filter(id => {
        const e = w.entities.get(id);
        return isHealthySurvivor(e) && !!e.civilian && !e.hidden && e.transform.x > l3.map.zoneX - 2;
      })
      .sort((a, b) => a - b);
    // The sergeant sees his people off first.
    const last = s.evacIds.indexOf(s.squadIds.find(id => s.evacIds!.includes(id)) ?? 0);
    if (last >= 0) s.evacIds.push(...s.evacIds.splice(last, 1));
  }
  for (const [rank, id] of s.evacIds.entries()) {
    const e = w.entities.get(id),
      c = e?.civilian;
    if (!e || !c || e.hidden || e.health.current <= 0 || e.infection) continue;
    if (since < 1.5 + rank * Math.min(1.1, 9 / s.evacIds.length)) continue;
    const a = c.ally;
    if (from[id]) continue;
    if (dist(e.transform, door) < 2.4) {
      from[id] = { x: e.transform.x, z: e.transform.z };
      c.pauseUntil = Number.MAX_SAFE_INTEGER;
      c.goal = -1;
      c.path.length = 0;
      if (a) {
        a.run = null;
        a.hold = true;
        delete a.follow;
      }
      continue;
    }
    if (a) {
      delete a.follow;
      a.hold = false;
      a.post = null;
      a.engaged = false;
      a.runSpeed = 3.3;
      a.run = door;
    } else {
      c.schedule = [{ activity: 'walk', anchor: 'l3/evac', target: door, ticks: 1 }];
      c.scheduleStep = 0;
      c.activityUntil = 0;
      c.pauseUntil = 0;
      c.state = 'calm';
    }
  }
  const onWay = s.evacIds.flatMap(id => {
    const e = w.entities.get(id);
    return e && from[id] && !e.hidden && e.health.current > 0 && !e.infection ? [{ e, way: into(from[id]) }] : [];
  });
  // It stays open: she is the next.
  if (onWay.length) w.doors.open('l3-evac', doorPlane(bus.assetId, pose));
  // From the first step on he is the bus's: its hull and the others at the door no longer push him about.
  const coach = [...w.entities.iterate()].find(e => e.archetype === bus.assetId && dist(e.transform, pose) < 1);
  for (const { e } of onWay) e.passengerOf ??= coach?.id;
  for (const id of climbIn(w, onWay, way)) {
    const e = w.entities.get(id)!;
    e.hidden = true;
    delete e.civilian!.floorY;
    w.spatial.delete(id);
  }
}
