import { crossingCrash } from '../../../content/districts/crossingCrash';
import type { Accent, AccentSet, P2 } from '../../NightAccents';

const amber = '#ffac45',
  signal = '#ff2812',
  flareHeight = 0.067;
/** Burning scraps beside the walk to town on the far bank, each with a red road flare (x, z, fire radius). */
const scraps = [
  [530, -5.38, 0.71],
  [536, 4.77, 0.61],
  [544, -4.58, 0.44],
  [549, 5.73, 0.65],
] as const;

/**
 * The crash site's far-bank night lights, the same in L9's ending and L10's opening: the amber beacons on the broken lip either side
 * of the road and the burning scraps with their red flares. `free` keeps a fire off a placement, as each district's accents do;
 * `burning: false` leaves the scraps out once they have burned down (L9's last frame, so L10's first).
 */
export function farBankAccents(free: (x: number, z: number, r: number) => boolean, [ox, oz]: P2 = [0, 0], burning = true): AccentSet {
  const points: Accent[] = [],
    fires: AccentSet['fires'] = [];
  const light = (
    kind: Accent['kind'],
    x: number,
    y: number,
    z: number,
    yaw: number,
    color: string,
    glow: number,
    range: number,
    phase?: number,
  ) =>
    points.push({
      kind,
      x: x + ox,
      y,
      z: z + oz,
      yaw,
      seed: phase ?? Math.abs(x * 1.52 + z * 0.91) % 6,
      color,
      glow,
      flicker: kind === 'flare' ? 1 : 0,
      strobe: phase !== undefined,
      pool: { color, intensity: phase === undefined ? 4.8 : 3.72, range },
    });
  const lip = crossingCrash.gully.x + crossingCrash.gully.half + 0.46;
  for (const k of [-1, 1]) light('beacon', lip, 1.69, k * 6.66, 0, amber, 9, 4.2, k === 1 ? 0 : 1);
  for (const [x, z, r] of scraps) {
    if (burning && free(x, z, 0.56))
      fires.push({ x: x + ox, z: z + oz, radius: r, car: false, life: true, preburnS: 1.75, radiance: 1.11 });
    light('flare', x + 0.81, flareHeight, z * 0.82, 0.42, signal, 8, 4.8);
  }
  return { points, fires };
}
