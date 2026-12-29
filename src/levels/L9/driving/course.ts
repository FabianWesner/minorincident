/**
 * L9 drive course: set pieces and seating, the covered door wait and the break-free, car placement, the course
 * beats along the route and the waves. Functions of the LevelNineDriving controller (src/levels/L9/LevelNineDriving.ts).
 */
import { seatHidden } from '../../../sim/vehicles/Boarding';
import { l9Course as cfg } from '../data';
import { railCrossings } from './trainLoop';
import { spawnSetPiece } from '../../../sim/missions/kit/setPiece';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { VehicleBody } from '../../../sim/vehicles/VehicleBody';
import { pursueCrossingVehicle } from '../LevelNineEncounters';
import { crossing } from '../../../content/districts/crossing';
import { dist } from '../../../core/maths';
import { l9Of } from '../access';
import { dAtan2, dSin, dCos, dHypot } from '../../../core/deterministicMath';
import { isHealthySurvivor } from '../../../sim/npc/types';
import { type LevelNineDriving } from '../LevelNineDriving';

/** The static set pieces: gas station, railway crossings aligned to their routes, tanker and crater, gates and road obstacles. */
export function spawnSetPieces(controller: LevelNineDriving): void {
  const s = controller.state,
    w = controller.w;
  // PO 2026-12-17: "This gas station is in the middle of the road; it's placed wrong." It stood on the countryside gravel lane
  // ((418, 41), lane centre x 424). Now west of the lane, turned so its pump forecourt faces the road and touches its edge
  // (footprint clear of every route and detour lane by 0.2 m: tests/levels/setpiece-lanes.test.ts).
  spawnSetPiece(w, 'bld.gas-station', { x: 417.8, z: 32.6, yaw: -0.559 });
  // l9-train: the burning train's loop crosses every route line twice (both legs). Each level crossing's road axis follows its segment.
  for (const rail of railCrossings) {
    if (!rail.line) continue;
    const points = crossing.routes.find(r => r.id === rail.route)!.points;
    const i = points.findIndex((p, index) => index > 0 && points[index - 1][0] <= rail.x && p[0] >= rail.x);
    const [ax, az] = points[i - 1],
      [bx, bz] = points[i];
    spawnSetPiece(w, 'kit.rail-crossing', { x: rail.x, z: rail.z, y: -0.54, yaw: -dAtan2(bz - az, bx - ax) });
  }
  s.tankerId = spawnSetPiece(w, 'veh.fuel-truck', { ...cfg.tanker, yaw: Math.PI / 2 }).id;
  const crater = spawnSetPiece(w, 'decay.fuel-truck-crater', cfg.tanker);
  crater.hidden = true;
  s.tankerWreckId = crater.id;
  s.gateId = spawnSetPiece(w, 'l9.evac-gate', cfg.gate).id;
  s.bridgeGateId = spawnSetPiece(w, 'l9.bridge-gate', { x: cfg.bridgeGate.x, z: 0 }).id;
  // The reusable obstacle owner handles native collision, fracture and debris.
  for (const [x, z, kind] of [
    [-468, -4, 'barricade'],
    [-468, -1.5, 'barricade'],
    [-468, 1, 'barricade'],
    [-468, 3.5, 'barricade'],
    [-478, -11, 'jersey-barrier'],
    [-478, 11, 'jersey-barrier'],
    [-155, -330, 'barricade'],
    [-155, -327.5, 'barricade'],
    [-155, -332.5, 'barricade'],
    [-130, 240, 'fence'],
    [-130, 242.4, 'fence'],
    [-130, 237.6, 'fence'],
    [cfg.gate.x, cfg.gate.sideZ, 'fence'],
    [cfg.gate.x, -cfg.gate.sideZ, 'fence'],
  ] as const)
    s.obstacleIds.push(w.systems.vehicles!.obstacles.spawn(kind, { x, z }));
  for (const chicane of cfg.chicanes) {
    const line = crossing.routes.find(r => r.id === chicane.route)!.points;
    for (let i = 0; i < chicane.count; i++) {
      const x = chicane.fromX + i * cfg.chicane.stepM,
        j = line.findIndex((p, index) => index > 0 && line[index - 1][0] <= x && p[0] >= x),
        [ax, az] = line[j - 1],
        [bx, bz] = line[j];
      const z = az + ((bz - az) * (x - ax)) / (bx - ax) + (i % 2 ? -1 : 1) * cfg.chicane.offsetM;
      s.obstacleIds.push(w.systems.vehicles!.obstacles.spawn('jersey-barrier', { x, z }));
    }
  }
}

