/**
 * L2 checkpoint: the far figures, the trapped panic, the checkpoint zone and gate, relief and mercy. Functions of
 * the LevelTwoRescue controller.
 */
import { l2 } from '../data';
import { snapToClear } from '../../../core/findClear';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { Point } from '../../../sim/npc/types';
import { FIXED_DT } from '../../../core/Clock';
import { ticks } from '../../../core/maths';
import { thinEvenly } from '../../../sim/missions/kit/relief';
import { dHypot, dAtan2 } from '../../../core/deterministicMath';
import { type LevelTwoRescue, RING, WALLS, hash, SHOUTS } from '../LevelTwoRescue';
import { actorRadius } from '../../../sim/world/SolidRegistry';
import { glassClip, playCue, say } from './phases';

/**
 * The doors open: the far figures she has been looking at are the first of the ambush (they count as members of its first street),
 * and whoever is out of her sight is gone.
 */
export function lurkersAttack(controller: LevelTwoRescue): void {
  const { s, world } = controller,
    ai = world.systems.infected!,
    [street] = l2.rescue.ambushDoors[0],
    [x, z] = l2.rescue.ambushRush[street];
  for (const id of s.lurkers ?? []) {
    const e = world.entities.get(id),
      member = s.ambush.find(a => !a.id && a.door === street);
    if (!e) continue;
    if (!member || ai.director.unwatched(e.transform) || !ai.population.admits(1, 'reserved')) {
      world.spatial.delete(id);
      world.entities.delete(id);
      continue;
    }
    e.civilian!.story = null;
    controller.outbreak().turnNow(e);
    member.id = id;
    s.ambushIds.push(id);
    ai.rush(id, { x, z }, world.tick + ticks(30), true);
  }
  s.lurkers = [];
}

/**
 * Until the doors open (PO 10-08 "there is no emergency"): the people behind the glass panic on desynced loops, muffled
 * banging and screams come through the glass, the crew shouts and heaves on the chains, the radio crackles, and the town
 * gets louder around the forecourt: distant screams, a car alarm, a snarl, figures coming round the corner of a far street end.
 */
export function trappedPanic(controller: LevelTwoRescue, tick: number): void {
  const s = controller.s,
    r = l2.rescue,
    glassN = Math.min(r.atGlass.length, s.trappedIds.length);
  if (tick % 6 === 0)
    for (let i = 0; i < glassN; i++) {
      const c = controller.world.entities.get(s.trappedIds[i])?.civilian;
      if (!c) continue;
      const clip = glassClip(controller, r.atGlass[i][3], i, tick);
      if (c.story?.clip !== clip) c.story = { clip, start: tick - ((i * 23) % 50) };
    }
  if (!s.arrivedAt) return;
  const market = controller.anchor('l2-market'),
    since = (at: number, sec: number) => at > 0 && tick === at + ticks(sec);
  // Behind the glass: fists on the panes, screams and a crowd in panic, muffled.
  const bangers = r.atGlass.slice(0, glassN).flatMap(([x, z, , role]) => (role === 'bang' || role === 'press' ? [{ x, z }] : []));
  if (bangers.length && hash(tick * 3 + 1) < 0.055)
    playCue(controller, 'street.panic.glass', bangers[Math.floor(hash(tick) * bangers.length)], 0.55, 2400);
  if (hash(tick * 5 + 2) < 0.009) playCue(controller, 'street.panic.scream', market, 0.4, 1300);
  if ((tick - s.arrivedAt) % ticks(1.6) === 0) playCue(controller, 'street.panic.distant', market, 0.55, 900);
  if (since(s.arrivedAt, 1.4)) controller.mission.radio('L2.dispatch');
  for (const [anchor, sec, who, index, text] of SHOUTS) {
    const at = anchor === 'arrived' ? s.arrivedAt : anchor === 'exit' ? s.crewExitAt : s.atDoorsAt;
    if (since(at, sec)) say(controller, who === 'crew' ? s.crewIds[index] : s.trappedIds[index], text);
  }
  if (s.phase !== 'doors') return;
  // The forcing: metal on metal and the chain creaking at both doors, the crew grunting on each heave.
  const pryers = s.crewIds
    .map(id => controller.world.entities.get(id))
    .filter((e): e is EntitySnapshot => e?.civilian?.story?.clip === 'ff-pry');
  for (const [k, e] of pryers.entries()) {
    const beat = (tick - s.atDoorsAt + k * 13) % ticks(0.9);
    if (beat === 0) playCue(controller, k % 2 ? 'prop.creak' : 'impact.body.metal', e.transform, 0.6);
    if (beat === 20 && k % 2 === 0) playCue(controller, 'bark.male.effort', e.transform, 0.45);
  }
  // Danger rising during the 4 s: only sounds and far figures (nothing hunts the courier before the doors open).
  const d = r.danger;
  for (const [sec, x, z] of d.screams) if (since(s.atDoorsAt, sec)) playCue(controller, 'ambient.scream', { x, z }, 1);
  for (let b = 0; b < d.carAlarm.beeps; b++)
    if (since(s.atDoorsAt, d.carAlarm.atS + b * d.carAlarm.everyS)) playCue(controller, 'street.panic.car-alarm', d.carAlarm, 0.9);
  if (since(s.atDoorsAt, d.snarl.atS)) playCue(controller, 'street.panic.infected', d.snarl, 0.7);
  for (const [sec, x0, z0, x1, z1] of d.lurkers)
    if (since(s.atDoorsAt, sec)) {
      const from = snapToClear(controller.world.systems.infected!.nav, { x: x0, z: z0 }, 0.4),
        to = snapToClear(controller.world.systems.infected!.nav, { x: x1, z: z1 }, 0.4);
      const id = controller.outbreak().spawnPedestrian(from, {
        walkSpeed: 1.6,
        yaw: -dAtan2(to.z - from.z, to.x - from.x),
        schedule: [
          { activity: 'walk', anchor: 'l2/lurk', target: to, ticks: 1 },
          { activity: 'inside', anchor: 'l2/lurk', target: to, ticks: ticks(60) },
        ],
      });
      const e = controller.world.entities.get(id)!,
        c = e.civilian!;
      c.pauseUntil = tick;
      c.veins = 0.9;
      c.eyesGlow = true;
      c.story = { clip: 'shamble', start: tick };
      e.appearance!.handProp = null;
      (s.lurkers ??= []).push(id);
    }
}

