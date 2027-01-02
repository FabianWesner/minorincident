/**
 * L9 bus: the bus's road target and drive, Mega sightings, the bus line start and bus rams. Functions of the
 * LevelNineDriving controller.
 */
import type { SimWorld } from '../../../sim/root/SimWorld';
import { megaPlace, megaStep } from '../megaHunt';
import { l9Course as cfg } from '../data';
import { emitEngine, stopEngine } from '../../../sim/vehicles/EngineSound';
import { pursueCrossingVehicle } from '../LevelNineEncounters';
import { dist } from '../../../core/maths';
import { dAtan2, dSin, dCos } from '../../../core/deterministicMath';
import { isHealthySurvivor } from '../../../sim/npc/types';
import { type LevelNineDriving, busRamCap, busTelegraphTicks, busGateStopM } from '../LevelNineDriving';

export function busRoadTarget(controller: LevelNineDriving, x: number): { x: number; z: number } {
  const points = controller.busRoad;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!,
      b = points[i]!;
    if (x <= b[0]) {
      const t = Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0])));
      return { x, z: a[1] + (b[1] - a[1]) * t };
    }
  }
  const end = points.at(-1)!;
  return { x: end[0], z: end[1] };
}

export function bus(controller: LevelNineDriving): void {
  const s = controller.state,
    w = controller.w,
    car = controller.car,
    p = car.entity.transform;
  megaSightings(controller);
  startBusLine(controller);
  if (s.busLineAt === null) return;
  const bus = w.systems.vehicles!.cars.get(s.busId);
  if (!bus) return;
  if (s.busStoppedAt === null && w.tick % 6 === 0) emitEngine(w, s.busId, bus.physics.speed);
  const ramAt = s.busRamAt ?? 0;
  if (
    s.evacuationAt !== null &&
    s.busStoppedAt === null &&
    !bus.entity.hidden &&
    (bus.physics.speed < 1.5 || bus.entity.transform.x >= cfg.gate.x - busGateStopM)
  ) {
    // l9-evac-redesign (PO 2026-11-30: "I can see the bus, but the bus is not doing anything"): the chase has a visible end. The
    // guards shoot the bus to a burning wreck where it stands (no blast near the courier); its infected spill out as part of the hold.
    s.busStoppedAt = w.tick;
    s.busRamAt = 0;
    w.systems.vehicles!.autopilot.delete(s.busId);
    stopEngine(w, s.busId);
    w.systems.vehicles!.damage(s.busId, Math.max(0, bus.entity.health.current - bus.entity.health.max * 0.1));
    controller.signal('bus-wrecked', s.busId);
  }
  busRam(controller, bus, ramAt);
  let blocked = false;
  if (bus.physics.stuck)
    w.physics.world!.contactPairsWith(bus.physics.collider, collider => {
      if (collider.handle === car.physics.collider.handle) return;
      w.physics.world!.contactPair(bus.physics.collider, collider, manifold => {
        if (Math.abs(manifold.normal().y) < 0.7) blocked = true;
      });
    });
  if (s.busStoppedAt === null && ((bus.physics.stuck && blocked) || bus.entity.health.current <= 0)) {
    s.busStoppedAt = w.tick;
    w.systems.vehicles!.autopilot.delete(s.busId);
    stopEngine(w, s.busId);
    controller.signal('bus-stopped', s.busId);
  }
  for (let i = s.busReleased; i < s.busPassengers.length; i++) {
    const e = w.entities.get(s.busPassengers[i]);
    if (!e) continue;
    Object.assign(e.transform, bus.entity.transform);
    const delivering = controller.holding(car.entity.id) && dist(bus.entity.transform, p) < 30 && bus.physics.speed < 6;
    if ((delivering || bus.physics.speed < 3 || s.busStoppedAt !== null) && w.tick % (delivering ? 15 : 90) === 0 && i === s.busReleased) {
      e.transform.z += 2.1;
      e.transform.x -= 2;
      e.hidden = false;
      e.infected!.hidden = false;
      delete e.attachedTo;
      w.spatial.set(e.id, e.transform.x, e.transform.z);
      w.systems.infected!.pursueTarget(e.id, 1);
      pursueCrossingVehicle(w, e.id);
      s.busReleased++;
      controller.signal('bus-spill', e.id);
      break;
    }
  }
}