export function seat(controller: LevelNineDriving, e: EntitySnapshot): void {
  const car = controller.car,
    vehicle = car.entity.vehicle!;
  (vehicle.passengers ??= []).push({
    id: e.id,
    seat: vehicle.passengers?.length ?? 0,
    phase: 'seated',
    started: controller.w.tick,
    from: { ...e.transform },
    pauseUntil: 0,
  });
  seatHidden(controller.w, e, car.entity.id);
}

/**
 * r42-l9pin follow-up (orchestrator: 'find why the deployed guards don't thin the pack'): the line held its fixed posts at
 * (447-459, -7). The APC stops anywhere in the bay, so the pack at its door was 10-25 m away and mostly behind the hull: 36-44 hits in
 * 90 s from four rifles, and the door never cleared. During the evacuation the guards take a fan of posts 7 m out from the passenger
 * door (clear nav cells only), facing it, with the hull behind the pack instead of between.
 */
export function coverDoor(controller: LevelNineDriving): void {
  const s = controller.state,
    w = controller.w;
  if (s.evacuationAt === null || s.evacuationDone) return;
  const c = controller.car.entity.transform,
    door = w.systems.vehicles!.passengerDoor(controller.car.entity.id),
    nav = w.systems.infected!.nav;
  const dx = door.x - c.x,
    dz = door.z - c.z,
    len = dHypot(dx, dz) || 1,
    nx = dx / len,
    nz = dz / len;
  const guards = s.soldiers.filter(
    id =>
      id !== s.samId &&
      isHealthySurvivor(w.entities.get(id)) &&
      w.entities.get(id)!.passengerOf === undefined &&
      !!w.entities.get(id)!.civilian?.ally,
  );
  guards.forEach((id, i) => {
    const a = w.entities.get(id)!.civilian!.ally!,
      side = (i - (guards.length - 1) / 2) * 3;
    const want = { x: door.x + nx * cfg.evacuation.guardOutM - nz * side, z: door.z + nz * cfg.evacuation.guardOutM + nx * side };
    if (a.post && dist(a.post, want) < 1.5) return;
    const cell = nav.nearestCell(want.x, want.z, 0.35);
    if (cell < 0) return;
    a.post = { x: nav.x(cell), z: nav.z(cell) };
  });
}

/** Evacuees are still seated in the APC inside the wait window. */
export function waiting(controller: LevelNineDriving): boolean {
  const s = controller.state;
  const courier = controller.w.entities.get(1)!,
    waited = s.evacuationAt === null ? 0 : controller.w.tick - s.evacuationAt;
  if (courier.health.current <= courier.health.max * cfg.evacuation.releaseCourierHp) return false;
  // l9-evac-redesign: they wait inside for a clear door at most `doorWaitTicks`, then walk under the guard line (the countdown never stretches).
  return (
    s.evacuationAt !== null &&
    !s.evacuationDone &&
    waited < cfg.evacuation.doorWaitTicks &&
    (controller.car.entity.vehicle!.passengers ?? []).some(
      p => p.id !== s.samId && !controller.w.entities.get(p.id)?.companion && p.phase === 'seated',
    )
  );
}

/**
 * l9-polish: a hull that stands still with the gas held (a pile of zebras, leapers clinging to it) pushes through. After
 * `cfg.shove.ticks` the boarders are shaken off, bodies within reach are shoved clear of the hull sideways and the hull rolls on;
 * the shove repeats until it moves. Hull contact billing, infected stats and the stuck-reverse recovery are untouched.
 */
function shoveStall(controller: LevelNineDriving, gasHeld: boolean): void {
  const k = cfg.shove,
    w = controller.w,
    car = controller.car;
  if (!gasHeld || car.physics.speed >= k.speedMs || car.entity.vehicle!.recoveringUntil > w.tick) {
    controller.stallTicks = 0;
    return;
  }
  controller.stallTicks++;
  if (controller.stallTicks < k.ticks || (controller.stallTicks - k.ticks) % k.repeatTicks !== 0) return;
  const p = car.entity.transform,
    c = dCos(p.yaw),
    s = dSin(p.yaw),
    near: number[] = [];
  if (car.entity.vehicle!.attached.length) w.systems.vehicles!.release(car);
  w.spatial.query({ x: p.x, z: p.z, r: car.physics.def.length / 2 + k.reachM }, near);
  for (const id of near) {
    const e = w.entities.get(id);
    if (!e || e.kind !== 'infected' || e.hidden || e.infected?.hidden || car.physics.hullDistance(e.transform.x, e.transform.z) > k.reachM) continue;
    const side = (e.transform.x - p.x) * s + (e.transform.z - p.z) * c >= 0 ? 1 : -1;
    w.knockback.apply(e, { x: s * side, z: c * side }, k.pushM);
  }
  const v = car.physics.body.linvel();
  car.physics.body.setLinvel({ x: c * k.rollMs, y: v.y, z: -s * k.rollMs }, true);
}

