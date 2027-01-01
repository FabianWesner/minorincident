import { snapToClear } from '../../../core/findClear';
/**
 * L2 ambush: the route spawns, the ambush emergence at the market doors and retiring distant ambushers. Functions
 * of the LevelTwoRescue controller.
 */
import { ordinalOf } from '../../../sim/world/AgentKeys';
import { l2 } from '../data';
import type { Point } from '../../../sim/npc/types';
import { beyondPicture } from '../../../sim/missions/kit/emergence';
import { ticks } from '../../../core/maths';
import { dHypot } from '../../../core/deterministicMath';
import { type LevelTwoRescue, hash } from '../LevelTwoRescue';
import { relief } from './checkpoint';

export function spawnRoute(controller: LevelTwoRescue): void {
  const s = controller.s,
    scale = 1 - relief(controller);
  // These corners must be populated before the walk: waiting for the radio can put the first one in view.
  for (const [i, [x, z, size]] of l2.escape.scattered.entries()) {
    for (let n = 0; n < Math.ceil(size * scale); n++) s.pending.push({ id: 0, door: `l2-route-edge-${i + 1}`, at: 0, home: { x, z } });
  }
  controller.reserveArrivals();
  controller.emergePending(true);
}

/**
 * Where the next one of a street comes from: its own corner while the picture does not reach there, else further back up that
 * street, else another street of the ambush. Undefined: everything lies in the picture, so he waits. `shut`: the ways that
 * had no place for anybody before him in this tick (the search goes over the whole map).
 */
function unseen(controller: LevelTwoRescue, door: string, goal: Point, shut: Set<string>): Point | undefined {
  const { world } = controller.mission,
    { nav, director } = world.systems.infected!;
  if (world.tick % 6) return;
  // Where somebody stands already the two would push each other apart, into the picture.
  const hidden = ({ x, z }: Point) =>
    director.offscreen({ x, z }) && world.solids.clear({ x, y: 0.7 + (world.systems.districts?.groundHeight(x, z) ?? 0), z }, 0.4, 0);
  for (const name of new Set([door, ...l2.rescue.ambushDoors.map(([name]) => name)])) {
    const way = `${name} ${goal.x} ${goal.z}`;
    if (shut.has(way)) continue;
    const corner = snapToClear(nav, controller.anchor(name), 0.45);
    if (hidden(corner)) return corner;
    const [back] = beyondPicture(world, [corner], goal, 0.45);
    if (hidden(back)) return back;
    shut.add(way);
  }
}

export function emergeAmbush(controller: LevelTwoRescue, tick: number): void {
  const s = controller.s,
    shut = new Set<string>();
  for (const a of s.ambush)
    if (!a.id && tick >= a.at) {
      // Future arrivals wait behind two real conversion slots. Once firefighters
      // turn, their freed reservation admits the deferred members of this same wave.
      const population = controller.world.systems.infected!.population;
      if (!population.admits(1, 'reserved', { cap: population.cap - controller.firefighterTurnReserve() })) continue;
      // Each street runs at the exit nearest to it (the crowd streaming out), not at the courier.
      const [x, z] = l2.rescue.ambushRush[a.door] ?? [-46.5, -38],
        from = unseen(controller, a.door, { x, z }, shut),
        id = from && emerge(controller, a.door, { x, z }, undefined, from);
      // Cap/admission pressure defers this identity; it must not cancel an authored arrival.
      if (id) {
        a.id = id;
        s.ambushIds.push(id);
        controller.reserveArrivals();
      }
    }
}

/**
 * An infected comes out of a building door: a pedestrian turned in place (same pipeline as L1), stumbling out two metres
 * and joining the ordinary AI toward `toward` (an event position, never a tracked target). `from`: not at the door but there.
 * Returns the id or 0 at the cap.
 */
