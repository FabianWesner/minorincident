/**
 * The L8 elephant's long body against static solids (g-l8-elephant; pre-deploy QA P3-7: "Elephant clips its head into the
 * parked PARCEL truck and stands across the yard railing"). The shared contact body is one 1.2 m circle round its belly, but
 * the drawn amb.elephant reaches 2.41 m forward (trunk) and 1.84 m back (rump and rear feet), so a circle at a wall left the
 * trunk 1.2 m inside the truck and the rear feet over the log barrier. These probes follow the model bounds (+X forward,
 * x -1.84..+2.41 m, half-width about 1.0 m). Contacts with bodies keep the shared spine rule (animalSpine).
 */
import { dCos, dHypot, dSin } from '../../../core/deterministicMath';
import { TickSlot } from '../../../core/SimPhase';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../../sim/world/types';

/** Extra footprint probes beyond the shared belly circle: forward offset along the spine (m) and radius (m). */
export const elephantProbes: readonly { readonly along: number; readonly radius: number }[] = [
  { along: -0.95, radius: 0.9 }, // rump and rear feet (to -1.85 m)
  { along: 0.9, radius: 0.95 }, // shoulders and front feet (to 1.85 m)
  { along: 1.55, radius: 0.65 }, // head and ears (to 2.2 m)
  { along: 2.15, radius: 0.28 }, // trunk tip (to 2.43 m)
];
/** Largest spine correction per tick (m): the charge step at 15 m/s, so a 2 m correction takes 8 ticks (0.13 s). */
export const elephantMaxCorrection = 0.25;
/** Forward reach of the drawn elephant from its body origin (trunk tip, m). */
export const elephantFrontReach = 2.43;

/** World positions of the probes at a pose (the yaw convention of the shared spine: forward = (cos, -sin)). */
export function elephantProbePoints(e: EntitySnapshot): { x: number; y: number; z: number; radius: number }[] {
  const fx = dCos(e.transform.yaw),
    fz = -dSin(e.transform.yaw);
  return elephantProbes.map(p => ({ x: e.transform.x + fx * p.along, y: e.transform.y, z: e.transform.z + fz * p.along, radius: p.radius }));
}

/** How far the whole drawn body may travel along `direction` before any probe reaches a static solid. */
export function sweepElephant(w: SimWorld, e: EntitySnapshot, direction: { x: number; z: number }, distance: number): number {
  for (const p of elephantProbePoints(e)) distance = Math.min(distance, w.solids.sweepStatics(p, p.radius, e, direction, distance));
  return Math.max(0, distance);
}

/** Slides a live elephant along its spine until the head, trunk and rump probes are clear of static solids; returns the
 * correction (m). Each probe is swept out from the belly (always the shared contact body) along the spine, so a trunk that
 * poked through a thin railing is pulled back, never pushed out on the far side. Wedged lengthwise between two solids the
 * free space is split. The contact commit that follows still validates the belly circle against bodies. */
export function keepElephantClear(w: SimWorld, e: EntitySnapshot): number {
  const fx = dCos(e.transform.yaw),
    fz = -dSin(e.transform.yaw);
  const ahead = spineRoom(w, e, fx, fz, 1),
    behind = spineRoom(w, e, fx, fz, -1);
  // Room to move forward is `ahead`, backward `behind`; a negative side is a probe inside a solid. A body that fits slides
  // the least distance that clears both ends; one wedged lengthwise between two solids splits the shortfall.
  const wanted = ahead + behind < 0 ? (ahead - behind) / 2 : Math.min(ahead, Math.max(-behind, 0));
  // A large correction (a yaw snap swinging the trunk into a wall) is spread over a few ticks instead of one visible pop.
  const shift = Math.max(-elephantMaxCorrection, Math.min(elephantMaxCorrection, wanted));
  if (!shift) return 0;
  e.transform.x += fx * shift;
  e.transform.z += fz * shift;
  w.solids.wrote(e, 'l8.elephant-body');
  w.spatial.set(e.id, e.transform.x, e.transform.z);
  return Math.abs(shift);
}
/** Free room (m, negative = overlap) beyond the probes on one end of the spine, swept out from the belly; capped at 2 m. */
function spineRoom(w: SimWorld, e: EntitySnapshot, fx: number, fz: number, sign: 1 | -1): number {
  const at = { x: e.transform.x, y: e.transform.y, z: e.transform.z };
  let room = spineSlack;
  for (const p of elephantProbes) {
    if (Math.sign(p.along) !== sign) continue;
    const reach = Math.abs(p.along);
    room = Math.min(room, w.solids.sweepStatics(at, p.radius, e, { x: fx * sign, z: fz * sign }, reach + spineSlack) - reach);
  }
  return room;
}
const spineSlack = 2;

/** The elephant arena's live, visible animals (healthy or turned) are kept clear every tick after facing, before the
 * contact commit (facing swings the trunk and is part of the footprint). */
