import { snapToClear } from '../../../core/findClear';
/**
 * L2 cast: the fire truck (kinematic body, park nav), the station crew, the checkpoint, corpses and the trapped
 * civilians. Functions of the LevelTwoRescue controller (src/levels/L2/LevelTwoRescue.ts).
 */
import { L2TruckDrive } from '../L2TruckDrive';
import { l2, l2Station, l2StationLooks, l2Truck } from '../data';
import { allyState } from '../../../sim/npc/types';
import { seatAnchor } from '../../../sim/district/seats';
import { groundAgent } from '../../../sim/world/grounding';
import { l2Dressing } from '../layout';
import { clearOfL2Script } from '../continuity';
import type { CivilianActivity, Point } from '../../../sim/npc/types';
import { spawnCorpse } from '../../../sim/missions/kit/props';
import { dCos, dSin, dHypot } from '../../../core/deterministicMath';
import { type LevelTwoRescue, NAV_TRUCK } from '../LevelTwoRescue';
import { glassClip } from './phases';

// ---------------------------------------------------------------------------------------------------------- setup
export function spawnTruck(controller: LevelTwoRescue): void {
  const v = controller.world.systems.vehicles!,
    a = controller.anchor('l2-truck'),
    id = v.spawn('vehicle.fire-engine', a, l2Truck.yaw);
  controller.s.truckId = id;
  kinematic(controller);
  parkNav(controller, true);
}

/** The truck is a ride, never a drivable car: kinematic body, doors inert. */
export function kinematic(controller: LevelTwoRescue): void {
  const car = controller.world.systems.vehicles!.cars.get(controller.s.truckId);
  if (!car) return;
  controller.driver = new L2TruckDrive(controller.world, controller.s);
  controller.driver.prepare();
}

export function parkNav(controller: LevelTwoRescue, blocked: boolean): void {
  const car = controller.world.systems.vehicles!.cars.get(controller.s.truckId);
  if (!car) return;
  const p = car.entity.transform,
    d = car.physics.def,
    c = Math.abs(dCos(p.yaw)),
    s = Math.abs(dSin(p.yaw));
  controller.world.events.emit({
    type: 'world.blocker.changed',
    tick: controller.world.tick,
    id: NAV_TRUCK,
    blocked,
    wall: { x: p.x, z: p.z, y: 0.7, halfX: (c * d.length + s * d.width) / 2, halfY: 0.7, halfZ: (s * d.length + c * d.width) / 2 },
  });
}

export function scheduleAt(at: Point, facing: Point, kind: CivilianActivity['activity'] = 'look', seat?: Point): CivilianActivity[] {
  return [{ activity: kind, anchor: 'l2/station', target: at, facing, ticks: 60 * 60, ...(seat ? { seat } : {}) }];
}