export function emerge(controller: LevelTwoRescue, door: string, toward: Point, home?: Point, from?: Point): number {
  const { world } = controller.mission,
    ai = world.systems.infected!,
    o = controller.outbreak(),
    a = controller.anchor(door);
  // Later street batches share the cap, but cannot consume the still-staggered market alarm's quota.
  const alarmSlots = home && !controller.s.radioAt ? controller.s.ambush.filter(a => !a.id).length : 0;
  if (!a || !ai.population.admits(1, 'reserved', { cap: ai.population.cap - alarmSlots })) return 0;
  const out = from ?? snapToClear(controller.world.systems.infected!.nav, { x: a.x, z: a.z }, 0.45);
  const id = o.spawnPedestrian(out),
    e = world.entities.get(id)!;
  o.turnNow(e);
  if (!e.infected) return 0;
  if (e.combat) e.combat.staggerUntil = world.tick + 30;
  if (door.startsWith('refuge-door-'))
    world.events.emit({ type: 'gate.changed', tick: world.tick, id: door.replace('refuge-door-', 'door-'), open: true });
  const brain = e.infected.human;
  // Street population: home + leash only (no rush, which would start the panic flow). The ambush runs at the forecourt.
  if (brain && home) {
    brain.homeX = home.x;
    brain.homeZ = home.z;
    brain.leashM = l2.escape.leashM;
    if (door.startsWith('l2-street-edge-') || door.startsWith('l2-route-edge-')) {
      if (door.startsWith('l2-route-edge-')) brain.leashM = 1.5;
      // Singles watch their approach. A street group looks in different
      // directions instead of all four immediately facing the same courier.
      const yaw = door.startsWith('l2-street-edge-')
        ? hash(ordinalOf(e) * 17 + world.seed) * Math.PI * 2
        : Math.abs(home.x + 30) <= 5 || home.x === -64
          ? Math.PI / 2
          : Math.PI;
      e.transform.yaw = brain.lookYaw = yaw;
      brain.looking = true;
      brain.pauseUntil = world.tick + ticks(l2.escape.streetLookS);
    } else {
      // Door exits walk onto their street instead of drifting behind the buildings.
      ai.rush(id, home, world.tick + ticks(18));
    }
  }
  // The northern door needs a long route around its block, not a 30 m straight line.
  else ai.rush(id, toward, world.tick + ticks(30), true);
  return id;
}

/** Like L3's street retirement, offscreen actors free slots for the next
 * encounter. Preserve visible actors, bodies, biters and courier pursuers. */
export function retireDistantAmbush(controller: LevelTwoRescue, starting = false): void {
  const { world } = controller.mission,
    ai = world.systems.infected!,
    p = world.entities.get(1)!.transform;
  if (!starting && (!controller.s.escapeSpawned || world.tick % 10 !== 0 || !controller.s.pending.some(q => q.id === -2 || q.id === 0)))
    return;
  // Preserve the first staggered arrivals while they reach the rescue fight.
  // Once that opening has played, ordinary offscreen retirement can yield
  // their surplus slots to the prepared streets before the radio call.
  const collapseAttackers = new Set(controller.s.ambushIds.slice(0, 10));
  const marketAmbushers = new Set(controller.s.ambushIds);
  const rescue = new Set([...controller.s.ambushIds, ...controller.s.trappedIds, ...controller.s.crewIds]);
  for (const id of [...rescue, ...controller.s.escapeIds]) {
    const e = world.entities.get(id),
      b = e?.infected,
      brain = b?.human;
    if (!e || !b || e.health.current <= 0 || b.recoverAt >= 0 || brain?.mode === 'bite' || brain?.targetId === 1) continue;
    // Every authored market ambusher must finish its approach and remain
    // available through the rescue fight before it can be recycled for
    // later street capacity. The first-ten opening grace below is not
    // sufficient: later staggered arrivals can still be offscreen after
    // that grace expires. The fight's own streets box preserves them
    // through the doors window; once that window has played out, only the
    // 60 m rule does. Past it (the courier has broken away; the fight is
    // offscreen behind her — the same offscreen contract as the street
    // retirement below), the unengaged leftovers would mill behind an
    // abandoned fight holding their slots through the whole escape; they
    // free them for the prepared street formations instead (L2-11's slot
    // recycling lever). While the courier stands at the doors the 60 m
    // rule still preserves the whole fight.
    const doorsWindowDone = world.tick - controller.s.doorsOpenAt >= ticks(l2.rescue.radioAfterS);
    if (
      marketAmbushers.has(id) &&
      (dHypot(p.x - e.transform.x, p.z - e.transform.z) <= 60 ||
        (!doorsWindowDone && (e.transform.x < -64 || e.transform.x > -36 || e.transform.z < -52 || e.transform.z > -24)))
    )
      continue;
    // Street preparation may begin during the collapse, but its quota must
    // not retire its opening attackers before their first approach completes.
    if (!controller.s.radioAt && world.tick - controller.s.doorsOpenAt < ticks(4) && collapseAttackers.has(id)) continue;
    if (!rescue.has(id)) {
      // Prepared street formations belong to the next encounter. Preserve
      // them through its opening census before recycling distant members.
      if (starting || !controller.s.radioAt) continue;
      const origin = controller.anchor('l2-forecourt');
      // A distant group ahead still belongs to the walk. Only retire street
      // groups after the courier has advanced beyond their rescue distance.
      if (
        dHypot(p.x - origin.x, p.z - origin.z) <= dHypot(e.transform.x - origin.x, e.transform.z - origin.z) ||
        dHypot(e.transform.x - p.x, e.transform.z - p.z) <= 60
      )
        continue;
    }
    if (ai.director.offscreen(e.transform, e.transform.y - 0.7)) ai.release(e);
  }
}
