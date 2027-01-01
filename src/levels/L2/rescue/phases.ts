import { snapToClear } from '../../../core/findClear';
/**
 * L2 phases: the alarm, the arrival, the open doors, the release of the trapped, their trips and the glass clips,
 * cues and lines. Functions of the LevelTwoRescue controller.
 */
import { ordinalOf } from '../../../sim/world/AgentKeys';
import { l2, type GlassRole } from '../data';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { Point } from '../../../sim/npc/types';
import { ticks } from '../../../core/maths';
import { deriveStoryLock } from '../../../sim/level/worldFlags';
import { dCos, dSin, dHypot } from '../../../core/deterministicMath';
import { type LevelTwoRescue, ESCAPE_PREPARE_M, ESCAPE_PREPARE_LEAD_S, hash, DEG } from '../LevelTwoRescue';
import { parkNav } from './cast';
import { crewBoarding, carry, depart } from './ride';
import { emergeAmbush, retireDistantAmbush } from './ambush';
import { inZone } from './checkpoint';
import { sendOut, walkOutS } from '../../../sim/npc/walkOut';
import { speechBubble } from '../../../sim/missions/kit/speechBubble';

/** The alarm: boarding the truck under the sirens, the departure countdown and the carried ride start. */
export function alarmPhase(controller: LevelTwoRescue, tick: number, player: EntitySnapshot): void {
  const { world, state } = controller.mission,
    s = state.l2!;
  if (s.seated && !player.hidden) {
    const boardedAt = s.boardingAt ?? tick;
    if (tick >= boardedAt + ticks(2)) {
      player.hidden = true;
      delete player.survivor!.scriptedClip;
      player.survivor!.animation = 'idle';
      player.survivor!.animationTick = tick;
    } else {
      player.survivor!.scriptedClip = 'enter-car';
      player.survivor!.animationTick = boardedAt;
    }
  }
  crewBoarding(controller)?.advance();
  const crewIn = s.crewIds.every(id => {
    const e = world.entities.get(id);
    return !e || e.health.current <= 0 || !!e.infected || e.hidden === true;
  });
  let companionIn = true;
  for (const e of world.entities.iterate())
    if (e.companion && e.health.current > 0 && !e.infected && e.hidden !== true) {
      companionIn = false;
      break;
    }
  if (s.seated && player.hidden && crewIn && companionIn) {
    s.phase = 'ride';
    s.departAt = tick;
    parkNav(controller, false);
    depart(controller);
    world.events.emit({ type: 'l2.truckDeparted', tick });
  }
  if (s.seated && player.hidden) carry(controller, world.entities.get(s.truckId)!.transform.x, world.entities.get(s.truckId)!.transform.z);
}

/** The arrival at the market: the dismount, the cluster beats and the doors objective. */
export function arrivedPhase(controller: LevelTwoRescue, tick: number, player: EntitySnapshot): void {
  const { world, state } = controller.mission,
    s = state.l2!;
  if (tick - s.arrivedAt >= ticks(0.5) && player.survivor?.scriptedClip === 'dismount') {
    delete player.survivor.scriptedClip;
    deriveStoryLock(world);
  }
  if (
    !s.atDoorsAt &&
    tick - s.arrivedAt >= ticks(0.8) &&
    (!s.crewExitAt || s.crewIds.some(id => world.entities.get(id)?.passengerOf === s.truckId))
  )
    controller.crewExit();
  if (s.crewExitAt && !s.atDoorsAt) {
    const crew = s.crewIds
      .map(id => world.entities.get(id))
      .filter((e): e is EntitySnapshot => !!e?.civilian?.ally && e.health.current > 0 && !e.infected);
    let companionOut = true;
    for (const e of world.entities.iterate())
      if (e.companion && e.health.current > 0 && !e.infected && e.passengerOf === s.truckId) {
        companionOut = false;
        break;
      }
    if (
      (companionOut &&
        crew.every(
          e =>
            !e.hidden &&
            e.passengerOf !== s.truckId &&
            (!e.civilian!.ally!.run || dHypot(e.civilian!.ally!.run.x - e.transform.x, e.civilian!.ally!.run.z - e.transform.z) < 1.5),
        )) ||
      tick - s.crewExitAt > ticks(8)
    ) {
      s.atDoorsAt = tick;
      s.phase = 'doors';
      world.events.emit({ type: 'l2.firefightersAtDoors', tick });
      for (const e of crew) {
        const a = e.civilian!.ally!,
          role = l2.rescue.crewDoors[s.crewIds.indexOf(e.id)]?.[2];
        a.forceUntil = tick + ticks(l2.rescue.forceDoorsS);
        a.run = null;
        a.forceClip = role === 'direct' ? 'npc-stand-back' : undefined;
        e.transform.yaw = e.transform.x > -52 ? Math.PI : Math.PI / 2;
      }
    }
  }
}

