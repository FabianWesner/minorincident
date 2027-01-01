import { dAtan2, dCos, dHypot, dSin } from '../../core/deterministicMath';
import { bicycleGeometry } from '../../data/bicycleGeometry';
import { survivor } from '../../data/survivor';
import { boxContact, type Contact, type SolidBox } from '../world/SolidGeometry';
import type { EntitySnapshot } from '../world/types';
import { propFootprint, type PushProp } from './PropSystem';

/** What the courier leans on at the moment (`PropSystem.pushed`); drawing only, the simulation never reads it back. */
export interface CourierPush {
  item: PushProp;
  /** From her into the thing, along the ground. */
  nx: number;
  nz: number;
  since: number;
  tick: number;
}
/** As close as this she has her hands on it. */
const reachM = 0.12;
/** Brushing past a thing under a flatter angle than this neither slows her down nor takes it along. */
const grazing = 0.55;
/** From here on she pushes with all her weight. */
const square = 0.9;
/** Share of her running speed at which she can move something: what is light at any pace, a bicycle a little slower, a big crate at a crawl. */
const pushPace = ({ mass, metadata }: PushProp): number => (mass < 15 ? 1 : metadata.class === 'light' ? 0.8 : Math.min(0.55, 12 / mass));
/** How much a thing turns off when she is not behind its middle: 1 as if it hung free, 0 not at all. */
const turns = 0.7;
/** Ticks until she knocks the same thing again: meanwhile she can press on past it. */
const knockTicks = 45;
/** How it goes when she runs into it: more to the side than ahead (m/s), and tipping over (rad/s). */
const knock = { ahead: 1.7, aside: 3, up: 0.6, tips: 4.5 };

/** What a bicycle runs into: thrown off to the side the more the faster it goes (m/s per m/s), and what that costs the rider.
 * Lighter than this (kg) it goes without a stop. */
const ram = { aside: 0.75, least: 2.6, ahead: 0.6, up: 1.4, tips: 3, lightKg: 15, keeps: 0.7, radius: 0.45 };
/** The front wheel, from her middle: its round end reaches just past the frame's own nose. */
const noseM = bicycleGeometry.maxX + bicycleGeometry.mountOffset - ram.radius + 0.06;
/** Ticks for which the frame is not held up by what it has just thrown aside. */
const rammedTicks = 24;

/** The thing where it stands on the ground, turned as it is; lying, by the room it takes there. */
export function standingBox(item: PushProp): SolidBox & { y: number; halfY: number } {
  const {
    pose: { p, q },
    half: [halfX, halfY, halfZ],
    center: [cx, cy, cz],
  } = item;
  if (1 - 2 * (q[0] * q[0] + q[2] * q[2]) < 0.9) return { ...propFootprint(item), yaw: 0 };
  const yaw = dAtan2(2 * (q[0] * q[2] + q[1] * q[3]), 1 - 2 * (q[1] * q[1] + q[2] * q[2])),
    c = dCos(yaw),
    s = dSin(yaw);
  return { x: p[0] + cx * c + cz * s, y: p[1] + cy, z: p[2] - cx * s + cz * c, halfX, halfY, halfZ, yaw };
}

/**
 * The courier against something that stands loose. She has to touch it and press against it. What she could kick, she knocks
 * over and out of her way. Anything bigger goes the way its side faces, not the way she runs, and turns off when she is not
 * behind its middle. So nothing travels along at her side. Returns the share of her speed that is left, or nothing if she
 * does not press against it.
 */
