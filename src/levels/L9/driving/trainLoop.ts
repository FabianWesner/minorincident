/**
 * l9-train (PO 2026-12-17: "There are tracks alongside. It's best to have a train going in a circle. A burning train. A burning,
 * wrecked train that just keeps going in a circle. I can't stop it, I can't do anything about it. But if I get in its way, it will run
 * me over and shove me aside, and do heavy damage to my car."): the closed rail loop and the train's pose as a pure function of the
 * sim tick. Shared by the sim (collisions, warnings), the views (track, train, fire, signals) and the bots.
 *
 * The loop is a rounded rectangle in the open fields between the three lanes. Both legs run north-south and cross every route
 * (and detour) square-on on a straight; the long edges run alongside the road (south) and the countryside lane (north).
 */
import { crossing } from '../../../content/districts/crossing';
import { dCos, dSin, dAtan2, dHypot } from '../../../core/deterministicMath';

export const trainTuning = {
  /** West and east legs (x), south and north edges (z), corner radius (m). Legs sit between the ramps/chicanes of all routes. */
  x0: 60,
  x1: 245,
  z0: -375,
  z1: 300,
  radius: 25,
  /** Steady speed (m/s, ~58 km/h); one lap ~105 s. */
  speedMs: 16,
  /** Loop position of the locomotive's nose at tick 0 (m along the loop): the south edge, behind the road crossing. */
  startM: 30,
  /** Locomotive first, then the wrecked cars (m). */
  cars: [16, 13, 13, 13] as const,
  gapM: 1.2,
  /** Half width of a car body (m). */
  halfWidthM: 1.6,
  /** Bogie centres from the car centre (share of the car length). */
  bogie: 0.36,
  /** APC hull damage per hit (share of max) and the shove (lateral m/s, share of train speed along the track, yaw spin rad/s). */
  hullShare: 0.3,
  shoveMs: 11,
  carryShare: 0.6,
  spin: 1.8,
  /** One damaging hit per vehicle/courier per pass; overlapping contact keeps pushing (ticks). */
  hitCooldownTicks: 150,
  /** Courier on foot: share of max health per hit and the knock distance (m). */
  courierShare: 0.55,
  courierKnockM: 6,
  /** Crossing warning: lights and bell while the nose is this close in time, or any car is over the crossing (s). */
  warnSeconds: 9,
} as const;

type Piece = { line: true; ax: number; az: number; bx: number; bz: number; length: number } | { line: false; cx: number; cz: number; from: number; length: number };

const { x0, x1, z0, z1, radius: r } = trainTuning;
const quarter = Math.PI / 2;
/** Counter-clockwise in x/z (angle measured from +x toward +z): south edge east, east leg north, north edge west, west leg south. */
const pieces: Piece[] = [];
{
  const line = (ax: number, az: number, bx: number, bz: number) => pieces.push({ line: true, ax, az, bx, bz, length: dHypot(bx - ax, bz - az) });
  const arc = (cx: number, cz: number, from: number) => pieces.push({ line: false, cx, cz, from, length: quarter * r });
  line(x0 + r, z0, x1 - r, z0);
  arc(x1 - r, z0 + r, -quarter);
  line(x1, z0 + r, x1, z1 - r);
  arc(x1 - r, z1 - r, 0);
  line(x1 - r, z1, x0 + r, z1);
  arc(x0 + r, z1 - r, quarter);
  line(x0, z1 - r, x0, z0 + r);
  arc(x0 + r, z0 + r, Math.PI);
}
export const trainLoopLength = pieces.reduce((sum, p) => sum + p.length, 0);

export interface LoopPoint {
  x: number;
  z: number;
  /** Heading (unit) in x/z. */
  dx: number;
  dz: number;
}

/** The point at `s` metres along the loop (any real s, wrapped). */
export function loopPoint(s: number): LoopPoint {
  let at = ((s % trainLoopLength) + trainLoopLength) % trainLoopLength;
  for (const p of pieces) {
    if (at <= p.length || p === pieces[pieces.length - 1]) {
      if (p.line) {
        const t = Math.min(1, at / p.length),
          dx = (p.bx - p.ax) / p.length,
          dz = (p.bz - p.az) / p.length;
        return { x: p.ax + (p.bx - p.ax) * t, z: p.az + (p.bz - p.az) * t, dx, dz };
      }
      const a = p.from + Math.min(at, p.length) / r;
      return { x: p.cx + r * dCos(a), z: p.cz + r * dSin(a), dx: -dSin(a), dz: dCos(a) };
    }
    at -= p.length;
  }
  throw new Error('unreachable');
}

/** Loop position of the locomotive's nose at a sim tick (60 Hz; fractional ticks for render interpolation). */
export function trainNoseM(tick: number): number {
  return trainTuning.startM + (tick * trainTuning.speedMs) / 60;
}

export interface TrainCar {
  index: number;
  /** Centre between the bogies. */
  x: number;
  z: number;
  /** Game yaw (-atan2(dz, dx)) and the unit heading. */
  yaw: number;
  dx: number;
  dz: number;
  halfLength: number;
  halfWidth: number;
  /** Loop position of the car centre (m). */
  s: number;
}

