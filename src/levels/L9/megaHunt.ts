import { dAtan2, dCos, dHypot, dSin } from '../../core/deterministicMath';
import { lerp } from '../../core/maths';
import { findClear } from '../../core/findClear';
import type { Point } from '../../sim/npc/types';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import { l9Course } from './data';

/** How the Mega gets from the road behind the APC onto its roof. It never runs faster than `stepM` in a tick before it leaps. */
const hunt = { fromX: l9Course.bridge.x - 30, outM: [56, 64, 72, 80], nearM: 28, stepM: 0.95, backM: 0.4 };
/** The leap onto the roof: this many ticks, from so many metres behind. */
const leap = { ticks: 24, fromM: 10 };
/** The Mega's place over the APC's: its soles, 0.7 m lower, stand on the cab. */
const roofM = { up: 1.9, ahead: 1.4 };
export const megaLandingTick = (approachTicks: number) => Math.max(60, approachTicks - 30);

export interface MegaHuntState {
  /** Where the Mega was, seen from the APC, as the scripted run-up began. */
  megaChaseFrom?: Point;
}

export const wrapAngle = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
/** How far it turns aside for a wall or a wreck, and how far ahead it looks for one. */
const aside = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4, 1.75, -1.75];
const lookM = [0, 0.8, 1.6];
/** How far it turns round in a tick. */
const turnRad = 0.12;
const free = (w: SimWorld, mega: EntitySnapshot, { x, z }: Point) =>
  !w.solids.staticContacts({ x, y: 0.7, z }, mega.combat!.radius, mega.id).length;
/** One tick on its way to `to`: no longer a step than it can run, round what stands in its way, and it looks where it goes.
 * With `roundBodies` also round whoever stands there. */
export function megaStep(w: SimWorld, mega: EntitySnapshot, to: Point, roundBodies = false): Point & { yaw: number } {
  const { x, z, yaw } = mega.transform,
    away = dHypot(to.x - x, to.z - z),
    step = Math.min(hunt.stepM, away);
  if (away < 1e-3) return { x, z, yaw };
  const heading = dAtan2(to.z - z, to.x - x);
  for (const turn of aside) {
    const dx = dCos(heading + turn),
      dz = dSin(heading + turn);
    const open = lookM.every(m => free(w, mega, { x: x + dx * (step + m), z: z + dz * (step + m) })),
      next = { x: x + dx * step, y: 0.7, z: z + dz * step };
    if (open && (!roundBodies || w.solids.clear(next, mega.combat!.radius, mega.id))) return { x: next.x, z: next.z, yaw: yaw + clamp(wrapAngle(-heading - turn - yaw), -turnRad, turnRad) };
  }
  return { x, z, yaw };
}
/** Where it comes into being: at `to`, or beside it where there is room for it. */
export const megaPlace = (w: SimWorld, mega: EntitySnapshot, to: Point): Point =>
  findClear(to, { from: 0, to: 6, step: 0.5, rays: 12 }, q => free(w, mega, q)) ?? to;

export const show = (w: SimWorld, mega: EntitySnapshot, pose: { x: number; y: number; z: number }, yaw: number): void => {
  mega.hidden = false;
  mega.infected!.hidden = false;
  Object.assign(mega.transform, { ...pose, yaw });
  w.spatial.set(mega.id, mega.transform.x, mega.transform.z);
};
export const roofOf = ({ transform: t }: EntitySnapshot) => ({
  x: t.x + dCos(t.yaw) * roofM.ahead,
  y: t.y + roofM.up,
  z: t.z - dSin(t.yaw) * roofM.ahead,
});

/** On her last metres to the bridge it is already on the road behind her: it sets out where she does not see it, and falls back
 * out of sight when she turns round. */
export function megaFollows(w: SimWorld, car: EntitySnapshot, mega: EntitySnapshot, gateOpen: boolean): void {
  const p = car.transform,
    { director } = w.systems.infected!,
    { bridge } = l9Course;
  const comes = gateOpen && p.x >= hunt.fromX && dCos(p.yaw) > 0.5 && Math.abs(p.z) < bridge.halfZ * 2;
  const unseen = (at: Point) => director.unwatched(at, w.systems.districts?.groundHeight(at.x, at.z) ?? 0, 4);
  if (mega.hidden) {
    if (!comes) return;
    const z = clamp(p.z, -bridge.halfZ / 2, bridge.halfZ / 2),
      out = hunt.outM.map(m => ({ x: p.x - m, z })).find(unseen);
    if (!out) return;
    mega.infected!.state = 'chase';
    mega.contactExempt = car.id;
    mega.combat!.damageMultiplier = 0;
    show(w, mega, { ...out, y: 0.7 }, 0);
    return;
  }
  const at = mega.transform;
  if (!comes && unseen(at)) {
    mega.hidden = true;
    mega.infected!.hidden = true;
    w.spatial.delete(mega.id);
    return;
  }
  const to = megaStep(w, mega, comes ? { x: Math.max(at.x, p.x - hunt.nearM), z: p.z } : { x: at.x - hunt.backM, z: at.z });
  show(w, mega, { x: to.x, y: 0.7, z: to.z }, to.yaw);
}

/** The scripted run-up to the break: it closes in along the deck and leaps the last metres onto the roof. */
export function megaCharge(
  w: SimWorld,
  s: MegaHuntState,
  car: EntitySnapshot,
  mega: EntitySnapshot,
  { t, approachTicks }: { t: number; approachTicks: number },
  inFrame: (at: { x: number; y: number; z: number }, height: number) => boolean,
): void {
  const p = car.transform,
    c = dCos(p.yaw),
    sn = dSin(p.yaw),
    behind = (gap: number) => ({ x: p.x - c * gap, z: p.z + sn * gap });
  if (!s.megaChaseFrom) {
    let from: Point = mega.transform;
    if (mega.hidden) {
      // She stood right before the bridge: it appears out of the picture.
      let gap = 12;
      while (gap < 80 && inFrame({ ...behind(gap), y: 0 }, 4)) gap += 2;
      from = behind(gap);
    }
    s.megaChaseFrom = { x: from.x - p.x, z: from.z - p.z };
  }
  const { megaChaseFrom: from } = s,
    leapAt = megaLandingTick(approachTicks) - leap.ticks,
    edge = behind(leap.fromM),
    floor = p.y - 0.35;
  if (t < leapAt) {
    const f = t / Math.max(1, leapAt),
      to = { x: lerp(p.x + from.x, edge.x, f), z: lerp(p.z + from.z, edge.z, f) },
      // Round whoever is in its way: pushed off a body it would jerk.
      { x, z } = mega.hidden ? to : megaStep(w, mega, to, true);
    show(w, mega, { x, y: floor, z }, p.yaw);
    return;
  }
  const f = (t - leapAt) / leap.ticks,
    roof = roofOf(car);
  show(w, mega, { x: lerp(edge.x, roof.x, f), y: lerp(floor, roof.y, f) + dSin(Math.PI * f) * 2.5, z: lerp(edge.z, roof.z, f) }, p.yaw);
}
