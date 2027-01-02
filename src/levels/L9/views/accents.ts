import { crossingGullyHole } from '../../../content/districts/crossingCrash';
import { Rng } from '../../../core/Rng';
import { crossing } from '../../../content/districts/crossing';
import type { Placement } from '../../../content/districts/types';
import { accentDims, lineDistance, type Accent, type AccentFire, type AccentSet, type P2 } from '../../../render/NightAccents';
import type { DistrictArt } from '../../../render/districtArt';
import { l9Course } from '../data';
import { serviceFront } from './farmyards';
import { railDistance } from '../driving/trainLoop';
import { farBankAccents } from '../../../render/district/crossingSite/accents';

type Route = (typeof crossing.routes)[number];
const amber = '#ffac45',
  signal = '#ff2812',
  ice = '#d9f6ff';
const spacing = 16,
  flareHeight = 0.067;
const laneGap = (x: number, z: number) => Math.min(...crossing.routes.map(r => lineDistance([x, z], r.points) - r.width / 2));

function fixtures(placements: readonly Placement[], [ox, oz]: P2) {
  const points: Accent[] = [],
    fires: AccentFire[] = [];
  const bounds = placements.map(({ visualAabb }) => visualAabb);
  const free = (x: number, z: number, r: number) =>
    !bounds.some(({ min, max }) => x > min[0] - r && x < max[0] + r && z > min[2] - r && z < max[2] + r);
  function light(
    kind: Accent['kind'],
    x: number,
    y: number,
    z: number,
    yaw: number,
    color: string,
    glow: number,
    range = 0,
    phase?: number,
  ) {
    const flame = kind === 'flare' || kind === 'storm-lantern';
    const seed = phase ?? Math.abs(x * 1.52 + z * 0.91) % 6;
    const pool = range ? { color, intensity: phase === undefined ? 4.8 : 3.72, range } : undefined;
    points.push({ kind, x: x + ox, y, z: z + oz, yaw, seed, color, glow, flicker: flame ? 1 : 0, strobe: phase !== undefined, pool });
  }
  function burn(x: number, z: number, radius: number, car = false, life = false) {
    fires.push({ x: x + ox, z: z + oz, radius, car, life, preburnS: car ? 2.3 : 1.75, radiance: car ? 1.26 : 1.11 });
  }
  return { light, burn, free, points, fires };
}
type Fixtures = ReturnType<typeof fixtures>;

// Alternate hot and cold lamps at the forks. Each rail signal has two
// opposed phases so its flashing red pool never disappears completely.
function lanes({ light, burn, free }: Fixtures, route: Route) {
  const { points, width, id } = route,
    main = id === 'road',
    green = id === 'countryside';
  const rng = new Rng(417, id);
  for (let i = main ? 0 : 1; i < points.length - (main ? 1 : 2); i++) {
    const [a, b] = points[i],
      dx = points[i + 1][0] - a,
      dz = points[i + 1][1] - b;
    const length = Math.hypot(dx, dz),
      u = dx / length,
      v = dz / length,
      yaw = -Math.atan2(v, u);
    const spot = (t: number, d: number): P2 => [a + t * u - v * d, b + t * v + u * d];
    for (let n = 0, t = 7; t < length - 6; n++, t += spacing / 2) {
      const k = n % 2 === 0 ? 1 : -1;
      const [x, sz] = spot(t, k * (width / 2 - 0.38));
      if (x >= l9Course.gate.x || railDistance(x, sz) < 5) continue;
      if (main)
        for (const edge of [1, -1]) {
          const [px, pz] = spot(t, edge * (width / 2 - 0.46));
          light('stud', px, 0.051, pz, yaw, edge === 1 ? amber : ice, 1.26);
        }
      if (n % 2 === 0) {
        const [px, pz] = spot(t, (n % 4 === 0 ? -1 : 1) * (width / 2 + (green ? 0.83 : -1.18)));
        if (free(px, pz, 0.52))
          light(green ? 'storm-lantern' : 'flare', px, green ? 0.26 : flareHeight, pz, yaw, green ? amber : '#ff5932', green ? 8 : 11, 5);
      }
      if (n % 4 === 1) {
        const firebreak = n % 12 === 1,
          edge = n % 8 === 1 ? 1 : -1;
        const [px, pz] = spot(t, edge * (width / 2 + (firebreak ? 10 : 1.8) + rng.next() * 1.7));
        const radius = firebreak ? 1.32 + rng.next() * 0.61 : 0.52 + rng.next() * 0.24;
        if (laneGap(px, pz) > radius && free(px, pz, radius)) burn(px, pz, radius, false, !firebreak);
      }
    }
  }
}