/** The crossing registers anywhere on the marked ring (l2-gate-inside) or in the gate opening beyond the line: no narrower hidden trigger. */
export function inZone(p: Point): boolean {
  const [z0, z1] = l2.checkpoint.gateZ,
    [rx, rz] = RING;
  const ring = dHypot(p.x - rx, p.z - rz) <= 3 && p.x >= l2.checkpoint.gateX + 0.5;
  return ring || (p.x >= l2.checkpoint.gateX + 0.6 && p.z >= z0 + 0.3 && p.z <= z1 - 0.3);
}

/** Whoever still stands in the gateway steps off the line, to the side he is on, before the gate comes down there. */
function clearGateway({ world }: LevelTwoRescue): void {
  const { gateX, gateZ } = l2.checkpoint,
    nav = world.systems.infected!.nav;
  for (const e of world.entities.iterate()) {
    const p = e.transform;
    if (!e.civilian || e.hidden || e.infected || e.health.current <= 0 || p.z < gateZ[0] || p.z > gateZ[1]) continue;
    const radius = actorRadius(e),
      left = WALLS['gate-main'].halfX + radius + 0.05 - Math.abs(p.x - gateX);
    if (left <= 0) continue;
    nav.move(p, (p.x < gateX ? -1 : 1) * Math.min(left, 1.6 * FIXED_DT), 0, radius, true);
    world.solids.wrote(e, 'l2.gateway');
    world.spatial.set(e.id, p.x, p.z);
  }
}

/** She is through: whoever got in behind her, by the gate or the side way, falls to the officers' shots, the nearest to her first. The
 * line holds before the film turns to her face. */
function holdTheLine({ world, s }: LevelTwoRescue, tick: number, her: Point): void {
  if (tick === s.crossedAt || (tick - s.crossedAt) % ticks(INSIDE_SHOT_S)) return;
  const near = (from: Point) => (a: EntitySnapshot, b: EntitySnapshot) =>
      dHypot(a.transform.x - from.x, a.transform.z - from.z) - dHypot(b.transform.x - from.x, b.transform.z - from.z) || a.id - b.id,
    [victim] = world.systems.infected!.active
      .filter(e => e.health.current > 0 && !e.corpse && !e.hidden && e.transform.x > l2.checkpoint.gateX)
      .sort(near(her));
  if (!victim) return;
  const to = { x: victim.transform.x, z: victim.transform.z },
    [officer] = s.officerIds
      .flatMap(id => world.entities.get(id) ?? [])
      .filter(e => e.civilian && !e.infected && e.health.current > 0)
      .sort(near(to));
  if (!officer) return;
  const from = { x: officer.transform.x, z: officer.transform.z },
    d = dHypot(to.x - from.x, to.z - from.z) || 1;
  officer.transform.yaw = -dAtan2(to.z - from.z, to.x - from.x);
  world.events.emit({ type: 'ally.attack', tick, sourceId: officer.id, targetId: victim.id, role: 'officer', weapon: 'pistol', hit: true, from, to });
  world.systems.combat!.damage.apply({
    attackId: 0,
    actionId: 'weapon.pistol',
    sourceId: officer.id,
    targetId: victim.id,
    origin: from,
    direction: { x: (to.x - from.x) / d, z: (to.z - from.z) / d },
    base: victim.health.max * 4,
    multiplier: 1,
    type: 'bullet',
    permanent: true,
    knockback: 0,
    stagger: 0.25,
  });
}
/** Seconds between two of these shots. */
const INSIDE_SHOT_S = 0.2;

