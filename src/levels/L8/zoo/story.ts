import { setCarrierTarget } from '../actorState';
/**
 * L8 zoo story: the guide and the story beats of the tour, the animals and the ending. Functions of the LevelEightZoo
 * controller.
 */
import { dAtan2, dCos, dSin, dHypot } from '../../../core/deterministicMath';
import { l8Route, inRect } from '../data/bosses';
import { deriveStoryLock } from '../../../sim/level/worldFlags';
import { emitEngine } from '../../../sim/vehicles/EngineSound';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { Point } from '../../../sim/npc/types';
import { dist as distance } from '../../../core/maths';
import type { LevelEightZoo } from '../LevelEightZoo';
import { guideRoute, guideIntroTicks, arrivalCalmTicks, guideRemarks } from '../data/guide';
import { moveAnchor } from './gates';

/** Nadia waits near the courier, speaks, then leads at a walking pace 6-10 m ahead; she stops and turns back when the courier falls behind. */
export function guide(controller: LevelEightZoo): void {
  const s = controller.state,
    w = controller.w,
    t = w.tick,
    keeper = w.entities.get(s.keeperId),
    c = keeper?.civilian,
    player = w.entities.get(1)!;
  // She waits with the others for what the Major says.
  if (c) c.pauseUntil = t + 2;
  if (s.guideDone) return;
  if (arrivalCalmTicks || !keeper || !c || keeper.infection || keeper.health.current <= 0 || c.state !== 'calm') {
    s.guideDone = 1;
    const gate = guideRoute.at(-1)!;
    moveAnchor(controller, 'l8-route', { x: gate.x, z: gate.z });
    return;
  }
  c.pauseUntil = t + 2; // the shared tour schedule stays suspended while she leads
  const stand = (look: Point) => {
    keeper.transform.yaw = dAtan2(look.x - keeper.transform.x, look.z - keeper.transform.z);
    keeper.motion = { velocity: { x: 0, z: 0 }, speed: 0, moving: false, distance: keeper.motion?.distance ?? 0 };
  };
  if (t < s.startedAt + guideIntroTicks) {
    stand(player.transform);
    return;
  }
  const gap = distance(keeper.transform, player.transform);
  if (gap > 10) s.guideWaiting = true;
  else if (gap < 7) s.guideWaiting = false;
  if (s.guideWaiting) {
    stand(player.transform);
    return;
  }
  const target = guideRoute[s.guideLeg];
  w.followers.move(keeper, target, gap < 6 ? 5.2 : 5, c, 0.3, 16000);
  for (const remark of guideRemarks) {
    if ((s.guideAnimalLines ?? 0) & remark.bit || distance(player.transform, remark.at) > remark.radius) continue;
    s.guideAnimalLines = (s.guideAnimalLines ?? 0) | remark.bit;
    controller.mission.radio(remark.line);
    break;
  }
  if (distance(keeper.transform, target) > 1) return;
  const nextStop = guideRoute[Math.min(s.guideLeg + 1, guideRoute.length - 1)];
  moveAnchor(controller, 'l8-route', { x: nextStop.x, z: nextStop.z });
  if (++s.guideLeg >= guideRoute.length) {
    s.guideDone = 2;
    s.guideArrivedAt = t;
    c.pauseUntil = 0;
    c.scheduleStep = c.schedule!.length - 1;
    c.activityUntil = 0;
  }
}

export function story(controller: LevelEightZoo): void {
  const s = controller.state,
    w = controller.w,
    t = w.tick,
    player = w.entities.get(1)!;
  const keeper = w.entities.get(s.keeperId),
    hale = w.entities.get(s.haleId);
  const c = { s, w, t, player, keeper, hale };
  storyTour(controller, c);
  const { elephantArena, elephantDefeated } = storyAnimals(controller, c);
  storyEnding(controller, c, elephantArena, elephantDefeated);
}