export function spawnStation(controller: LevelTwoRescue): void {
  const o = controller.outbreak();
  // Six named firefighters: checking gear, washing the truck, eating, chatting. Allies, not protected.
  const looks: Point[] = l2StationLooks.map(([x, z]) => ({ x, z }));
  for (let i = 1; i <= 6; i++) {
    const p = snapToClear(controller.world.systems.infected!.nav, controller.anchor(`l2-crew-${i}`));
    const id = o.spawnPedestrian(p, {
      role: 'firefighter',
      model: 'npc.firefighter-alive',
      tint: ['#c4473d', '#d4ad32', '#c4473d', '#2f4858', '#d4ad32', '#c4473d'][i - 1],
      tier: 'average',
      schedule: scheduleAt(p, looks[i - 1], i === 3 || i === 4 ? 'chat' : i === 5 ? 'water' : 'look'),
    });
    const e = controller.world.entities.get(id)!;
    e.civilian!.ally = allyState('firefighter');
    e.health = { current: l2.allies.firefighter.hp, max: l2.allies.firefighter.hp };
    controller.s.crewIds.push(id);
  }
  // Three to five frightened, lightly injured civilians on the benches.
  for (let i = 1; i <= l2.calm.civiliansOnBenches; i++) {
    // Seated facing out of the bays (station-local +x).
    const bench = controller.anchor(`l2-bench-${Math.min(4, i)}`),
      district = controller.world.systems.districts!.districts[0],
      [ox, oz] = district.origin;
    const prop = district.layout.placements
      .filter(q => q.id.startsWith('l2-station-') && q.assetId === 'prop.bench')
      .sort(
        (a, b) =>
          dHypot(a.position[0] + ox - bench.x, a.position[2] + oz - bench.z) -
          dHypot(b.position[0] + ox - bench.x, b.position[2] + oz - bench.z),
      )[0];
    // The hip target and the root lift come from the bench's own seat anchor (lift is relative to the ground the sitter stands on).
    const hip = prop && seatAnchor(prop.assetId, prop.position, prop.yaw, prop.scale, { x: ox, z: oz });
    const seat = { x: bench.x, z: bench.z },
      p = snapToClear(controller.world.systems.infected!.nav, seat, 0.35);
    const schedule = scheduleAt(p, { x: p.x + dCos(l2Station.yaw) * 3, z: p.z - dSin(l2Station.yaw) * 3 }, 'sit', seat);
    if (hip) schedule[0].seatLift = hip.lift;
    const id = o.spawnPedestrian(p, { tier: 'frail', schedule });
    controller.s.benchIds.push(id);
  }
  // Dressed after the group is cast: only drawn figures change (people spawned later nearby may pick another look), the simulated person stays.
  const { bench, asset } = l2.calm.benchLook;
  controller.world.entities.get(controller.s.benchIds[bench - 1])!.appearance!.asset = asset;
}

export function spawnCheckpoint(controller: LevelTwoRescue): void {
  const o = controller.outbreak();
  // Behind the line, back from the gate: out of sight (> 16 m) of the cluster's block, close enough to cover the gate.
  const posts: Point[] = [
    { x: 79.4, z: 27.4 },
    { x: 79.4, z: 32.8 },
    { x: 80.6, z: 29.2 },
    { x: 80.6, z: 31.2 },
  ];
  for (const post of posts.slice(0, l2.checkpoint.officers)) {
    const p = snapToClear(controller.world.systems.infected!.nav, post, 0.35);
    const id = o.spawnPedestrian(p, {
      role: 'officer',
      model: 'npc.police-officer',
      tint: '#2f4858',
      tier: 'average',
      schedule: [{ activity: 'look', anchor: 'l2/post', target: p, facing: { x: 60, z: 30 }, ticks: 60 * 60 }],
    });
    const e = controller.world.entities.get(id)!;
    e.civilian!.ally = { ...allyState('officer', p, true), gun: { ...l2.checkpoint.gun } };
    e.transform.yaw = Math.PI;
    controller.s.officerIds.push(id);
  }
  const line: Point[] = [
    { x: 82.2, z: 28.6 },
    { x: 82.6, z: 30.6 },
    { x: 83.2, z: 27.4 },
    { x: 84, z: 29.6 },
    { x: 83.4, z: 31.8 },
    { x: 84.2, z: 33.2 },
    { x: 82.2, z: 33 },
    { x: 84.4, z: 27.8 },
  ];
  const { x: far, z: across } = l2.rescue.havenBehind;
  for (const [i, at] of line.slice(0, l2.checkpoint.civilians).entries()) {
    const p = snapToClear(controller.world.systems.infected!.nav, at, 0.35);
    const id = o.spawnPedestrian(p, { schedule: [{ activity: 'look', anchor: 'l2/line', target: p, facing: { x: 95, z: 30 }, ticks: 60 * 60 }] });
    controller.s.lineIds.push(id);
    // They have made it: whoever is frightened there runs further in, each to a place of his own, never out to what frightens him.
    const u = (i + 0.5) / l2.checkpoint.civilians,
      back = { x: far[i % 2] - (i % 2 ? 0.6 : -0.6), z: across[0] + u * (across[1] - across[0]) };
    const panic = controller.world.entities.get(id)!.civilian!.panic;
    if (panic) panic.haven = { route: [], leg: 0, ...snapToClear(controller.world.systems.infected!.nav, back, 0.35) };
  }
}