export function installElephantBody(w: SimWorld, elephantIds: () => readonly number[]): () => void {
  const press: Press = { x: 0, z: 0, since: 0, over: false };
  return w.events.on(
    'sim.tick',
    () => {
      for (const id of elephantIds()) {
        const e = w.entities.get(id);
        if (e?.infected && e.health.current <= 0 && !e.hidden) goRound(w, e, press);
        if (!e || e.health.current <= 0 || e.hidden || e.corpse || e.attachedTo !== undefined || e.transform.y > 2) continue;
        keepElephantClear(w, e);
      }
    },
    TickSlot.longBodyFootprint,
  );
}

/** The dead bull is as high as her eyes. He stays lying, and everybody on foot goes round him: whoever gets into his body is
 * moved out of it at a walk, and along him towards his nearer end, so nobody is held at his flank. */
function goRound(w: SimWorld, bull: EntitySnapshot, press: Press): void {
  const fx = dCos(bull.transform.yaw),
    fz = -dSin(bull.transform.yaw);
  for (const id of w.spatial.query({ x: bull.transform.x, z: bull.transform.z, r: lying.half + lying.radius })) {
    const e = w.entities.get(id);
    if (!e || id === bull.id || e.hidden || e.passengerOf !== undefined || e.health.current <= 0) continue;
    if (!e.infected && !e.civilian && id !== 1) continue;
    if (Math.abs(e.transform.y - bull.transform.y) > 2 || e.infected?.specialAttack) continue;
    const dx = e.transform.x - bull.transform.x,
      dz = e.transform.z - bull.transform.z,
      along = dx * fx + dz * fz,
      across = dz * fx - dx * fz,
      near = Math.max(-lying.half, Math.min(lying.half, along)),
      off = dHypot(along - near, across),
      deep = lying.radius - off;
    if (deep <= 0) {
      if (id === 1) press.over = false;
      continue;
    }
    if (id === 1 && letsHerOver(w, bull, e, press)) continue;
    const step = Math.min(deep, lying.step),
      out = off > 1e-3 ? { a: (along - near) / off, c: across / off } : { a: 0, c: 1 },
      slide = Math.abs(along) < lying.half ? (along < 0 ? -1 : 1) * lying.step * 0.5 : 0,
      a = out.a * step + slide,
      c = out.c * step,
      at = { x: e.transform.x + a * fx - c * fz, y: e.transform.y, z: e.transform.z + a * fz + c * fx };
    if (!w.solids.clear(at, e.combat?.radius ?? 0.3, e.id, false)) continue;
    e.transform.x = at.x;
    e.transform.z = at.z;
    w.solids.wrote(e, 'l8.dead-bull');
    w.spatial.set(id, at.x, at.z);
  }
}
/** How long she has pushed against him without getting on, and whether she is on her way across. */
interface Press {
  x: number;
  z: number;
  since: number;
  over: boolean;
}
/** Dead between a wall and a barrier he shuts her in (seed 8: seven of eight directions did not move her). Whoever pushes on there
 * for most of a second gets across him; where there is a way round, she has to take it. */
function letsHerOver(w: SimWorld, bull: EntitySnapshot, her: EntitySnapshot, press: Press): boolean {
  if (press.over) return true;
  const { x, z } = her.transform,
    { move } = w.inputFrame;
  if (dHypot(move.x, move.z) < 0.1 || dHypot(x - press.x, z - press.z) > 0.3 || w.tick < press.since) {
    Object.assign(press, { x, z, since: w.tick });
    return false;
  }
  if (w.tick - press.since < 45) return false;
  press.since = w.tick;
  return (press.over = shutIn(w, bull, her));
}
/** Going round him from where she stands she comes to a solid on either hand before she is half round. */
function shutIn(w: SimWorld, bull: EntitySnapshot, her: EntitySnapshot): boolean {
  const { x, z, yaw } = bull.transform,
    off = lying.radius + 0.15,
    round = Array.from({ length: 24 }, (_, i) => {
      const angle = (i * Math.PI) / 12,
        along = dCos(angle) * off + (i < 6 || i > 18 ? lying.half : i > 6 && i < 18 ? -lying.half : 0),
        across = dSin(angle) * off;
      return { x: x + along * dCos(yaw) + across * dSin(yaw), y: her.transform.y, z: z - along * dSin(yaw) + across * dCos(yaw) };
    }),
    near = (p: { x: number; z: number }) => dHypot(p.x - her.transform.x, p.z - her.transform.z),
    from = round.reduce((best, p, i) => (near(p) < near(round[best]) ? i : best), 0),
    open = (hand: 1 | -1) => {
      let n = 1;
      while (n < 24 && w.solids.clear(round[(from + hand * n + 24) % 24], 0.45, her.id, false)) n++;
      return n - 1;
    };
  return open(1) + open(-1) < 12;
}
const lying = { half: 1.5, radius: 1.5, step: 0.09 };
/** The same body as discs along his spine, for whoever plans a way round him with `clearance` about its own middle. */
export function lyingDiscs({ transform: { x, z, yaw } }: EntitySnapshot, clearance: number): { x: number; z: number; radius: number }[] {
  return [-1, 0, 1].map(k => ({ x: x + dCos(yaw) * k * lying.half, z: z - dSin(yaw) * k * lying.half, radius: lying.radius - clearance }));
}