function wrecks({ light, burn, free }: Fixtures, placements: readonly Placement[]) {
  for (const p of placements) {
    const {
      assetId,
      scale,
      yaw,
      position: [x, y, z],
    } = p;
    const rng = new Rng(91, p.id);
    const front = serviceFront(p);
    if (front)
      for (const dx of front.lamps)
        light('hazard', front.x + dx, front.height, front.z + 0.224, 0, front.fuel ? ice : amber, 6, dx === 0 ? 8.2 : 3.44);
    if (assetId === 'prop.utility-pole' && scale[1] > 2) {
      const top = (accentDims.get(assetId)?.y ?? 7) * scale[1];
      light('beacon', x, top, z, 0, signal, 13, 0, 0);
    }
    if (assetId.startsWith('bld.house-') || (x > 551 && assetId.startsWith('bld.'))) {
      for (let j = 0; j < 12; j++) {
        const angle = rng.next() * Math.PI * 2;
        const u = x + 15 * Math.cos(angle),
          v = z + 15 * Math.sin(angle);
        if (laneGap(u, v) > 9 && free(u, v, 2.4)) {
          burn(u, v, x > 551 ? 2.63 : 1.49);
          break;
        }
      }
    }
    if (!assetId.startsWith('veh.') || y < -0.1 || laneGap(x, z) > 22) continue;
    if (p.decay === 'burned' || (assetId === 'veh.wreck' && x < l9Course.gate.x)) {
      burn(x, z, 1.13 + rng.next() * 0.52, true);
      continue;
    }
    const size = accentDims.get(assetId);
    if (!size || x > l9Course.gate.x || rng.next() > 0.6) continue;
    const u = -0.484 * size.x * scale[0],
      phase = rng.next() * 2;
    for (const k of [-1, 1]) {
      const v = k * 0.359 * size.z * scale[2];
      light(
        'hazard',
        x + u * Math.cos(yaw) + v * Math.sin(yaw),
        y + size.y * scale[1] * 0.39,
        z - u * Math.sin(yaw) + v * Math.cos(yaw),
        yaw,
        amber,
        9,
        k > 0 ? 3.4 : 0,
        phase,
      );
    }
  }
}
function evacuation({ light, burn, free }: Fixtures) {
  const { repair, bridge } = l9Course;
  light('lantern', repair.x - 0.52, 3.68, repair.z + 9.546, 0, '#ffd090', 4, 7);
  for (const x of [446, 466])
    for (const z of [-12, 12]) for (const d of [-0.573, 0.573]) light('beacon', x, 5.904, z + d, 0, x === 446 ? '#ffcd82' : ice, 5, 0);
  for (const x of [bridge.x - 0.64, bridge.endX - 0.46])
    for (const k of [-1, 1])
      light('beacon', x, x < bridge.x ? 0.16 : 1.69, k * (x < bridge.x ? 5.42 : 6.66), 0, amber, 9, 4.2, k === 1 ? 0 : 1);
  // Recessed guides end before the first hinged span.
  const guideSpacing = 5;
  for (let x = bridge.x + 2; x < bridge.endX - 1; x += guideSpacing)
    for (const side of [-1, 1]) light('stud', x, 0.061, side * (bridge.halfZ - 1.36), 0, ice, 2.35, 2.8);
  // A pair of guide points along the unmarked direct line across the pan.
  for (let i = 0, x = -419; x < 406; x += 21, i++) {
    const z = (i % 2 === 0 ? 1 : -1) * 4.27;
    if (free(x, z, 0.51) && laneGap(x, z) > 1.3) light('flare', x, flareHeight, z, x, amber, 8, 4.3);
    if (i % 4 === 0 && free(x, -z * 2, 1.3) && laneGap(x, -z * 2) > 1.8) burn(x, -z * 2, 0.87, false, true);
  }
  // Beyond the failure joint the burning scraps flank the walk to town (the far bank's are the shared crash site's: farBankAccents).
  for (const [x, z, r] of [
    [478, 6.6, 0.69],
    [493, -6.8, 0.87],
    [497, 5.28, 0.61],
    [501, -8, 0.81],
  ]) {
    if (free(x, z, 0.56)) burn(x, z, r, false, true);
    light('flare', x + 0.81, flareHeight, z * 0.82, 0.42, signal, 8, 4.8);
  }
}

export function crossingAccents(placements: readonly Placement[], origin: P2 = [0, 0]): AccentSet {
  const c = fixtures(placements, origin);
  for (const route of crossing.routes) lanes(c, route);
  wrecks(c, placements);
  evacuation(c);
  // The field shed beside the grain bins. Keep the fire outside the wall.
  if (c.free(-348, -235, 2)) c.burn(-348, -235, 1.94);
  const site = farBankAccents(c.free, origin);
  return { points: [...c.points, ...site.points], fires: [...c.fires, ...site.fires] };
}
export const crossingArt: DistrictArt = {
  accents: (_world, d) =>
    crossingAccents(
      d.decay.placements.filter(p => !d.decay.removed.includes(p.id)),
      d.origin as P2,
    ),
  heightOnlyTerrain: true,
  backdropHole: crossingGullyHole,
};
