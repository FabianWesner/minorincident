import { l3 } from '../../../../../src/levels/L3/data';
import { seedVoteVerdict } from '../../targetPolicy';
import type { L3SurvivalSeed } from './survivalSeeds';

/** L3-07 and L3-08 over the mortal complete seeds, shared by the qa:accept battery and the qa:threat criterion so both give one verdict. */
export const segmentOneTarget = 'officers land at least one hit and player damage<100HP; 2 of 3 valid seeds pass';
export const densityTarget = `medianS1<S2<S3;max≤${l3.density.caps}; 2 of 3 valid seeds pass`;

export const segmentOneVerdict = (seeds: Pick<L3SurvivalSeed, 'seed' | 'valid' | 's1'>[]) =>
  seedVoteVerdict(
    seeds.map(({ seed, valid, s1 }) => ({
      seed,
      valid: valid && !!s1?.completed,
      pass: s1?.completed ? s1.officerHits > 0 && s1.damage < 100 : null,
    })),
  );

export const densityVerdict = (seeds: Pick<L3SurvivalSeed, 'seed' | 'valid' | 'density'>[]) =>
  seedVoteVerdict(
    seeds.map(({ seed, valid, density: { near30, maxConcurrent } }) => ({
      seed,
      valid,
      pass: valid ? near30[0] < near30[1] && near30[1] < near30[2] && maxConcurrent <= l3.density.caps : null,
    })),
  );