/** Tour beats: the zebra story attackers, the infection setup lines and plume, arena stories, toasts, greeting and broadcast. */
export function storyTour(
  controller: LevelEightZoo,
  c: {
    s: LevelEightZoo['state'];
    w: LevelEightZoo['w'];
    t: number;
    player: EntitySnapshot;
    keeper: EntitySnapshot | undefined;
    hale: EntitySnapshot | undefined;
  },
): void {
  const { s, w, t, player } = c;
  if (controller.breached && (s.zebraStoryAttackers?.length ?? 0) < 2) {
    const arena = s.arenas.find(a => a.id === 'zebra');
    const target = arena?.ids.map(id => w.entities.get(id)).find(e => e?.civilian && !e.infection && e.health.current > 0);
    const ai = w.systems.infected!;
    const index = s.zebraStoryAttackers?.length ?? 0;
    const at = [
      { x: 70, z: 39 },
      { x: 70, z: 35 },
    ][index];
    // Admit only unseen, physically clear arrivals and preserve their IDs in
    // the checkpoint. They use the same ordinary infected stats and attacks.
    if (target && at && ai.population.admits(1, 'reserved') && ai.director.unseen('infected.runner', at)) {
      const id = ai.spawn('infected.runner', at, { state: 'chase' });
      ai.pursueTarget(id, target.id);
      setCarrierTarget(w.entities.get(id)!, target.id);
      (s.zebraStoryAttackers ??= []).push(id);
    }
  }
  if (s.safeLineAt && t >= s.safeLineAt) {
    s.safeLineAt = 0;
    if (!controller.breached) controller.mission.radio('L8.nadia-safe');
  }
  // On the way to the plaza the burning place is ahead of them.
  if (!s.infectionSetupAt && controller.breached && !controller.protecting() && !s.sealedAt) {
    s.infectionSetupAt = t;
    controller.mission.radio('L8.infection-setup');
  } else if (s.infectionSetupAt && !s.infectionFeedLineAt && t >= s.infectionSetupAt + 420) {
    s.infectionFeedLineAt = t;
    controller.mission.radio('L8.infection-feed-store');
  }
  // The plume of the burning place stands over the zoo until she has passed it; one burst lasts only a few seconds.
  if (!s.sealedAt && (t - s.startedAt) % 120 === 0)
    w.events.emit({ type: 'vfx.effect', tick: t, kind: 'smoke-column', position: { x: 29, y: 0, z: 4 }, radius: 4 });
  for (const [bit, id, line, position] of [
    [1, 'lion', 'L8.story-lion', { x: -69, y: 0, z: -25 }],
    [2, 'zebra', 'L8.story-zebra', { x: 60, y: 0, z: 32 }],
    [4, 'gorilla', 'L8.story-gorilla', { x: 60, y: 0, z: -32 }],
    [8, 'monkey', 'L8.story-monkey', { x: -15, y: 0, z: 26 }],
    [16, 'flamingo', 'L8.story-flamingo', { x: 0, y: 0, z: -32 }],
  ] as const) {
    const arena = s.arenas.find(a => a.id === id);
    if (arena?.phase === 1 && !((s.infectionStoryLines ?? 0) & bit)) {
      s.infectionStoryLines = (s.infectionStoryLines ?? 0) | bit;
      w.events.emit({ type: 'vfx.effect', tick: t, kind: 'objective', position, radius: 2.5 });
      controller.mission.radio(line);
    }
  }
  if (s.gateToastAt && t >= s.gateToastAt) {
    s.gateToastAt = 0;
    controller.mission.radio('L8.gate-toast');
  }
  if (s.greetingAt && t >= s.greetingAt) {
    s.greetingAt = 0;
    controller.mission.radio('L8.nadia-path');
  }
  if (s.broadcastAt && t >= s.broadcastAt && distance(player.transform, controller.mission.def.anchors['central-plaza']) < 25) {
    s.broadcastAt = 0;
    controller.mission.radio('L8.broadcast');
  }
  if (
    s.haleGreetingAt &&
    !controller.breached &&
    (t >= s.haleGreetingAt || (t > s.startedAt + 60 && distance(player.transform, controller.mission.def.anchors['zoo-gate']) < 3))
  ) {
    s.haleGreetingAt = 0;
    const hale = w.entities.get(s.haleId);
    // A Major already down does not speak; the greeting is skipped and the tour continues.
    if (hale?.civilian && hale.health.current > 0 && !hale.infection && !hale.infected) controller.mission.radio('L8.hale-greeting');
  }
}