/** "Chain's going! Stand clear!": whoever heaves at a door steps out of the way of its leaves before they swing open. */
export function standClear(controller: LevelTwoRescue, tick: number): void {
  const { s } = controller,
    { world } = controller.mission;
  if (tick !== s.atDoorsAt + ticks(l2.rescue.standClearS)) return;
  for (const id of s.crewIds) {
    const e = world.entities.get(id),
      a = e?.civilian?.ally;
    if (!a || e!.infected || e!.health.current <= 0) continue;
    const { x, z } = e!.transform;
    for (const door of Object.values(l2.rescue.doorways)) {
      const out = (x - door.x) * door.nx + (z - door.z) * door.nz,
        aside = (x - door.x) * door.nz + (z - door.z) * door.nx,
        to = aside < 0 ? -1.95 : 1.95,
        on = Math.max(0.6, Math.min(1.2, out));
      if (out < 0 || out > 1.8 || Math.abs(aside) > 1.85) continue;
      a.forceUntil = tick;
      a.runSpeed = l2.rescue.crewRunMs;
      a.run = snapToClear(
        world.systems.infected!.nav,
        { x: door.x + door.nx * on + door.nz * to, z: door.z + door.nz * on + door.nx * to },
        0.35,
      );
    }
  }
}

/** The doors are open: ambush emergence, the trapped people released and the escape checkpoint. */
export function doorsOpenPhase(controller: LevelTwoRescue, tick: number, player: EntitySnapshot): void {
  const { world, state } = controller.mission,
    s = state.l2!;
  emergeAmbush(controller, tick);
  release(controller, tick);
  const door = controller.anchor('l2-door-front'),
    away = dHypot(player.transform.x - door.x, player.transform.z - door.z) >= l2.rescue.radioAwayM;
  // The street population exists once the courier breaks away or the fall-back call goes out (+45 s): the outbreak is
  // already in the streets, whatever happens at the doors. Under the shared cap it waits for free slots.
  const radioDue = tick - s.doorsOpenAt >= ticks(l2.rescue.radioAfterS);
  const preparing = dHypot(player.transform.x - door.x, player.transform.z - door.z) >= ESCAPE_PREPARE_M;
  const prepareDue = tick - s.doorsOpenAt >= ticks(l2.rescue.radioAfterS - ESCAPE_PREPARE_LEAD_S);
  if (!s.escapeSpawned && (preparing || prepareDue || s.radioAt || radioDue)) controller.spawnEscape();
  if (!s.radioAt) {
    const forecourt = controller.anchor('l2-forecourt'),
      living = world.systems.infected!.active.filter(e => e.health.current > 0);
    // An early break-away must wait for actual street admissions under
    // the shared cap, rather than announce the next encounter half-filled.
    const escapeReady =
      living.filter(e => dHypot(e.transform.x - forecourt.x, e.transform.z - forecourt.z) >= 40).length >= 25 &&
      living.filter(e => e.infected?.human?.mode === 'chase' && e.infected.human.targetId === 1).length <= living.length * 0.2;
    // The bridge census reads the street population at this call. The doors
    // fight holds the shared living cap, so the street formations admit one
    // member per recycled slot and the call waits for that authored admission
    // to finish — groups first, then the walk's singles at their corners —
    // rather than read the streets half-formed (the L2-11 low-tier street
    // admission window; no count, cap or formation changes). A stalled doors
    // clear-down cannot stall the story: past the backstop the call goes out
    // with whatever stands.
    const streetPending = s.pending.some(q => q.id === 0 && (q.door.startsWith('l2-street-edge-') || q.door.startsWith('l2-route-edge-')));
    const backstop = tick - s.doorsOpenAt >= ticks(l2.rescue.radioAfterS + 45);
    // The courier standing at the marked checkpoint spot never waits for the street census: the call goes out at once.
    const atCheckpoint = inZone(player.transform);
    if (atCheckpoint || ((radioDue || (away && escapeReady)) && (!streetPending || backstop))) {
      s.radioAt = tick;
      s.phase = 'escape';
      // The collapse window has ended. Free only safely distant actors so
      // prepared street groups can complete the bridge census at radio.
      retireDistantAmbush(controller, true);
      controller.emergePending(true);
      world.events.emit({ type: 'l2.radio', tick });
      controller.mission.radio('L2.radio');
      controller.mission.setState('radio', true);
      (s.cpWait ??= []).push('escape');
    }
  }
}

