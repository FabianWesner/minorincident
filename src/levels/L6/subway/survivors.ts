import { dropPath } from '../../../sim/steering/route';
/**
 * L6 survivors: the subway nav, the sheltered survivors (shelter, place, seat) and the headlamp. Functions of the
 * LevelSixSubway controller (src/levels/L6/LevelSixSubway.ts).
 */
import { readyCarriedAlly } from '../../../sim/outbreak/Allies';
import { allyState } from '../../../sim/npc/types';
import { Outbreak } from '../../../sim/outbreak/Outbreak';
import { seatAnchor } from '../../../sim/district/seats';
import { l6, l6Entries, l6Doors } from '../data';
import { survivorRoster } from '../../../data/survivorRoster';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { Point } from '../../../sim/npc/types';
import type { L6State } from '../state';
import { dCos, dSin } from '../../../core/deterministicMath';
import type { LevelSixSubway } from '../LevelSixSubway';

/** The courier's floor boundary: door apertures cut into the infected track walls, the sealed east end and the player movement mask. */
export function prepareNav(controller: LevelSixSubway): void {
  const w = controller.w;
  // The courier needs the authored floor boundary for physical/click routes.
  // Applying it to the shared crowd grid changes pursuit and strands the
  // retreat; keep the existing actor domain and its maintenance approaches.
  const nav = w.systems.infected!.nav,
    previousMask = nav.mask;
  // Track-edge walls divide the side passages from the rail corridor. Cut
  // only the six authored door apertures; infected routing and collision
  // still see solid walls everywhere else.
  const infectedWalls = nav.walls.map(wall => ({ ...wall }));
  const apertures = l6Entries.map(entry => ({ x: l6Doors[entry.door].x, south: l6Doors[entry.door].z < l6.tunnel.z }));
  for (let i = infectedWalls.length - 1; i >= 0; i--) {
    const wall = infectedWalls[i];
    if (!(wall as { navOnly?: boolean }).navOnly) continue;
    const south = Math.abs(wall.z - 12.35) < 0.5,
      north = Math.abs(wall.z - 17.65) < 0.5;
    const sideApertures = apertures.filter(a => (south && a.south) || (north && !a.south));
    let segments: [number, number][] = [[wall.x - wall.halfX, wall.x + wall.halfX]];
    for (const aperture of sideApertures) {
      const lo = aperture.x - 1.6,
        hi = aperture.x + 1.6;
      segments = segments.flatMap(([a, b]): [number, number][] => {
        if (hi <= a || lo >= b) return [[a, b]];
        const left: [number, number] = [a, Math.max(a, lo)],
          right: [number, number] = [Math.min(b, hi), b];
        return [left, right].filter(([x0, x1]) => x1 - x0 > 0.2);
      });
    }
    infectedWalls.splice(i, 1, ...segments.map(([a, b]) => ({ ...wall, x: (a + b) / 2, halfX: (b - a) / 2 })));
  }
  // The exit remains open to the courier and escort, while infected cannot enter from beyond the eastern tunnel end.
  infectedWalls.push({ x: l6.tunnel.end, y: 1, z: nav.center.z, halfX: 0.25, halfY: 1, halfZ: nav.ground.depth / 2 });
  w.systems.infected!.setInfectedWalls(infectedWalls);
  const crowdWalls = nav.walls as import('../../../sim/nav/NavGrid').Wall[];
  for (let i = crowdWalls.length - 1; i >= 0; i--) if ((crowdWalls[i] as { navOnly?: boolean }).navOnly) crowdWalls.splice(i, 1);
  nav.rebake();
  // Subway exclusions are axis-aligned rectangles. Index their exact bounds
  // by x so every 20 cm steering sample checks only its neighbouring strips.
  const excluded = new Map<number, { x0: number; x1: number; z0: number; z1: number }[]>();
  for (const d of w.systems.districts!.districts)
    for (const area of d.layout.walkable.excluded) {
      const x0 = Math.min(...area.map(p => p[0])) + d.origin[0],
        x1 = Math.max(...area.map(p => p[0])) + d.origin[0];
      const z0 = Math.min(...area.map(p => p[1])) + d.origin[1],
        z1 = Math.max(...area.map(p => p[1])) + d.origin[1];
      for (let x = Math.floor(x0 / 4); x <= Math.floor(x1 / 4); x++) {
        let bucket = excluded.get(x);
        if (!bucket) excluded.set(x, (bucket = []));
        bucket.push({ x0, x1, z0, z1 });
      }
    }
  const playerMask = (x: number, z: number) => {
    if (previousMask && !previousMask(x, z)) return false;
    for (const area of excluded.get(Math.floor(x / 4)) ?? []) if (x >= area.x0 && x < area.x1 && z >= area.z0 && z < area.z1) return false;
    return true;
  };
  nav.setPlayerMask(playerMask);
  w.systems.player!.locomotion.movementMask = playerMask;
}