/** Animal beats: the elephant arena, the K9 keeper takedown and Hale at the yard entry. */
export function storyAnimals(
  controller: LevelEightZoo,
  c: {
    s: LevelEightZoo['state'];
    w: LevelEightZoo['w'];
    t: number;
    player: EntitySnapshot;
    keeper: EntitySnapshot | undefined;
    hale: EntitySnapshot | undefined;
  },
) {
  const { s, w, t, player, keeper, hale } = c;
  const elephant = w.entities.get(s.animals[2]);
  if (
    elephant?.infected &&
    s.arenas.some(a => a.id === 'elephant' && a.phase > 0) &&
    !controller.mission.state.states['elephant-turning']
  ) {
    controller.mission.setState('elephant-turning', true);
    if (keeper?.civilian && !keeper.infection && keeper.health.current > 0) controller.mission.radio('L8.nadia-elephant');
  }
  if (
    elephant?.infected &&
    elephant.health.current <= 0 &&
    elephant.infected.recoverAt < 0 &&
    !controller.mission.state.states['elephant-fallen']
  ) {
    controller.mission.setState('elephant-fallen', true);
    controller.mission.radio('L8.courier-elephant');
  }
  const dog = w.entities.get(s.dogId),
    victim = w.entities.get(s.pondKeeperId);
  // The K9's keeper takedown is a story beat (the pond keeper is pulled down, independently of Nadia). Since the soldier detail
  // is engaged after the breach (86d6b136), its rifles shot the dog on its run; allies spare it (close self-defence only, the
  // shared L4 spearhead rule) until the beat has happened.
  if (!s.keeperAttacked && dog?.infected && dog.health.current > 0) dog.infected.spearheadUntil = w.tick + 2;
  if (
    !s.keeperAttacked &&
    dog?.infected &&
    !dog.emerging &&
    dog.health.current > 0 &&
    victim?.civilian &&
    !victim.infection &&
    victim.health.current > 0 &&
    distance(dog.transform, victim.transform) <= 2
  ) {
    w.systems.npcs!.civilians.outbreak!.grab(victim, dog);
    s.keeperAttacked = true;
  }
  const elephantArena = s.arenas.find(a => a.id === 'elephant');
  const elephantDefeated = elephantArena?.phase === 3;
  // If the Major fell in the fighting before his authored elephant beat, close the beat out without a corpse cinematic.
  if (hale?.civilian && hale.health.current <= 0 && !controller.mission.state.states['hale-fallen']) {
    controller.mission.setState('hale-fallen', true);
    s.haleFallAt = 0;
  }
  // The first wall breach can drop Hale with the impact while he waits outside
  // the yard. Keep the story beat at the entry, never by moving the group in.
  // The yard engages while she still walks up the service lane with him some 13 m behind her, 25 m from the elephant.
  if (
    elephantArena?.phase === 1 &&
    t - elephantArena.startedAt < 30 &&
    elephant &&
    hale &&
    elephant.infected?.specialAttack?.move === 'elephant.charge' &&
    !inRect(hale.transform, l8Route.find(stage => stage.id === 'elephant')!.zone) &&
    distance(elephant.transform, hale.transform) < 32 &&
    !controller.mission.state.states['hale-keys'] &&
    hale.civilian &&
    hale.health.current > 0
  ) {
    controller.mission.setState('hale-keys', true);
    controller.mission.radio('L8.hale-dying');
    hale.civilian.story = { clip: 'npc-give', start: t - 24 };
    hale.civilian.knockedUntil = t + 120;
    hale.transform.yaw = -dAtan2(player.transform.z - hale.transform.z, player.transform.x - hale.transform.x);
    hale.motion = { velocity: { x: 0, z: 0 }, speed: 0, moving: false, distance: hale.motion?.distance ?? 0 };
    const shot = controller.mission.def.cinematics!['l8-hale'];
    shot.target = [hale.transform.x, 1, hale.transform.z];
    shot.position = [hale.transform.x + 16, 12, hale.transform.z + 18];
    controller.mission.cinematic('l8-hale');
    s.haleFallAt = t + 1; // He lies still when play goes on.
  }
  if (
    controller.mission.state.states['hale-keys'] &&
    !controller.mission.state.states['hale-fallen'] &&
    s.haleFallAt &&
    t >= s.haleFallAt &&
    hale?.civilian
  ) {
    hale.health.current = 0;
    hale.civilian.state = 'finished';
    hale.civilian.story = { clip: 'death-side', start: t };
    controller.mission.setState('hale-fallen', true);
    s.haleFallAt = 0;
  }
  return { elephantArena, elephantDefeated };
}