/** Three staged glimpses of the Mega: across the road behind the APC, then pacing the distant fields (it cannot block or fight). */
export function megaSightings(controller: LevelNineDriving): void {
  const s = controller.state,
    w = controller.w,
    car = controller.car,
    p = car.entity.transform;
  // The first glimpse crosses the road behind the APC; the next two pace
  // the distant fields. The staged actor cannot block or fight the convoy.
  const sightings = (s.megaSightings ??= []),
    mega = w.entities.get(s.megaId);
  // l9-mega-exit: the staged path runs on past both ends (t < 0, t > 1), falling back behind the APC, so the Mega only
  // appears and is removed where she sees it in no view.
  const { director } = w.systems.infected!;
  const at = (index: number, roadZ: number, t: number, mirrored?: boolean) => ({
    x: p.x - 20 - 40 * Math.max(0, -t, t - 1),
    z: index === 0 ? roadZ + (mirrored ? 12 - t * 24 : t * 24 - 12) : p.z + [26, -26, 28][index]! * (mirrored ? -1 : 1),
  });
  const unseen = (q: { x: number; z: number }) => director.unwatched(q, w.systems.districts?.groundHeight(q.x, q.z) ?? 0, 4);
  if (mega && p.x < 400) {
    if (!s.megaSighting)
      for (const [index, x] of [-260, -90, 100].entries()) {
        if (sightings.includes(index) || p.x < x || p.x > x + 24) continue;
        const sides = [false, true].map(mirrored => {
          let lead = 0;
          while (lead < 2 && !unseen(at(index, p.z, -lead, mirrored))) lead += 0.125;
          return { mirrored, lead };
        });
        // It takes the side on which less stands in its way.
        const ahead = (car.entity.vehicle!.forwardSpeed * 180) / 60,
          blocked = sides.map(({ lead, mirrored }) => {
            let steps = 0;
            for (let t = -lead; t <= 1; t += 1 / 60) {
              const q = at(index, p.z, t, mirrored),
                on = { x: q.x + dCos(p.yaw) * ahead * (t + lead), y: 0.7, z: q.z };
              if (w.solids.staticContacts(on, mega.combat!.radius, mega.id).length) steps++;
            }
            return steps;
          });
        const { lead, mirrored } = sides[blocked[1]! < blocked[0]! ? 1 : 0]!;
        sightings.push(index);
        s.megaSighting = { index, startedAt: w.tick + Math.round(lead * 180), roadZ: p.z, ...(mirrored && { mirrored }) };
        if (index === 0) {
          if (s.roster.some(id => isHealthySurvivor(w.entities.get(id)) && w.entities.get(id)!.civilian?.survivor?.key === 'mia'))
            controller.line('L9.mega-what');
          controller.line(controller.researchAlive() ? 'L9.mega-drive' : 'L9.mega-drive.alone', 120);
        }
        controller.signal(`mega-sighting-${index + 1}`, mega.id);
        break;
      }
    const sighting = s.megaSighting;
    if (sighting) {
      const t = (w.tick - sighting.startedAt) / 180,
        to = at(sighting.index, sighting.roadZ, t, sighting.mirrored);
      if (t < 1 || (t < 3 && !unseen(mega.transform))) {
        Object.assign(mega.transform, {
          ...(mega.hidden ? { ...megaPlace(w, mega, to), yaw: p.yaw } : megaStep(w, mega, to)),
          y: 0.7,
        });
        mega.hidden = false;
        mega.infected!.hidden = false;
        mega.infected!.state = 'chase';
        mega.contactExempt = car.entity.id;
        mega.combat!.damageMultiplier = 0;
        w.spatial.set(mega.id, mega.transform.x, mega.transform.z);
      } else {
        mega.hidden = true;
        mega.infected!.hidden = true;
        w.spatial.delete(mega.id);
        delete s.megaSighting;
      }
    }
  }
}

/** The school bus enters well behind the courier on the authored asphalt and starts its chase. */
export function startBusLine(controller: LevelNineDriving): void {
  const s = controller.state,
    w = controller.w,
    car = controller.car,
    p = car.entity.transform;
  if (s.busLineAt === null && p.x > 110 && p.x < 330) {
    // Spawn at a point well behind the courier on the authored asphalt, even
    // when the APC has taken a gravel shortcut or a wide off-road detour.
    const at = busRoadTarget(controller, p.x - 125);
    if (!w.systems.chunks?.resident(at.x, at.z) || !w.systems.infected!.nav.clear(at.x, at.z, 2)) return;
    const bus = w.systems.vehicles!.cars.get(s.busId)!;
    const tangent = busRoadTarget(controller, at.x + 2);
    const yaw = -dAtan2(tangent.z - at.z, tangent.x - at.x);
    // Admit the complete bus hull beyond the widest camera envelope, rather
    // than relying on the APC setback alone to hide a tall transport.
    for (let along = -bus.physics.def.length / 2; along <= bus.physics.def.length / 2; along += 1) {
      for (const side of [-bus.physics.def.width / 2, 0, bus.physics.def.width / 2])
        for (const y of [0, 2, 4]) {
          const point = {
            x: at.x + dCos(yaw) * along + dSin(yaw) * side,
            z: at.z - dSin(yaw) * along + dCos(yaw) * side,
            y,
          };
          if (w.systems.infected!.director.inFrame(point, 1.2, true)) return;
        }
    }
    const pose = { ...at, y: bus.physics.def.suspension + bus.physics.def.wheelRadius + 0.15, yaw };
    Object.assign(bus.entity.transform, pose);
    Object.assign(bus.physics.previous, pose);
    bus.physics.body.setTranslation(pose, true);
    bus.physics.body.setRotation({ x: 0, y: dSin(yaw / 2), z: 0, w: dCos(yaw / 2) }, true);
    bus.physics.body.setEnabled(true);
    bus.entity.hidden = false;
    bus.entity.vehicle!.braced = false;
    w.systems.vehicles!.autopilot.set(s.busId, controller.busIntent);
    s.busLineAt = w.tick;
    // PO 2026-11-21: "Why is there a school bus coming out of nowhere?" Every run explains the infected bus; Dale's
    // personal beat follows when he is aboard.
    controller.line(controller.researchAlive() ? 'L9.bus.warning' : 'L9.bus.warning.alone');
    if (s.roster.some(id => isHealthySurvivor(w.entities.get(id)) && w.entities.get(id)!.civilian?.survivor?.key === 'dale')) {
      controller.line('L9.bus.dale', 150);
      controller.line('L9.bus.dale-beat', 330);
    }
    controller.signal('bus-chase', s.busId);
  }
}