/** One shelter survivor (carried or new): routine spot, model, follower state, story clip, bench seat and Marcus's pistol. */
export function shelterSurvivor(
  controller: LevelSixSubway,
  key: string,
  i: number,
  keys: readonly string[],
  all: readonly string[],
  residents: readonly (EntitySnapshot | undefined)[],
  o: Outbreak,
  start: number,
): void {
  const injured = key !== 'rosa' && i > 0 && i % 5 === 0,
    routine =
      key === 'rosa'
        ? 'treat'
        : i === 3 && keys.includes('rosa')
          ? 'talk'
          : i === 0
            ? 'guard'
            : (['sit', 'talk', 'treat', 'rest', 'share'] as const)[(i - 1) % 5];
  const pair = routine === 'treat' ? Math.min(all.length - 1, i + 2) : i;
  const base =
    pair > 0 && pair % 5 === 0
      ? { x: 18 + Math.floor(pair / 10) * 2, z: pair % 10 === 0 ? 8 : 5.6 }
      : { x: -8 + (pair % 8) * 2.3, z: -11 + Math.floor(pair / 8) * 2.5 };
  const at = controller.snap(key === 'rosa' ? { x: 16.9, z: 5.6 } : routine === 'treat' ? { x: base.x - 1.1, z: base.z } : base);
  const previous = survivorRoster.find(s => s.key === key);
  const model =
    i === 0
      ? 'npc.marcus.aftermath'
      : (previous?.model ??
        (injured
          ? 'npc.shelter-survivor.bandaged'
          : routine === 'rest'
            ? 'npc.shelter-survivor.lying'
            : routine === 'sit'
              ? 'npc.shelter-survivor.sitting'
              : i % 2
                ? 'npc.civilian-man-b.aftermath'
                : 'npc.civilian-woman-b.aftermath'));
  const resident = residents[i];
  const e = placeSurvivor(controller, resident, at, model, routine, i, o, start);
  const id = e.id;
  e.health = { current: 60, max: 60 };
  e.civilian!.survivor = { key, mode: 'follow', slot: i, leader: 0, cover: false, waitAt: 0, foundAt: start };
  e.civilian!.story = {
    clip:
      routine === 'sit'
        ? 'npc-sit'
        : routine === 'rest'
          ? 'death-side'
          : routine === 'talk'
            ? 'npc-gesture'
            : routine === 'treat'
              ? 'npc-cower'
              : routine === 'share'
                ? 'npc-give'
                : 'npc-look-around',
    start: start - i * 13,
    ...(i === 0 ? { prop: 'pistol' as const } : {}),
  };
  if (resident) {
    e.health = { current: resident.health.max, max: resident.health.max };
    e.appearance = structuredClone(resident.appearance);
  }
  if (resident) readyCarriedAlly(e, start);
  if (e.civilian!.story?.clip === 'npc-sit') seatSurvivor(controller, e, i, start);
  if (i === 0) {
    e.civilian!.ally = allyState('officer', at, true);
    e.civilian!.ally.gun = { damage: 20, shotS: 0.5, rangeM: 16, nearM: 16, hitNear: 0.5, hitFar: 0.5 };
    e.civilian!.ally.weapon = 'pistol';
  }
  controller.s.survivors.push({
    key,
    id,
    injured,
    routine,
    status: 'shelter',
    straggler: false,
    collected: false,
    rejoined: false,
    hold: 0,
  });
}