/** Who leaves when and by which door: the nearer one, the first in front of it first, the two doors in turn while both have people. */
function exits(total: number): [index: number, front: boolean][] {
  const { front, loading } = l2.rescue.doorways,
    queues: [number, number][][] = [[], []];
  for (let i = 0; i < total; i++) {
    const [x, z] = l2.rescue.atGlass[i % l2.rescue.atGlass.length],
      far = [front, loading].map(d => dHypot(d.x - x, d.z - z)),
      door = far[0] <= far[1] ? 0 : 1;
    queues[door].push([i, far[door]]);
  }
  for (const q of queues) q.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const order: [number, boolean][] = [];
  for (let n = 0; order.length < total; n++) {
    const door = queues[n % 2].length ? n % 2 : 1 - (n % 2);
    order.push([queues[door].shift()![0], door === 0]);
  }
  return order;
}

/**
 * Trapped civilians burst out through both doors over ~11 s, starting the tick the doors open, whoever stands nearest first:
 * from their place behind the glass through the opening (sim/npc/walkOut.ts); then they run (their own flee
 * speed) in a fan away from their door, on to a farther point, then turn and look back at the shop until something
 * frightens them. Every `tripEvery`-th one trips after a few metres; the next person out of that door stops to help.
 */
export function release(controller: LevelTwoRescue, tick: number): void {
  const s = controller.s,
    total = s.trappedIds.length,
    r = l2.rescue;
  if (s.released >= total) return;
  // `released` counts people through the doors; those at the glass were already visible.
  const due = Math.min(total, 1 + Math.floor((tick - s.doorsOpenAt) / (ticks(r.releaseOverS) / total)));
  const order = exits(total);
  for (; s.released < due; s.released++) {
    const [i, front] = order[s.released],
      id = s.trappedIds[i],
      e = controller.world.entities.get(id);
    if (!e?.civilian) continue;
    const k = Math.floor(s.released / 2) % 3,
      n = ordinalOf(e),
      door = r.doorways[front ? 'front' : 'loading'],
      lane = (k - 1) * 0.65;
    // Out past the leaves, abreast in the opening.
    const at = { x: door.x + door.nx * 1.65 + door.nz * lane, z: door.z + door.nz * 1.65 + door.nx * lane };
    // Search outwards from this door. An unconstrained nearest-point search
    // may choose the market interior when the doorstep is crowded.
    for (let d = 0; d <= 4; d += 0.25) {
      const x = at.x + (front ? d : 0),
        z = at.z + (front ? 0 : d);
      const y = 0.7 + (controller.world.systems.districts?.groundHeight(x, z) ?? 0);
      if (controller.world.solids.clear({ x, y, z }, 0.35, id)) {
        at.x = x;
        at.z = z;
        break;
      }
    }
    const c = e.civilian;
    c.pauseUntil = tick;
    c.scheduleStep = 0;
    c.activityUntil = 0;
    c.story = null;
    if (c.panic) c.panic.walkSpeed = c.panic.fleeSpeed * (0.85 + hash(n * 3 + controller.world.seed) * 0.15);
    const way = {
      at: tick,
      path: [{ x: door.x - door.nx * 0.85 + door.nz * lane, z: door.z - door.nz * 0.85 + door.nx * lane }, at],
      speed: c.panic?.walkSpeed ?? 3,
    };
    sendOut(controller.world, e, door, way);
    const out = tick + ticks(walkOutS(e.transform, way));
    // A fan away from the door (front: east, loading: south), each person its own heading and distance.
    const heading = (front ? 0 : Math.PI / 2) + (((i * 0.618 + hash(n + controller.world.seed * 31)) % 1) * 2 - 1) * r.burstSpreadDeg * DEG;
    const d1 = r.burstM[0] + hash(n * 5) * (r.burstM[1] - r.burstM[0]),
      burst = snapToClear(controller.world.systems.infected!.nav, { x: at.x + dCos(heading) * d1, z: at.z + dSin(heading) * d1 }, 0.35);
    const look = r.lookBackS[0] + hash(n * 7) * (r.lookBackS[1] - r.lookBackS[0]);
    c.schedule = [
      { activity: 'walk', anchor: 'l2/out', target: burst, ticks: 1 },
      { activity: 'look', anchor: 'l2/out', target: burst, facing: controller.anchor('l2-door-front'), ticks: ticks(look + 30) },
    ];
    // Then the checkpoint, along one of three streets (by street logic, not by knowing where the infected are).
    const route = r.fleeRoutes[(i + Math.floor(hash(n * 13 + controller.world.seed) * 3)) % r.fleeRoutes.length].map(([x, z]) => ({
      x,
      z,
    }));
    const hb = r.havenBehind,
      haven = snapToClear(controller.world.systems.infected!.nav, { x: hb.x[0] + hash(n * 17) * (hb.x[1] - hb.x[0]), z: hb.z[0] + hash(n * 19) * (hb.z[1] - hb.z[0]) }, 0.35);
    if (c.panic) c.panic.haven = { route, leg: 0, ...haven };
    (s.flee ??= []).push({
      id,
      at: out + ticks(d1 / Math.max(1, c.panic?.walkSpeed ?? 3) + 0.4 + look) + (i % r.tripEvery === 3 ? ticks(1.5) : 0),
    });
    if (i % r.tripEvery === 3)
      (s.trips ??= []).push({ id, at: out + ticks(0.55 + hash(n * 11) * 0.35), helper: s.trappedIds[i + 2] ?? 0 });
  }
}