export function checkpointGate(controller: LevelTwoRescue, tick: number, player: EntitySnapshot): void {
  const s = controller.s;
  if (!s.radioAt || s.phase === 'done') return;
  if (!s.crossedAt && player.health.current > 0 && inZone(player.transform)) {
    s.crossedAt = tick;
    s.phase = 'checkpoint';
    controller.mission.radio('L2.checkpoint');
  }
  if (s.crossedAt && !s.gateClosedAt) clearGateway(controller);
  if (s.crossedAt) holdTheLine(controller, tick, player.transform);
  if (
    s.crossedAt &&
    !s.gateClosedAt &&
    tick - s.crossedAt >= ticks(0.6) &&
    controller.world.systems.npcs!.companion.insideBeforeClosing(
      { x: l2.checkpoint.gateX, z: player.transform.z },
      { x: l2.checkpoint.gateX + 1, z: player.transform.z },
    )
  ) {
    // The slam must not depenetrate a pursuer pressed against the gate
    // through the new collider to the protected side (one infected crossed
    // inside in the closure tick). Clear living bodies out of the gate strip
    // before the colliders exist, on the same relocation contract as the
    // respawn threat clear.
    const [z0, z1] = l2.checkpoint.gateZ;
    for (const e of controller.world.systems.infected!.active) {
      if (e.health.current <= 0 || e.corpse) continue;
      if (
        e.transform.x < l2.checkpoint.gateX - 1.6 ||
        e.transform.x > l2.checkpoint.gateX + 1.6 ||
        e.transform.z < z0 - 1.2 ||
        e.transform.z > z1 + 1.2
      )
        continue;
      const to = snapToClear(
        controller.world.systems.infected!.nav,
        { x: l2.checkpoint.gateX - 2.4, z: Math.min(z1 - 0.6, Math.max(z0 + 0.6, e.transform.z)) },
        e.combat?.radius ?? 0.45,
      );
      if (controller.world.solids.relocate(e, { x: to.x, z: to.z, y: e.transform.y }, 'l2.gate-close-clear', 1.5)) {
        controller.world.spatial.set(e.id, e.transform.x, e.transform.z);
        if (e.locomotion) {
          e.locomotion.vx = e.locomotion.vz = 0;
        }
        if (e.infected) {
          e.infected.path.length = 0;
          e.infected.goal = -1;
        }
      }
    }
    s.gateClosedAt = tick;
    for (const id of ['gate-main', 'gate-north', 'gate-south']) controller.wall(id, true);
    // People still on their way can no longer get in: they make for the front of the closed gate instead.
    const g = l2.rescue.havenGate;
    for (const [k, id] of s.trappedIds.entries()) {
      const e = controller.world.entities.get(id),
        h = e?.civilian?.panic?.haven;
      if (!e || !h || inZone(e.transform)) continue;
      Object.assign(
        h,
        snapToClear(controller.world.systems.infected!.nav, { x: g.x, z: g.z[0] + ((k % 9) / 8) * (g.z[1] - g.z[0]) }, 0.35),
        {
          leg: Math.min(h.leg, h.route.length),
        },
      );
      if (e.civilian!.state === 'calm' && dHypot(e.transform.x - h.x, e.transform.z - h.z) > 1.5 && h.leg > 0)
        controller.outbreak().panic(e, { x: e.transform.x - 5, z: e.transform.z });
    }
    for (const id of ['l2-gate-main', 'l2-gate-north', 'l2-gate-south'])
      controller.world.events.emit({ type: 'gate.changed', tick, id, open: false });
    controller.world.events.emit({ type: 'l2.gateClosed', tick });
  }
  if (s.gateClosedAt && tick - s.gateClosedAt >= ticks(l2.checkpoint.holdS) && !controller.mission.state.states.crossed) {
    s.phase = 'done';
    controller.mission.setState('crossed', true);
  }
}

/** Share of the infected spared at this respawn (`l2.mercy`). */
export function relief(controller: LevelTwoRescue): number {
  return controller.respawnRelief.fraction(controller.mission.state.checkpoint ?? 'start');
}

export function mercy(controller: LevelTwoRescue): void {
  controller.mercyDue = false;
  const { world } = controller.mission,
    s = controller.s,
    ai = world.systems.infected,
    frac = relief(controller);
  if (frac <= 0 || !ai) return;
  const p = world.entities.get(1)!.transform;
  const distance = (e: EntitySnapshot) => dHypot(e.transform.x - p.x, e.transform.z - p.z);
  // Recovering bodies keep cap slots too. Remove the closest share so repeated
  // retries open breathing room instead of leaving a dense inner ring by ID order.
  const nearby = [...ai.active].filter(
    e => (e.health.current > 0 || (s.escapeSpawned && (e.infected?.recoverAt ?? -1) >= 0)) && distance(e) < l2.mercy.nearM,
  );
  if (s.escapeSpawned) {
    nearby.sort((a, b) => distance(a) - distance(b) || a.id - b.id);
    for (const e of nearby.slice(0, Math.floor(nearby.length * frac))) ai.release(e);
  } else
    thinEvenly(
      frac,
      nearby.sort((a, b) => a.id - b.id),
      e => ai.release(e),
    );
  // The doors ambush still waiting behind its doors thins too.
  thinEvenly(
    frac,
    s.ambush.filter(a => !a.id),
    a => {
      a.id = -1;
    },
  );
}