/** A carried resident keeps identity, appearance and health in the furnished shelter; otherwise a new pedestrian spawns. */
export function placeSurvivor(
  controller: LevelSixSubway,
  resident: EntitySnapshot | undefined,
  at: Point,
  model: string,
  routine: L6State['survivors'][number]['routine'],
  i: number,
  o: Outbreak,
  start: number,
): EntitySnapshot {
  const w = controller.w;
  let e: EntitySnapshot;
  if (resident) {
    e = structuredClone(resident);
    // Carry identity, appearance and health into the newly furnished
    // shelter; the L5 crowd's track positions and idle orders end here.
    Object.assign(e.transform, at, { y: 1.3 });
    e.civilian!.floorY = 0.6;
    e.civilian!.pauseUntil = 0;
    e.civilian!.knockedUntil = 0;
    e.civilian!.until = 0;
    e.civilian!.entered = start;
    e.civilian!.state = 'calm';
    dropPath(e.civilian!);
    e.civilian!.schedule = [
      {
        activity: routine === 'talk' ? 'chat' : routine === 'sit' ? 'sit' : 'look',
        anchor: `l6/${routine}`,
        target: at,
        facing: { x: at.x + (i % 2 ? -3 : 3), z: at.z },
        ticks: 60 * 60 * 10,
      },
    ];
    e.civilian!.scheduleStep = 0;
    e.civilian!.activityUntil = start + 60 * 60 * 10;
    e.civilian!.activityStarted = start - 60;
    if (e.combat) {
      e.combat.staggerUntil = 0;
      e.combat.attacking = false;
      delete e.combat.reaction;
    }
    w.entities.replace(e);
    w.spatial.set(e.id, e.transform.x, e.transform.z);
  } else {
    const spawned = o.spawnPedestrian(at, {
      model,
      role: 'cashier',
      yaw: i % 2 ? Math.PI : 0,
      walkSpeed: l6.follow.speed,
      schedule: [
        {
          activity: routine === 'talk' ? 'chat' : routine === 'sit' ? 'sit' : 'look',
          anchor: `l6/${routine}`,
          target: at,
          facing: { x: at.x + (i % 2 ? -3 : 3), z: at.z },
          ticks: 60 * 60 * 10,
        },
      ],
    });
    e = w.entities.get(spawned)!;
  }
  return e;
}

/** A sitting survivor takes the next bench seat of the shelter. */
export function seatSurvivor(controller: LevelSixSubway, e: EntitySnapshot, i: number, start: number): void {
  const w = controller.w;
  const district = w.systems.districts!.districts[0],
    bench = district.layout.placements.filter(p => p.assetId === 'prop.bench')[Math.floor((i - 1) / 5)];
  const seat = bench && seatAnchor(bench.assetId, bench.position, bench.yaw, bench.scale, { x: district.origin[0], z: district.origin[1] });
  if (seat) {
    const front = { x: dCos(bench.yaw), z: -dSin(bench.yaw) },
      target = controller.snap({ x: seat.x + front.x * 0.9, z: seat.z + front.z * 0.9 });
    Object.assign(e.transform, { ...target, y: 1.3, yaw: bench.yaw });
    w.spatial.set(e.id, target.x, target.z);
    e.civilian!.schedule = [
      {
        activity: 'sit',
        anchor: 'l6/sit',
        target,
        seat,
        seatLift: seat.lift,
        seatProp: `${district.id}/${bench.id}`,
        facing: { x: seat.x + front.x * 3, z: seat.z + front.z * 3 },
        ticks: 60 * 60 * 10,
      },
    ];
    e.civilian!.scheduleStep = 0;
    e.civilian!.activityUntil = start + 60 * 60 * 10;
    e.civilian!.activityStarted = start - 60;
  }
}

/** The headlamp pickup on the shelter floor (fixed for the companion, no prompt). */
export function spawnHeadlamp(controller: LevelSixSubway): void {
  const w = controller.w;
  const lampId = w.systems.interactables!.spawn('switch', { x: 1.5, z: -2 }, { radius: 2, holdTime: 0.3, label: 'Pick up headlamp' });
  const lamp = w.entities.get(lampId)!;
  lamp.archetype = 'pickup.headlamp';
  lamp.transform.y = 0.9;
  lamp.pickup = { kind: 'item', item: 'headlamp', radius: 1.5, collected: false };
  // Keep the authored pickup fixed for the companion, without an E/hold prompt.
  lamp.interactable!.enabled = false;
}