export function breakFree(controller: LevelNineDriving): void {
  const w = controller.w,
    car = controller.car,
    state = car.entity.vehicle!,
    p = car.entity.transform,
    tick = w.tick;
  if (state.recoveringUntil !== controller.lastRecovery) {
    controller.lastRecovery = state.recoveringUntil;
    if (state.recoveringUntil > tick) controller.recoveryAt = [...controller.recoveryAt.filter(t => tick - t < 1200), tick];
  }
  const driving =
    w.systems.vehicles!.active === car.entity.id &&
    !controller.holding(car.entity.id) &&
    l9Of(controller.mission)!.state.phase === 'driving';
  // r42-l9pin (r41-vqa P1-1: APC frozen 330 s at the bay with the gas held, no recovery ever counted). The recovery count depends on
  // the stuck window, which a held brake, an impact stall or the handbrake keep clearing or pausing. Watch the driver's own input
  // instead: gas held (W, stick, or LMB in mouse-only) and the hull not `pin.moveM` from where it stood `pin.ticks` ago = pinned.
  const input = w.inputFrame,
    gas = Math.abs(input.drive?.throttle ?? 0) > 0.5 || dHypot(input.move.x, input.move.z) > 0.5 || input.left.held;
  shoveStall(controller, driving && gas);
  if (!driving || !gas) controller.pin = null;
  else if (!controller.pin || dist(p, controller.pin) > cfg.pin.moveM) controller.pin = { x: p.x, z: p.z, tick };
  // l9-evac-redesign: leaving the bay after the gate opens must never feel stuck; a pinned hull there is set free after 2.5 s.
  const pinTicks = controller.state.evacuationDone && p.x < cfg.bridge.x ? cfg.pin.bayTicks : cfg.pin.ticks;
  const pinned = !!controller.pin && tick - controller.pin.tick >= pinTicks;
  if (!driving || (!pinned && (controller.recoveryAt.length < 3 || car.physics.speed > 1.5))) return;
  const def = car.physics.def,
    r = def.width / 2 + 0.3;
  // The whole hull (rear bumper to nose) plus an 8 m lane ahead must be clear; r41 put the rear half inside the shut gate. `bodies`
  // false on the second pass: a pile around the hull must not veto every pose (boarders ride along, the rest are shoved by the hull).
  const fits = (x: number, z: number, yaw: number, bodies: boolean) => {
    if (!w.systems.chunks?.resident(x, z)) return false;
    for (let d = -def.length / 2 - 0.3; d <= def.length / 2 + 8; d += 1) {
      const px = x + dCos(yaw) * d,
        pz = z - dSin(yaw) * d;
      if (!w.systems.infected!.nav.clear(px, pz, r) || !w.solids.clear({ x: px, y: p.y, z: pz }, r, car.entity.id, bodies)) return false;
    }
    return true;
  };
  // Prefer no hop through a wall: the straight move from here to the new pose crosses no static solid (gate, fence, barrier).
  const reach = (x: number, z: number) => {
    const length = dHypot(x - p.x, z - p.z);
    for (let d = 0.5; d < length; d += 0.5)
      if (!w.solids.clear({ x: p.x + ((x - p.x) * d) / length, y: p.y, z: p.z + ((z - p.z) * d) / length }, 0.2, car.entity.id, false))
        return false;
    return true;
  };
  const yaws = [0, p.yaw, p.yaw + 0.6, p.yaw - 0.6, p.yaw + 1.2, p.yaw - 1.2, p.yaw + Math.PI].sort(
    (a, b) => dCos(b) - dCos(a) + (b === p.yaw ? 0.25 : 0) - (a === p.yaw ? 0.25 : 0),
  );
  // Passes: clear of bodies and reachable; reachable through a pile; last resort (a closed pocket) any clear pose.
  for (const [bodies, straight] of [
    [true, true],
    [false, true],
    [false, false],
  ] as const)
    for (const dist of [6, 9, 12, 15, 18])
      for (const side of [-Math.PI, -Math.PI / 2, Math.PI / 2, -Math.PI * 0.75, Math.PI * 0.75, (Math.PI / 4) * 0]) {
        const x = p.x + dCos(p.yaw + side) * dist,
          z = p.z - dSin(p.yaw + side) * dist;
        if (straight && !reach(x, z)) continue;
        for (const yaw of yaws) {
          if (!fits(x, z, yaw, bodies)) continue;
          controller.pin = null;
          car.physics.body.wakeUp();
          placeCar(controller, car, x, z, yaw);
          const player = w.entities.get(1)!;
          Object.assign(player.transform, { x, z, yaw });
          w.physics.playerBody!.setTranslation(player.transform, true);
          w.previousPlayer = { ...player.transform };
          w.spatial.set(1, x, z);
          for (const id of state.attached) {
            const e = w.entities.get(id);
            if (e) {
              e.transform.x = x;
              e.transform.z = z;
              w.spatial.set(id, x, z);
            }
          }
          state.recoveringUntil = 0;
          car.physics.clearStuck();
          controller.recoveryAt = [];
          w.events.emit({ type: 'vehicle.recovering', tick, sourceId: car.entity.id });
          return;
        }
      }
}