/** Every car's pose at a tick: the centre is the chord midpoint of its two bogies, so cars cut corners like real stock. */
export function trainCars(tick: number): TrainCar[] {
  const out: TrainCar[] = [];
  let s = trainNoseM(tick);
  for (const [index, length] of trainTuning.cars.entries()) {
    const centre = s - length / 2,
      offset = length * trainTuning.bogie;
    const front = loopPoint(centre + offset),
      back = loopPoint(centre - offset);
    const hx = front.x - back.x,
      hz = front.z - back.z,
      h = dHypot(hx, hz) || 1;
    out.push({
      index,
      x: (front.x + back.x) / 2,
      z: (front.z + back.z) / 2,
      yaw: -dAtan2(hz, hx),
      dx: hx / h,
      dz: hz / h,
      halfLength: length / 2,
      halfWidth: trainTuning.halfWidthM,
      s: centre,
    });
    s -= length + trainTuning.gapM;
  }
  return out;
}
export const trainLengthM = trainTuning.cars.reduce((sum, l) => sum + l, 0) + trainTuning.gapM * (trainTuning.cars.length - 1);

/** Loop distance (m) from a fixed loop position `s` to the shortest point ahead of the nose: how far the nose still has to travel. */
export function aheadOfNose(tick: number, s: number): number {
  const nose = trainNoseM(tick);
  return (((s - nose) % trainLoopLength) + trainLoopLength) % trainLoopLength;
}

/** Is the train over loop position `s` (any car), or will the nose reach it within `seconds`? */
export function trainNear(tick: number, s: number, seconds: number, marginM = 0): boolean {
  const ahead = aheadOfNose(tick, s);
  if (ahead <= (seconds * trainTuning.speedMs) || ahead >= trainLoopLength - trainLengthM - marginM) return true;
  return false;
}

export interface RailCrossing {
  route: string;
  /** Crossing on the route line (true) or the off-road detour (false). */
  line: boolean;
  x: number;
  z: number;
  /** Loop position (m). */
  s: number;
}

/** Where the loop's two legs cross each route line and detour (the legs are the only parts that meet a lane). */
export const railCrossings: readonly RailCrossing[] = (() => {
  const out: RailCrossing[] = [];
  const legStart = (x: number) => {
    // s of the leg start: sum of pieces before the leg.
    let s = 0;
    for (const p of pieces) {
      if (p.line && p.ax === x && p.bx === x) return { s, p };
      s += p.length;
    }
    throw new Error('leg');
  };
  for (const route of crossing.routes)
    for (const [line, points] of [
      [true, route.points],
      [false, route.detour],
    ] as const)
      for (const x of [x0, x1]) {
        const i = points.findIndex((p, j) => j > 0 && points[j - 1][0] <= x && p[0] >= x);
        if (i < 1) continue;
        const [ax, az] = points[i - 1],
          [bx, bz] = points[i];
        const z = az + ((bz - az) * (x - ax)) / (bx - ax);
        const { s, p } = legStart(x);
        if (!p.line) continue;
        out.push({ route: route.id, line, x, z, s: s + Math.abs(z - p.az) });
      }
  return out;
})();

/** Loop position (m) of the point on leg `x` (x0 or x1) level with `z` (clamped to the leg's straight). */
export function legS(x: number, z: number): number {
  let s = 0;
  for (const p of pieces) {
    if (p.line && p.ax === x && p.bx === x) return s + Math.min(p.length, Math.abs(Math.min(Math.max(z, z0 + r), z1 - r) - p.az));
    s += p.length;
  }
  throw new Error(`No leg at x ${x}`);
}

/** Distance (m) from a point to the loop's centre line (for layout clearing and the view's reflector/prop cull). */
export function railDistance(x: number, z: number): number {
  const cx = Math.min(Math.max(x, x0 + r), x1 - r),
    cz = Math.min(Math.max(z, z0 + r), z1 - r);
  if (cx === x && cz === z) return Math.min(x - x0, x1 - x, z - z0, z1 - z);
  if (cx === x) return Math.abs(z < cz ? z - z0 : z - z1);
  if (cz === z) return Math.abs(x < cx ? x - x0 : x - x1);
  return Math.abs(dHypot(x - cx, z - cz) - r);
}

/** Separating-axis overlap of two oriented rectangles: the push (unit normal from `a` toward `b`, depth m), or null. */
export function boxOverlap(
  a: { x: number; z: number; dx: number; dz: number; halfLength: number; halfWidth: number },
  b: { x: number; z: number; dx: number; dz: number; halfLength: number; halfWidth: number },
): { nx: number; nz: number; depth: number } | null {
  let best: { nx: number; nz: number; depth: number } | null = null;
  const ox = b.x - a.x,
    oz = b.z - a.z;
  for (const [ax, az] of [
    [a.dx, a.dz],
    [-a.dz, a.dx],
    [b.dx, b.dz],
    [-b.dz, b.dx],
  ] as const) {
    const ra =
      a.halfLength * Math.abs(a.dx * ax + a.dz * az) + a.halfWidth * Math.abs(-a.dz * ax + a.dx * az);
    const rb =
      b.halfLength * Math.abs(b.dx * ax + b.dz * az) + b.halfWidth * Math.abs(-b.dz * ax + b.dx * az);
    const d = ox * ax + oz * az,
      depth = ra + rb - Math.abs(d);
    if (depth <= 0) return null;
    if (!best || depth < best.depth) best = { nx: d >= 0 ? ax : -ax, nz: d >= 0 ? az : -az, depth };
  }
  return best;
}
