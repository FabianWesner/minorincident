/**
 * Render-only storytelling dressing along the walked route of the subway (D-SUBWAY), inside the ~+-6 m the game camera frames
 * round the courier (src/sim/district/decor.ts). Pieces are low (belongings, glass, bags, crates, chairs) or stand against
 * walls and off the lanes, so nothing a body walks through reads as a solid obstacle.
 */
import { Rng } from '../../core/Rng';
import { decorPlacement, type DecorSpot } from '../../sim/district/decor';
import type { DistrictId, Placement } from '../../content/districts/types';
import { solidObject } from '../../data/objectCollision';
import { l6, l6Doors } from './data';

type Spot = DecorSpot;

/** L6 tunnel walkway tops (build-layout: kit.metro-tunnel boxes 7/8), track bed top and the night street slab. */
const L6Y = { walk: 0.87, bed: 0.55, street: 3.9 };
/** Tunnel x positions kept clear: service gates (+ their crates), the alternating barriers, hatches and corridor mouths. */
const l6Blocked = (x: number, side: 1 | -1) =>
  l6.gates.some(g => x > g - 5 && x < g + 2.5) ||
  Array.from({ length: 9 }, (_, k) => 42 + k * 24).some(b => Math.abs(x - b) < 2.2) ||
  l6Doors.slice(2).some(d => (d.z > 15 ? 1 : -1) === side && Math.abs(x - d.x) < 3.2) ||
  [54, 126, 198].some(m => side < 0 && Math.abs(x - m) < 3.2) ||
  [78, 174].some(m => side > 0 && Math.abs(x - m) < 3.2);

/** Abandoned tunnel camps on the north walkway (the side the game camera sees past the track): bedroll, luggage, chair, cooler,
 * lit by a storm lantern (NightAccents.subwayAccents). Clear of the gates, alternating piers and corridor mouths. */
// Keep the camp furniture clear of the exit-platform checkpoint spawn (x 240, z 17.3): the
// luggage and cooler used to stand on that point once the decorations became physical props.
export const l6Camps = [47, 61, 100, 120, 141, 168, 191, 205, 225, 238].filter(
  x => !l6Blocked(x - 1.5, 1) && !l6Blocked(x + 2.8, 1) && !(x >= 234 && x <= 244),
);