export function placeCar(
  controller: LevelNineDriving,
  c: { entity: EntitySnapshot; physics: VehicleBody },
  x: number,
  z: number,
  yaw: number,
): void {
  const w = controller.w,
    y = c.physics.def.suspension + c.physics.def.wheelRadius + 0.15,
    pose = { x, y, z, yaw };
  Object.assign(c.entity.transform, pose);
  Object.assign(c.physics.previous, pose);
  c.physics.body.setTranslation(pose, true);
  c.physics.body.setRotation({ x: 0, y: dSin(yaw / 2), z: 0, w: dCos(yaw / 2) }, true);
  c.physics.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  c.physics.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  c.physics.speed = c.physics.forwardSpeed = 0;
  if (c.entity.vehicle) c.entity.vehicle.speed = c.entity.vehicle.forwardSpeed = 0;
  w.spatial.set(c.entity.id, x, z);
}

export function course(controller: LevelNineDriving): void {
  const w = controller.w,
    s = controller.state,
    car = controller.car,
    p = car.entity.transform;
  const tanker = w.entities.get(s.tankerId);
  if (tanker && !s.tankerExploded) {
    // r32-l9fun near miss: the leaking tanker catches as the APC comes within 30 m and goes up just after it has passed
    // (or 2 s after a scrape), so the blast and its slow-motion land behind the hull instead of under it.
    const gap = car.physics.hullDistance(tanker.transform.x, tanker.transform.z),
      scraped = gap < 3;
    if (s.tankerFuseAt === null && (scraped || (gap < 30 && p.x < tanker.transform.x))) {
      s.tankerFuseAt = w.tick + (scraped ? 120 : 300);
      controller.signal('tanker-armed', tanker.id);
      w.events.emit({ type: 'vfx.effect', tick: w.tick, kind: 'fire', position: { ...tanker.transform }, radius: 1.5 });
    }
    if (s.tankerFuseAt !== null && s.tankerFuseAt - w.tick > 120 && scraped) s.tankerFuseAt = w.tick + 120;
    if (s.tankerFuseAt !== null && (w.tick >= s.tankerFuseAt || (s.tankerFuseAt - w.tick > 120 && p.x > tanker.transform.x + 10))) {
      s.tankerExploded = true;
      tanker.health.current = 0;
      tanker.hidden = true;
      w.entities.get(s.tankerWreckId)!.hidden = false;
      w.systems.interactables!.unblock(s.tankerId);
      w.systems.explosions!.blast('explosion.gas-tanks', tanker.transform, { sourceId: tanker.id });
      controller.signal('tanker-exploded', tanker.id);
    }
  }
  if (!s.stampede.length && s.route === 'dry-shortcut' && p.x > -210 && p.x < -110) {
    const at = { x: -80, z: -115 };
    if (dist(at, p) >= 105 && w.systems.chunks?.resident(at.x, at.z)) {
      for (let i = 0; i < 5 && w.systems.infected!.population.admits(1, 'reserved'); i++) {
        const start = { x: at.x + (i - 2) * 4, z: at.z - (i % 2) * 5 };
        if (dist(start, p) < 105 || !w.systems.infected!.director.safe('infected.zebra', start)) continue;
        const id = w.systems.infected!.spawn('infected.zebra', start, { state: 'chase', yaw: -Math.PI / 2 });
        w.entities.get(id)!.infected!.scripted = { x: start.x, z: 100 };
        s.stampede.push(id);
      }
      if (s.stampede.length) {
        controller.signal('zebra-stampede');
        controller.mission.radio(controller.researchAlive() ? 'L9.zoo-stampede' : 'L9.zoo-stampede.alone');
      } // PO 2026-11-21: "Why there are zebras in level 9?"
    }
  }
  if (s.fireAt === null && dist(p, cfg.fire) < 95) {
    s.fireAt = w.tick;
    controller.signal('fire-countdown');
  }
  if (s.fireAt !== null && !s.fireIds.length && w.tick - s.fireAt >= cfg.fire.closeTicks) {
    for (let z = 232; z <= 248; z += 3)
      s.fireIds.push(w.systems.hazards!.spawn('fire', { x: cfg.fire.x, z }, { radius: 3, duration: 3600 }));
    controller.signal('fire-closed');
  }
  if (s.fireIds.length && Math.abs(p.x - cfg.fire.x) < 5 && Math.abs(p.z - cfg.fire.z) < 12 && w.tick % 30 === 0)
    w.systems.vehicles!.damage(car.entity.id, 20);
  // r32-l9fun boost strips: crossing one at speed gives a 4 s engine boost (Vehicles reads boosting()).
  for (const b of cfg.boosts)
    if (
      Math.abs(p.x - b.x) < cfg.boost.halfX &&
      Math.abs(p.z - b.z) < cfg.boost.halfZ &&
      car.physics.speed > cfg.boost.minSpeed &&
      !(w.tick < (s.boostUntil ?? -1))
    ) {
      s.boostUntil = w.tick + cfg.boost.ticks;
      controller.signal('boost');
    }
  const flying = car.physics.wheels.every(wheel => !wheel.contact);
  for (const ramp of cfg.ramps) {
    if (s.jumped.includes(ramp.id) || Math.abs(p.z - ramp.z) > 5) continue;
    if (p.x > ramp.x - 3 && p.x < ramp.x + 8 && p.y > 2) s.jump ??= { id: ramp.id, airborne: true };
    // Airtime: all four wheels off the ground after the ramp lip (r32-l9fun jump proof).
    if (s.jump?.id === ramp.id && flying) s.takeoffAt ??= w.tick;
    if (s.jump?.id === ramp.id && p.x > ramp.x + 16 && p.y < 1.8 && !flying) {
      const hard = car.physics.speed < 7;
      (s.airtime ??= []).push({
        id: ramp.id,
        ticks: s.takeoffAt == null ? 0 : w.tick - s.takeoffAt,
        speed: Math.round(car.physics.speed * 10) / 10,
        hard,
      });
      s.jumped.push(ramp.id);
      s.jump = null;
      s.takeoffAt = null;
      controller.signal(`jump.${ramp.id}`);
      if (hard) w.systems.vehicles!.damage(car.entity.id, 40);
    }
  }
}