/** W1 dead bystanders: pedestrians already finished when L2 starts (lying in the crowd's death pose, never targets). */
export function spawnCorpses(controller: LevelTwoRescue): void {
  const o = controller.outbreak();
  for (const d of l2Dressing)
    if (d.entity && d.kind === 'corpse') {
      const p = snapToClear(controller.world.systems.infected!.nav, { x: d.x, z: d.z }, 0.35);
      spawnCorpse(controller.world, o, p, { model: d.assetId, yaw: d.yaw, schedule: scheduleAt(p, p) });
    }
  // Campaign continuity: the pedestrians who died in this run's L1 still lie where they fell (src/sim/district/continuity.ts).
  for (const body of controller.world.systems.aftermath?.bodies ?? [])
    if (clearOfL2Script(body)) {
      const p = snapToClear(controller.world.systems.infected!.nav, { x: body.x, z: body.z }, 0.35);
      spawnCorpse(controller.world, o, p, { model: body.model, tint: body.tint, yaw: body.yaw, schedule: scheduleAt(p, p) });
    }
}

/** Every trapped civilian panics inside the market, then leaves through the forced doors. */
export function spawnTrapped(controller: LevelTwoRescue, count: number): number[] {
  const o = controller.outbreak(),
    ids: number[] = [],
    out = snapToClear(controller.world.systems.infected!.nav, { x: -49.6, z: -42.2 });
  for (let i = 0; i < count; i++) {
    const glass = l2.rescue.atGlass[i];
    const id = o.spawnPedestrian(out, { schedule: scheduleAt(out, { x: -44, z: -36 }) }, false);
    const e = controller.world.entities.get(id)!;
    e.civilian!.pauseUntil = Number.MAX_SAFE_INTEGER;
    // Everybody from the market runs as the rescue sends him.
    e.civilian!.ordered = true;
    ids.push(id);
    // Every prepared identity has an authored panic pose behind the glass.
    if (glass) {
      Object.assign(e.transform, { x: glass[0], z: glass[1], yaw: glass[2] });
      controller.world.spatial.set(id, glass[0], glass[1]);
      e.civilian!.story = {
        clip: glassClip(controller, glass[3], i, controller.world.tick),
        start: controller.world.tick - ((i * 23) % 50),
      };
      // Admit the final indoor pose, not the shared street staging point.
      // Search only inside the shop; generic admission can otherwise project
      // a crowded pose through the loading wall or the refrigerator bank.
      const poses: { x: number; z: number }[] = [];
      for (let x = -59.1 + l2.marketShiftX; x <= -52.3 + l2.marketShiftX; x += 0.25)
        for (let z = -46; z <= -38.95; z += 0.25) poses.push({ x, z });
      poses.sort((a, b) => dHypot(a.x - glass[0], a.z - glass[1]) - dHypot(b.x - glass[0], b.z - glass[1]));
      let admitted = false;
      for (const pose of [{ x: glass[0], z: glass[1] }, ...poses]) {
        if (pose.x < -59.1 + l2.marketShiftX || pose.x > -52.3 + l2.marketShiftX || pose.z < -46 || pose.z > -38.95) continue;
        Object.assign(e.transform, pose);
        groundAgent(controller.world, e);
        if (!controller.world.solids.clear(e.transform, e.combat!.radius, id)) continue;
        if (controller.world.solids.admit(e, 'l2.trapped.pose', 0, false)) {
          admitted = true;
          break;
        }
      }
      if (!admitted) controller.world.solids.admit(e, 'l2.trapped.pose', 0, false);
      if (!e.pendingAdmission) controller.world.spatial.set(id, e.transform.x, e.transform.z);
      continue;
    }
    e.hidden = true;
    e.transform.x = -55.6 + l2.marketShiftX + ((i % 5) - 2) * 1.2;
    e.transform.z = -42.2 + ((Math.floor(i / 5) % 6) - 2.5) * 1.1;
    controller.world.spatial.delete(id);
  }
  return ids;
}