/** The bus telegraphs and rams the APC (capped, spaced), then falls back; a stalled ram ends at its timer. */
export function busRam(
  controller: LevelNineDriving,
  bus: NonNullable<ReturnType<NonNullable<SimWorld['systems']['vehicles']>['cars']['get']>>,
  ramAt: number,
): void {
  const s = controller.state,
    w = controller.w,
    car = controller.car,
    p = car.entity.transform;
  if (
    s.busStoppedAt === null &&
    !ramAt &&
    !controller.holding(car.entity.id) &&
    s.busRams < busRamCap &&
    w.tick - s.busHitAt >= 300 &&
    Math.max(bus.physics.speed, car.physics.speed) > 2 &&
    dist(bus.entity.transform, p) < Math.max(18, 42 - bus.physics.speed * 2) &&
    Math.abs(bus.entity.transform.z - p.z) < 8
  ) {
    s.busRamAt = w.tick + busTelegraphTicks;
    s.busRamZ = p.z;
    controller.signal('bus-ram-windup', bus.entity.id);
    w.events.emit({
      type: 'vehicle.sound',
      tick: w.tick,
      sourceId: bus.entity.id,
      position: { x: bus.entity.transform.x, y: bus.entity.transform.y, z: bus.entity.transform.z },
      velocity: { x: bus.physics.forwardSpeed, z: 0 },
      rpm: 0,
      speed: bus.physics.speed,
      health: bus.entity.health.current / bus.entity.health.max,
      phase: 'horn',
    });
    // Reuse the pooled directional telegraph renderer for a broad red lane
    // on the road, aimed along the APC's current heading.
    w.events.emit({
      type: 'telegraph',
      tick: w.tick,
      sourceId: bus.entity.id,
      attackId: 0x4000_0000 + w.tick,
      special: 'alpha.charge',
      move: 'alpha.charge',
      duration: busTelegraphTicks / 60,
      target: { id: 1, x: p.x, z: p.z },
      area: { x: p.x, z: p.z, dx: dCos(p.yaw), dz: -dSin(p.yaw), radius: 2.5 },
    });
  } else if (ramAt && w.tick >= ramAt) {
    const lateral = Math.abs(p.z - (s.busRamZ ?? p.z));
    s.busRamAt = 0;
    s.busHitAt = w.tick;
    s.busRams++;
    let physicalContact = false;
    for (let i = 0; i < bus.physics.body.numColliders(); i++)
      for (let j = 0; j < car.physics.body.numColliders(); j++) {
        w.physics.world!.contactPair(bus.physics.body.collider(i), car.physics.body.collider(j), manifold => {
          if (Math.abs(manifold.normal().y) < 0.7 && manifold.numContacts() > 0) physicalContact = true;
        });
      }
    if (lateral > 4.5 || !physicalContact) {
      w.systems.vehicles!.damage(s.busId, 600);
      // Brake after a missed ram. A sideways impulse here used to launch
      // the bus off the asphalt even when its steering followed the road.
      s.busStunUntil = w.tick + 180;
      controller.signal('bus-ram-missed', bus.entity.id);
      if (bus.entity.health.current <= 0) {
        s.busStoppedAt = w.tick;
        w.systems.vehicles!.autopilot.delete(s.busId);
        stopEngine(w, s.busId);
        controller.signal('bus-wrecked', s.busId);
      }
    } else if (s.busRams <= busRamCap) {
      w.systems.vehicles!.damage(car.entity.id, 40);
      controller.signal('bus-ram', bus.entity.id);
    }
  }
}

/** Warm the bus with the starting scene, before its offscreen road entry. */
export function warmBus(controller: LevelNineDriving): void {
  const s = controller.state,
    w = controller.w;
  const busAt = { x: -570, z: -120 };
  s.busId = w.systems.vehicles!.spawn('vehicle.school-bus', busAt);
  const bus = w.systems.vehicles!.cars.get(s.busId)!;
  bus.entity.hidden = true;
  bus.entity.vehicle!.braced = true;
  bus.physics.body.setEnabled(false);
  for (let i = 0; i < 6; i++) {
    const id = w.systems.infected!.spawn(i % 2 ? 'infected.sprinter' : 'infected.runner', busAt, { state: 'chase', offNav: true }),
      e = w.entities.get(id)!;
    e.hidden = true;
    e.infected!.hidden = true;
    e.attachedTo = s.busId;
    s.busPassengers.push(id);
    w.spatial.delete(id);
  }
}
