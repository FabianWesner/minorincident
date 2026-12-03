import type { SimWorld } from '../../sim/root/SimWorld';
import { finale } from './data/finale';
import type { EntitySnapshot } from '../../sim/world/types';
import { dHypot, dCos, dSin, dAtan2 } from '../../core/deterministicMath';

type Point = { x: number; z: number };
/** Named survivors stand a little apart, on the open apron in front of her. */
const slots = { mia: [4.2, 2.2], rosa: [5.4, -0.6], dale: [6.2, 2.8], okafor: [3.6, 4.2] } as const;
/** The courier sits on the dispersal platform steps at sunrise, the corgi's head on her knee.
 * Everything is relative to her seat at the stair foot, which faces east (+x, the sunrise and the open apron). */
export const l10Closing = {
  /** Root lift for the sit clip, so the pelvis rests on the lowest tread. */
  seatY: 0.22,
  /** Sim heading of the seated courier: down the stair, east towards the apron and the sunrise. */
  seatYaw: 0,
  seat(world: SimWorld): Point | undefined {
    // The platform stair comes from the finale prop layout (its anchors are not mission anchors): origin = console prop,
    // two metres west of the console's operator anchor.
    const anchors = world.systems.missions?.def.anchors,
      console = anchors?.['cure-console'];
    if (!console) return undefined;
    const origin = anchors['dispersal-origin'] ?? { x: console.x - finale.console.operator[0] * 2, z: console.z },
      [fx, fz] = finale.platformStair.at;
    return { x: origin.x + fx - 0.1, z: origin.z + fz };
  },
  /** The corgi sits against her right shin, turned to her, chin at knee height. */
  corgi(seat: Point): { x: number; z: number; yaw: number } {
    return { x: seat.x + 0.75, z: seat.z + 0.85, yaw: Math.PI * 0.8 };
  },
  /** A low three-quarter view from the apron, sun behind the camera's left shoulder. */
  camera(
    console: Point,
    aspect: number,
    seat: Point = { x: console.x - 1.7, z: console.z - 6 },
  ): { position: [number, number, number]; target: [number, number, number] } {
    const fit = Math.max(1, 16 / 9 / aspect),
      target: [number, number, number] = [seat.x + 1.6, 0.9, seat.z + 1.2];
    return { position: [target[0] + 7.5 * fit, 3.6 + 1.4 * fit, target[2] + 6.5 * fit], target };
  },
  /** Mega Alpha body, which the closing group must never stand in. */
  megaBody(world: SimWorld): Point | undefined {
    const id = world.systems.megaPursuit?.state.id,
      e = id ? world.entities.get(id) : undefined;
    return e && e.health.current <= 0 ? e.transform : undefined;
  },
};
/** The closing shot gathers the cured near her, clear of the battle's bodies. */
export function l10ClosingPose(world: SimWorld, e: EntitySnapshot, nearbyIds?: readonly number[]): EntitySnapshot['transform'] | undefined {
  const mission = world.systems.missions,
    state = mission?.state;
  if (world.scenario !== 'L10' || !state?.epilogue || state.counters['epilogue-ticks'] < 45 * 60 || e.health.current <= 0 || e.infected)
    return;
  const key = e.civilian?.survivor?.key,
    sam = e.id === state.actors['hangar-sam'] || e.civilian?.model?.startsWith('npc.sam');
  const seat = l10Closing.seat(world),
    console = mission!.def.anchors['cure-console'];
  let slot: readonly number[] | undefined = (key && slots[key as keyof typeof slots]) || (sam ? [3, -1.8] : undefined);
  if (
    !slot &&
    console &&
    seat &&
    state.cureFront?.affectedIds.includes(e.id) &&
    dHypot(e.transform.x - console.x, e.transform.z - console.z) < 22
  ) {
    const nearby = nearbyIds ?? closingNearby(world, state.cureFront.affectedIds, console);
    const index = nearby.indexOf(e.id);
    if (index < 0 || index >= 12) return;
    // A loose arc on the apron, facing her; no grid.
    const angle = -1.75 + (index % 6) * 0.3 + (index >= 6 ? 0.15 : 0),
      radius = 6.5 + (index >= 6 ? 3 : 0) + (index % 2) * 0.8;
    slot = [dCos(angle) * radius, dSin(angle) * radius];
  }
  if (!slot || !seat) return;
  let x = seat.x + slot[0],
    z = seat.z + slot[1];
  const mega = l10Closing.megaBody(world);
  if (mega) {
    // Keep the closing group out of the Mega's body.
    const dx = x - mega.x,
      dz = z - mega.z,
      d = dHypot(dx, dz);
    if (d < 4.5) {
      const s = d > 0.01 ? 4.5 / d : 1;
      x = mega.x + (d > 0.01 ? dx : 1) * s;
      z = mega.z + (d > 0.01 ? dz : 0) * s;
    }
  }
  return { ...e.transform, x, y: 0.7, z, yaw: -dAtan2(seat.z - z, seat.x - x) };
}

function closingNearby(world: SimWorld, ids: readonly number[], console: Point): number[] {
  return ids.filter(id => {
    const person = world.entities.get(id);
    return !!person?.civilian && !person.civilian.pet && person.health.current > 0 &&
      dHypot(person.transform.x - console.x, person.transform.z - console.z) < 22;
  });
}

/** Prepare only actors who can occupy a closing slot, sharing the nearby-cast search across the frame. */
export function l10ClosingPoses(world: SimWorld): Map<number, EntitySnapshot['transform']> {
  const poses = new Map<number, EntitySnapshot['transform']>();
  const mission = world.systems.missions, state = mission?.state, console = mission?.def.anchors['cure-console'];
  if (world.scenario !== 'L10' || !state?.epilogue || state.counters['epilogue-ticks'] < 45 * 60 || !console) return poses;
  const nearby = closingNearby(world, state.cureFront?.affectedIds ?? [], console);
  const candidates = new Set(nearby.slice(0, 12));
  for (const entity of world.entities.iterate()) {
    const key = entity.civilian?.survivor?.key;
    if ((key && key in slots) || entity.id === state.actors['hangar-sam'] || entity.civilian?.model?.startsWith('npc.sam'))
      candidates.add(entity.id);
  }
  for (const id of candidates) {
    const entity = world.entities.get(id), pose = entity && l10ClosingPose(world, entity, nearby);
    if (pose) poses.set(id, pose);
  }
  return poses;
}
