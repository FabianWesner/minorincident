import type { BedLayout } from '../../../render/district/StreetPlanting';

export const flowerBeds: BedLayout = (plant, planting, compact, random) => {
  // Window boxes at the coffee shop, the patio border and the depot's side beds.
  for (let i = 0; i < 41; i++) {
    const z = 5.02 + i * 0.48;
    if (Math.abs(z - 15.76) > 1) plant(-68.81 + random() * 0.18, z, 0.85 + random() * 0.55);
  }
  for (let i = 0; i < 11; i++) plant(-68.98 - i * 0.42, 5.65 + random() * 0.4, 1 + random());
  for (let i = 0; i < 12; i++) plant(-41.92, -35.95 - i * 0.39, 0.7 + random() * 0.4);
  for (const [x, z, width] of [
    [-2.65, 3.02, 1.65],
    [2.1, 3.04, 0.8],
    [3.24, 2.94, 0.64],
  ])
    for (const k of [-1, 0, 1]) {
      planting(66 + x + width * k * 0.27, 1.013, -17.4435 + z, x + k * 2.03, 0.984);
      planting(66 + x + width * k * 0.27, 0.726, -17.4435 + z + 0.183, k * 0.76, 0.631);
    }
  // Low flowers edging the Annex drive, turn-in and the station apron.
  for (let i = 0; i < 22; i++) {
    const x = 59.6 + i * 0.6;
    if (Math.abs(x - 66) > 1.57) plant(x, -11.08, 0.83 + 0.33 * random(), i % 3 !== 0);
    if (i < 11) for (const k of [-1, 1]) plant(66 + k * 1.64, -10.387 + i * 0.519, 0.53 + random() * 0.32, i % 3 === 1);
    const z = 36.5 + i * 0.532;
    if (Math.abs(z - 41.27) > 2.184) plant(-70.82, z, 0.76 + random() * 0.5, i % 2 === 1);
  }
  // Dress the five different heights on the garage's rear trellis.
  for (const [x, top] of [
    [20.23, 1.65],
    [21.52, 2.12],
    [22.93, 1.15],
    [24.63, 1.99],
    [25.42, 1.76],
  ]) {
    const steps = Math.ceil((top - 0.44) / (compact ? 0.79 : 0.52));
    for (let j = 0; j <= steps; j++)
      planting(x + 0.168 * Math.sin(j * 3.1 + x), 0.56 + ((top - 0.56) * j) / steps, 42.15 + 0.14 * Math.sin(x + j * 1.63), j * 2.39, 1.49);
  }
};