/** Belongings left on the retreat: low pieces along the wall half of each side walkway, camps, glass on the bed edge. */
function subwayDecor(): Spot[] {
  const out: Spot[] = [],
    rng = new Rng(624, 'look-l6-l9:tunnel');
  const wallPieces = [
    'decay.dropped-belongings',
    'prop.trash-bags',
    'prop.crates',
    'decay.dropped-belongings',
    'prop.broken-chair',
    'prop.medical-cooler',
    'prop.trash-bags',
    'prop.carpet',
    'prop.pallet',
  ];
  for (let x = 33; x < 244; x += 2.2 + rng.next() * 1.8)
    for (const side of [-1, 1] as const) {
      const r = Array.from({ length: 6 }, () => rng.next());
      // The near (south) walkway sits behind the wall piers from the game camera: most pieces go to the visible north side.
      if (r[0] < (side < 0 ? 0.7 : 0.2)) continue;
      const px = x + (r[1] - 0.5) * 1.6;
      if (l6Blocked(px, side) || l6Camps.some(c => px > c - 3 && px < c + 4)) continue;
      const asset = wallPieces[Math.floor(r[2] * wallPieces.length)];
      // Against the wall: the walkway spans 11.5..13.2 (south) and 16.8..18.5 (north); the courier keeps to the lane between.
      const z = side < 0 ? 11.95 + r[3] * 0.3 : 18.05 - r[3] * 0.3;
      out.push({
        asset,
        x: px,
        z,
        y: L6Y.walk,
        yaw: (side < 0 ? 0 : Math.PI) + (r[4] - 0.5) * 0.9,
        scale: asset === 'prop.carpet' ? 1.2 : 1,
      });
    }
  // A dropped bag or pallet at the edge of the track bed, never in the middle of the walked lane.
  for (let x = 38; x < 242; x += 11 + rng.next() * 8) {
    const side = rng.next() < 0.5 ? -1 : 1,
      k = rng.next(),
      o = rng.next(),
      yaw = rng.next() * 6.28;
    if (l6.gates.some(g => Math.abs(x - g) < 3)) continue;
    out.push({
      asset: k < 0.6 ? 'decay.dropped-belongings' : 'prop.pallet',
      x,
      z: 15 + side * (1.8 + o * 0.3),
      y: L6Y.bed,
      yaw,
      scale: 0.85,
    });
  }
  for (const cx of l6Camps)
    out.push(
      // Rolled sleeping bag: keep it low and compact beside the luggage.
      { asset: 'prop.carpet', x: cx, z: 17.75, y: L6Y.walk, yaw: Math.PI / 2, scale: 0.7 },
      { asset: 'decay.dropped-belongings', x: cx + 1.5, z: 17.95, y: L6Y.walk, yaw: Math.PI + 0.3 },
      { asset: 'prop.folding-chair', x: cx - 1.4, z: 17.6, y: L6Y.walk, yaw: -0.6 },
      { asset: 'prop.medical-cooler', x: cx + 2.6, z: 18.05, y: L6Y.walk, yaw: Math.PI },
    );
  // The night street (258..288 x 0..30): the evacuation left its luggage, bags, carts and cones along the walk to the exit.
  // Keep the entry lane (x 258..277, z 10..21) clear for the courier and the rescued group's exit slots (x 270..275, z 12..18).
  out.push(
    { asset: 'decay.dropped-belongings', x: 261.5, z: 7.5, y: L6Y.street, yaw: 0.7 },
    { asset: 'decay.dropped-belongings', x: 269.0, z: 23.5, y: L6Y.street, yaw: 2.2 },
    { asset: 'decay.dropped-belongings', x: 277.5, z: 11.6, y: L6Y.street, yaw: 4.4 },
    { asset: 'prop.trash-bags', x: 264.5, z: 6.8, y: L6Y.street, yaw: 0.3 },
    { asset: 'prop.trash-bags', x: 282.5, z: 16.8, y: L6Y.street, yaw: 1.9 },
    { asset: 'prop.trash-bags', x: 273.5, z: 21.4, y: L6Y.street, yaw: 4.1 },
    { asset: 'prop.traffic-cone', x: 267.0, z: 22.8, y: L6Y.street },
    { asset: 'prop.traffic-cone', x: 275.5, z: 9.6, y: L6Y.street, yaw: 1.2 },
    { asset: 'prop.traffic-cone', x: 280.8, z: 12.2, y: L6Y.street, yaw: 0.5 },
    { asset: 'prop.shopping-cart', x: 279.5, z: 18.5, y: L6Y.street, yaw: 2.4 },
    { asset: 'prop.crates', x: 269.5, z: 6.8, y: L6Y.street, yaw: 0.9 },
    { asset: 'prop.broken-chair', x: 262.8, z: 22.6, y: L6Y.street, yaw: 1.4 },
    { asset: 'prop.medical-cooler', x: 284.5, z: 13.2, y: L6Y.street, yaw: 2 },
  );
  // Exit apron: a last rest stop, abandoned road supplies, and luggage by the
  // burned cart. Existing small assets stay on the sides of the central walk.
  for (const [i, [asset, x, z, yaw, scale]] of (
    [
      ['prop.folding-chair', 260.2, 23, -0.7, 1],
      ['prop.carpet', 258.9, 24.2, 0.3, 0.65],
      ['prop.medical-cooler', 261.5, 24.1, 0.8, 0.85],
      ['prop.crates', 272.1, 6.9, 0.2, 1],
      ['prop.pallet', 274.7, 6.2, -0.4, 1],
      ['decay.dropped-belongings', 275.4, 8.2, 1.8, 0.7],
      ['prop.broken-chair', 285, 20.2, 1.2, 0.8],
      ['prop.pallet', 281.9, 20.6, 0.5, 0.8],
    ] as const
  ).entries())
    out.push({ id: `decor-l6-exit-${i}`, asset, x, z, yaw, scale, y: L6Y.street });
  // Physical tunnel decor sits on the south walkway: the north walkway is the retreat lane (gate waits at z 17.3)
  // and must stay clear of resting PropSystem nav blockers. Flat walk-through clutter stays where it was.
  for (const s of out) if (s.x < 246 && s.z > 15 && solidObject(s.asset)) s.z = Math.max(12.05, 30 - s.z);
  return out;
}

/** The subway's decor (undefined for any other district). */
export function subwayDistrictDecor(district: DistrictId): Placement[] | undefined {
  if (district !== 'D-SUBWAY') return undefined;
  return subwayDecor().map((s, i) => decorPlacement(district, i, s));
}