/** Ending beats: the elephant falls, the departure radio and the drive-off. */
export function storyEnding(
  controller: LevelEightZoo,
  c: {
    s: LevelEightZoo['state'];
    w: LevelEightZoo['w'];
    t: number;
    player: EntitySnapshot;
    keeper: EntitySnapshot | undefined;
    hale: EntitySnapshot | undefined;
  },
  elephantArena: LevelEightZoo['state']['arenas'][number] | undefined,
  elephantDefeated: boolean,
): void {
  const { s, w, t } = c;
  if (!controller.mission.state.states['elephant-fallen'] && elephantDefeated) {
    controller.mission.setState('elephant-fallen', true);
    controller.mission.radio('L8.courier-elephant');
  }
  if (
    s.arenas.every(arena => arena.phase === 3) &&
    (controller.mission.state.steps.escape.status === 'active' || controller.mission.state.steps.depart.status === 'active') &&
    controller.passengersSeated() &&
    w.systems.vehicles!.active === s.carId &&
    !s.departureFrom
  ) {
    s.departureAt = t;
  }
  if ((s.departureAt || s.departureFrom) && controller.passengersSeated() && w.systems.vehicles!.active === s.carId) {
    if (!s.departureFrom) {
      s.chaseAt = t;
      s.departureFrom = { ...w.entities.get(s.carId)!.transform };
      deriveStoryLock(w);
      w.clearInput();
      controller.mission.radio('L8.departure');
    }
    // PO 2026-11-21: "the car is moving sideways ... through the wall and is also pushing a soldier". Drive forward along
    // the hull's own heading (forward = (cos yaw, -sin yaw)), only as far as the nav stays walkable, and ease in/out.
    const elapsed = t - s.chaseAt,
      from = s.departureFrom,
      fx = dCos(from.yaw),
      fz = -dSin(from.yaw);
    if (s.departureRun === undefined) {
      let clear = 0;
      for (let d = 1; d <= 42; d++) {
        if (!w.systems.districts?.nav.walkable([from.x + fx * (d + 3), from.z + fz * (d + 3)])) break;
        clear = d;
      }
      s.departureRun = clear;
    }
    const u = Math.max(0, Math.min(1, elapsed / 360)),
      run = u * u * (3 - 2 * u);
    const x = from.x + fx * s.departureRun * run,
      z = from.z + fz * s.departureRun * run;
    const previous = w.entities.get(s.carId)!.transform;
    const speed = dHypot(x - previous.x, z - previous.z) * 60;
    w.systems.vehicles!.scriptPose(s.carId, { x, y: from.y, z, yaw: from.yaw }, speed);
    const car = w.entities.get(s.carId)!;
    car.vehicle!.braking = false;
    if (elapsed % 6 === 0) emitEngine(w, s.carId, speed, true);
    if (elapsed >= 480) {
      controller.mission.setState('departed', true);
      deriveStoryLock(w);
    }
  }
}