export function pushLoose(courier: EntitySnapshot, item: PushProp, mx: number, mz: number, tick: number, contact: Contact): { scale: number; nx: number; nz: number } | undefined {
  const { transform: t } = courier,
    box = standingBox(item);
  if (t.y - survivor.height / 2 > box.y + box.halfY - 0.1 || t.y + survivor.height / 2 < box.y - box.halfY) return undefined;
  const { depth, nx, nz } = boxContact(box, t.x, t.z, survivor.radius + reachM, contact),
    pressing = -(mx * nx + mz * nz);
  if (depth <= 0 || pressing < grazing) return undefined;
  const { body, mass } = item,
    pace = pushPace(item),
    v = body.linvel(),
    since = tick - (item.knockedAt ?? -knockTicks);
  if (item.metadata.kickable && (since < 0 || since >= knockTicks)) {
    item.knockedAt = tick;
    const off = (box.z - t.z) * mx - (box.x - t.x) * mz,
      side = (Math.abs(off) > 0.05 ? off : item.entityId % 2 ? 1 : -1) > 0 ? 1 : -1,
      x = mx * knock.ahead - mz * side * knock.aside,
      z = mz * knock.ahead + mx * side * knock.aside,
      speed = dHypot(x, z);
    body.setLinvel({ x, y: Math.max(v.y, knock.up), z }, true);
    body.setAngvel({ x: (z / speed) * knock.tips, y: 0, z: (-x / speed) * knock.tips }, true);
    return { scale: 1, nx: -nx, nz: -nz };
  }
  const impulse = mass * Math.max(0, pace * survivor.speed * pressing + v.x * nx + v.z * nz),
    middle = body.worldCom(),
    hands = {
      x: middle.x + turns * (t.x - nx * survivor.radius - middle.x),
      y: middle.y,
      z: middle.z + turns * (t.z - nz * survivor.radius - middle.z),
    };
  body.applyImpulseAtPoint({ x: -nx * impulse, y: 0, z: -nz * impulse }, hands, true);
  const weight = Math.min(1, (pressing - grazing) / (square - grazing));
  return { scale: 1 - weight * (1 - pace), nx: -nx, nz: -nz };
}

/** A ridden bicycle against something that stands loose: it is thrown out of the way to the side it stands on. `speed` along
 * (dx, dz), the way the bicycle goes. Returns the share of the speed that is left, or nothing if it does not touch. */
function ramLoose(at: { x: number; y: number; z: number }, item: PushProp, dx: number, dz: number, speed: number, tick: number, contact: Contact): number | undefined {
  const box = standingBox(item);
  if (at.y - survivor.height / 2 > box.y + box.halfY - 0.1 || at.y + survivor.height / 2 < box.y - box.halfY) return undefined;
  const { depth, nx, nz } = boxContact(box, at.x + dx * noseM, at.z + dz * noseM, ram.radius + reachM, contact);
  if (depth <= 0 || -(dx * nx + dz * nz) < 0.2) return undefined;
  const kept = item.mass < ram.lightKg ? 1 : ram.keeps;
  if (item.knockedAt !== undefined && tick - item.knockedAt < rammedTicks && tick >= item.knockedAt) return kept;
  item.knockedAt = tick;
  const off = dx * (box.z - at.z) - dz * (box.x - at.x),
    side = off < 0 ? -1 : 1,
    away = Math.max(ram.least, speed * ram.aside),
    x = dx * speed * ram.ahead - dz * side * away,
    z = dz * speed * ram.ahead + dx * side * away,
    all = dHypot(x, z);
  item.body.setLinvel({ x, y: ram.up, z }, true);
  item.body.setAngvel({ x: (z / all) * ram.tips, y: side * ram.tips, z: (-x / all) * ram.tips }, true);
  return kept;
}

/** A ridden bicycle throws everything aside that is not heavy. What is left of its speed. */
export function ramAll(
  at: EntitySnapshot['transform'],
  items: readonly PushProp[],
  { heading, speed }: { heading: number; speed: number },
  tick: number,
  contact: Contact,
): number {
  const ahead = Math.sign(speed);
  let kept = 1;
  if (!ahead) return kept;
  for (const item of items) {
    const { p } = item.pose;
    if (item.fixed || item.braced || item.metadata.class === 'heavy' || !item.body.isEnabled()) continue;
    if (dHypot(p[0] - at.x, p[2] - at.z) >= item.radius + 1.6) continue;
    kept = Math.min(kept, ramLoose(at, item, ahead * dCos(heading), ahead * dSin(heading), Math.abs(speed), tick, contact) ?? 1);
  }
  return kept;
}
/** Whether a bicycle has just thrown this aside: the frame goes on through what is already on its way. */
export function rammed(items: readonly PushProp[], collider: { handle: number }, tick: number): boolean {
  const since = tick - (items.find(i => i.collider.handle === collider.handle)?.knockedAt ?? -rammedTicks);
  return since >= 0 && since < rammedTicks;
}