/** Reinforcements enter from beyond the largest driving frame, then run in. */
/** Cadence of the generic reinforcement waves during a hold. */
const waveTicks = 360;
export function waves(controller: LevelNineDriving): void {
  const w = controller.w,
    s = controller.state;
  // l9-fun-drive (PO 2026-12-16 "no forced stop"): the bridgehead drop-off is a few seconds and gets no reinforcements; only the
  // optional repair stop (the player chooses to stand in the bay) draws waves.
  if (s.evacuationAt !== null || w.tick < s.nextWave || !controller.holding(controller.car.entity.id)) return;
  const size = 8;
  const at = controller.car.entity.transform,
    ai = w.systems.infected!;
  // One slot stays spare.
  for (let i = 0; i < size && ai.population.admits(1, 'reserved', { cap: ai.population.cap - 1 }); i++) {
    const angle = Math.PI + (i - 3.5) * 0.13,
      p = { x: at.x + dCos(angle) * 105, z: at.z + dSin(angle) * 105 },
      archetype = ['infected.sprinter', 'infected.dog', 'infected.runner', 'infected.armored'][i % 4];
    if (!w.systems.chunks?.resident(p.x, p.z) || !ai.director.safe(archetype, p)) continue;
    const id = ai.spawn(archetype, p, { state: 'chase' });
    ai.pursueTarget(id, 1);
    pursueCrossingVehicle(w, id);
    s.waves.push(id);
  }
  s.nextWave = w.tick + waveTicks;
}
