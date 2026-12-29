import { palette } from '../../../data/palette';
import type { Placement } from '../../../content/districts/types';
import type { BedLayout } from '../../../render/district/StreetPlanting';
import { windowBox } from '../../../render/district/floweringTrees';
import { Sculpt } from '../../../render/props/Sculpt';
import { flowerBeds } from './flowerBeds';

const avenues = [-64, -30, 14, 50];
const streets = [-31, 0, 30];
const birdRose = palette.flamingoPink,
  coral = palette.flamingoCoral,
  brass = palette.mustardLight,
  ink = palette.navy;

/** Stamped tin lawn ornament. In profile the hooked bill, S and lifted
 * knee need to read above and through the white pickets. */
function flamingo(compact: boolean) {
  const s = new Sculpt(compact ? 7 : 10);
  s.rod(brass, [0, 0, 0.12], [0, 1.34, 0.12], 0.021);
  s.rod(brass, [0, 1.355, -0.064], [0, 0.897, -0.173], 0.019);
  s.rod(brass, [0, 0.897, -0.173], [0, 0.68, 0.196], 0.019);
  s.egg(birdRose, [0, 1.433, 0], [0.153, 0.183, 0.366]);
  for (const k of [-1, 1]) {
    s.egg(coral, [k * 0.095, 1.468, -0.07], [0.086, 0.116, 0.269]);
    s.egg(palette.flamingoBlush, [k * 0.152, 1.487, -0.033], [0.036, 0.047, 0.17], 7);
  }
  s.profile(
    birdRose,
    [0, 1.4, 0],
    [
      [0, 0.087, 0.102, 0, 0.189],
      [0.118, 0.098, 0.131, 0, 0.288],
      [0.23, 0.072, 0.079, 0, 0.316],
      [0.33, 0.059, 0.065, 0, 0.264],
      [0.407, 0.053, 0.062, 0, 0.219],
      [0.488, 0.056, 0.059, 0, 0.221],
      [0.573, 0.067, 0.081, 0, 0.289],
    ],
  );
  s.egg(birdRose, [0, 1.976, 0.321], [0.098, 0.108, 0.124]);
  s.rod(palette.windowGlow, [0, 1.975, 0.391], [0, 1.932, 0.504], 0.071, 0.05);
  s.rod(ink, [0, 1.938, 0.498], [0, 1.833, 0.526], 0.052, 0.012);
  for (const k of [-1, 1]) s.egg(ink, [0.09 * k, 1.993, 0.343], [0.017, 0.024, 0.023], 6);
  return s.geometry();
}

/** The window-box ivy needs a wall hanger here, with a pair of steel cleats
 * and caps above the rail to carry it on the garden side as well. */
function windowGarden(compact: boolean) {
  const s = windowBox(compact);
  const wood = palette.woodWarm,
    green = palette.tealDark;
  for (const z of [-0.437, 0.437]) {
    s.box(green, [0, 1.145, z], [0.134, 1.8, 0.093]);
    s.box(brass, [0, 2.035, z], [0.157, 0.056, 0.128]);
    s.rod(green, [0.035, 0.552, z], [0.353, 0.836, z], 0.038, 0.038, 6);
  }
  for (const h of [1.357, 1.643, 1.929]) s.box(wood, [0, h, 0], [0.069, 0.059, 1.09]);
  s.box(green, [0.213, 0.939, 0], [0.316, 0.269, 1.115]);
  s.box(brass, [0.213, 1.036, 0], [0.34, 0.055, 1.153]);
  return s.geometry();
}

// Fence normals point out of the lot. Exclude interior alleys and perimeter
// screens, and keep the tall plants on the garden side of the solid.
function curbNormal(lot: Placement) {
  const across = Math.abs(Math.sin(lot.yaw)) > 0.5;
  const [x, , z] = lot.position;
  for (const road of across ? streets : avenues) {
    const d = road - (across ? z : x);
    if (Math.abs(d) < 4.45 || Math.abs(d) > 5.05) continue;
    const sign = Math.sign(d);
    return { u: across ? 0 : sign, v: across ? sign : 0 };
  }
}

export function frontGardens(lots: readonly Placement[]): BedLayout {
  return (...args) => {
    flowerBeds(...args);
    const [plant, shrub, compact, , pine, batch] = args;
    const bird = batch(flamingo(compact));
    const box = batch(windowGarden(compact));
    for (const lot of lots) {
      const picket = lot.assetId === 'prop.picket-fence';
      if (!picket && lot.assetId !== 'prop.privacy-fence') continue;
      const street = curbNormal(lot);
      if (!street) continue;
      const [x, , z] = lot.position,
        { u, v } = street;
      // Use the address, so the same garden appears on both quality tiers.
      const address = Math.sin(x * 13.9 + z * 7.3);
      if (address < -0.07) continue;
      const yaw = Math.atan2(-v, u);
      if (picket && address > 0.949) {
        bird(x - u * 0.37, 0, z - v * 0.37, yaw + 0.32 * Math.cos(x), 1.03);
      } else if (address > 0.67) {
        const y = picket ? 0 : 0.335;
        box(x + u * 0.112, y, z + v * 0.112, yaw);
        shrub(x + u * 0.115, 1.81 + y, z + v * 0.115, yaw, 1.354);
        shrub(x + u * 0.17 + v * 0.375, 1.527 + y, z + v * 0.17 - u * 0.375, yaw + 1.6, 1);
      } else {
        pine(x - u * 0.559, 0, z - v * 0.559, yaw, 0.758 + address * 0.696);
        shrub(x - u * 0.353 - v * 0.661, 0.288, z - v * 0.353 + u * 0.661, yaw, 1.52);
      }
      for (const k of [-1, 0, 1]) plant(x - u * 0.249 + v * k * 0.538, z - v * 0.249 - u * k * 0.538, 1.36);
    }
  };
}
