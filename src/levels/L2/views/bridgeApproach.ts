import { palette } from '../../../data/palette';
import { Sculpt } from '../../../render/props/Sculpt';
import { bridgeApproachM } from '../rescueDressing';

/** Expansion joint, paired crash rails and kerbs between the existing
 * perimeter fence and the first road panel. The gate remains the boundary. */
export function bridgeApproach(low: boolean) {
  const { span, carriageway, shoulder } = bridgeApproachM;
  const { navy, asphalt, sidewalk, schoolBusYellow, picketWhite, silver } = palette;
  const run = new Sculpt(low ? 5 : 8);
  const roadY = 0.024;
  const half = span / 2;
  const edge = carriageway / 2;
  const curbY = roadY + 0.155;
  const plinthDepth = 0.85;
  run.box(sidewalk, [0, -plinthDepth / 2, 0], [span, plinthDepth, carriageway + 2 * shoulder]);
  run.box(asphalt, [0, roadY / 2, 0], [span, roadY, carriageway]);
  for (const x of [-1.12, 0.18, 1.48]) run.box(schoolBusYellow, [x, roadY + 0.006, 0], [0.77, 0.012, 0.095]);
  for (const sign of [-1, 1]) {
    const z = sign * (edge + shoulder / 2);
    const kerb = sign * (edge - 0.19);
    run.box(sidewalk, [0, curbY / 2, z], [span, curbY, shoulder], 0.025);
    run.box(picketWhite, [0, roadY + 0.006, kerb], [span, 0.012, 0.085]);
    for (const x of [-half + 0.13, 0, half - 0.13]) {
      run.box(navy, [x, curbY + 0.37, z], [0.115, 0.74, 0.12]);
      run.box(silver, [x, curbY + 0.039, z], [0.203, 0.078, 0.217]);
      run.box(schoolBusYellow, [x, curbY + 0.76, z], [0.144, 0.06, 0.153]);
    }
    for (const y of [0.36, 0.68]) {
      run.box(navy, [0, curbY + y, z], [span, 0.086, 0.14]);
      if (!low) run.box(silver, [0, curbY + y + 0.053, z], [span, 0.02, 0.145]);
    }
    const joint = half * sign;
    run.box(navy, [joint * 0.974, roadY + 0.009, 0], [0.053, 0.018, carriageway]);
    if (!low) for (let i = -6; i <= 6; i++) run.box(silver, [joint * 0.941, roadY + 0.011, i * 0.423], [0.035, 0.022, 0.069]);
  }
  return run;
}