/** Tripped: down (knockdown) for half a second, back up, running on; the helper runs over and waves them up. */
export function tripsUpdate(controller: LevelTwoRescue, tick: number): void {
  const s = controller.s,
    trips = s.trips!;
  for (const t of trips) {
    const e = controller.world.entities.get(t.id),
      c = e?.civilian;
    if (!c || c.state !== 'calm') continue;
    if (c.walkOut) {
      if (tick === t.at) t.at += 10;
      continue;
    }
    const helper = controller.world.entities.get(t.helper)?.civilian;
    if (tick === t.at) {
      c.pauseUntil = tick + ticks(1.5);
      c.story = { clip: 'knockdown', start: tick };
      playCue(controller, 'street.panic.fall', e!.transform, 0.8);
      const h = controller.world.entities.get(t.helper);
      if (h && helper?.state === 'calm' && !h.hidden && dHypot(h.transform.x - e!.transform.x, h.transform.z - e!.transform.z) < 9) {
        const side = snapToClear(controller.world.systems.infected!.nav, { x: e!.transform.x + 0.8, z: e!.transform.z + 0.5 }, 0.35);
        helper.schedule = [
          { activity: 'look', anchor: 'l2/help', target: side, facing: { x: e!.transform.x, z: e!.transform.z }, ticks: ticks(1) },
          ...(helper.schedule ?? []).slice(-2),
        ];
        helper.scheduleStep = 0;
        helper.activityUntil = 0;
        helper.pauseUntil = tick;
        helper.story = { clip: 'npc-wave-in', start: tick };
      }
    }
    if (tick === t.at + ticks(0.5)) c.story = { clip: 'get-up', start: tick };
    if (tick === t.at + ticks(1.5)) {
      c.story = null;
      if (helper?.story?.clip === 'npc-wave-in') helper.story = null;
    }
  }
}

// ------------------------------------------------------------------------------------------------- rescue presentation
/** Behaviour of a trapped person at the glass this tick: a seeded loop per person, more frantic once the truck is there. */
export function glassClip(controller: LevelTwoRescue, role: GlassRole, i: number, tick: number): string {
  const h = hash(i * 7 + 1 + controller.world.seed * 131),
    period = ticks(3.2 + h * 2.6),
    t = (tick + Math.floor(h * period)) % period;
  const urgent = !!controller.mission.state.l2?.arrivedAt,
    glance = t > period - ticks(1.25);
  switch (role) {
    case 'bang':
      return glance ? 'npc-glance' : urgent || t < period / 2 ? 'npc-bang' : 'npc-press';
    case 'press':
      return glance ? 'npc-glance' : urgent && t < period * 0.4 ? 'npc-bang' : 'npc-press';
    case 'plead':
      // Once help is outside they wave it over: a good part of them, never all at once.
      return glance ? 'npc-glance' : urgent && t < period * 0.6 ? 'npc-wave' : 'npc-plead';
    case 'look':
      return urgent && t < period * 0.45 ? 'npc-wave' : 'npc-glance';
    case 'hug':
      return 'npc-hug';
    default:
      return 'npc-cower';
  }
}

/** Audio-only set-piece sound at a world point (existing licensed banks; `lowpass` muffles it behind the glass). */
export function playCue(controller: LevelTwoRescue, cue: string, at: Point, gain?: number, lowpass?: number): void {
  controller.world.events.emit({
    type: 'l2.cue',
    tick: controller.world.tick,
    cue,
    position: { x: at.x, z: at.z },
    ...(gain === undefined ? {} : { gain }),
    ...(lowpass === undefined ? {} : { lowpass }),
  });
}

export function say(controller: LevelTwoRescue, id: number, text: string, seconds = 1.9): void {
  const e = controller.world.entities.get(id),
    tick = controller.world.tick;
  if (!e || e.hidden) return;
  const speech = speechBubble(controller.world, id, text, tick, tick + ticks(seconds))!;
  controller.s.say = speech.bubble;
  controller.world.events.emit(speech.event);
}
