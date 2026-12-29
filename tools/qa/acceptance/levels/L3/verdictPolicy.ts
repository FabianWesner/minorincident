import { meanRows } from './meanRows';
import { focusedCriteria } from './focusedCriteria';
/** Owns this level's threat verdict evidence and exceptions. */
import { ordinaryVerdict, type VerdictPolicy } from '../verdictPolicy';
import { armyLineVerdict } from './armyLine';
export const verdictPolicy: VerdictPolicy = {
  ...ordinaryVerdict,
  meanRows,
  focus: focusedCriteria,
  source: stage => stage.l3 ?? stage.native,
  completedWindows: true,
  enrich(receipt, stage) {
    receipt.l3Army = armyLineVerdict(
      [1, 2, 3].map(seed => stage(`L3/skilled/${seed}`).l3?.army ?? { seed, valid: false, army: null, attacksPerMinute: null }),
    );
    receipt.l3SurvivalSeeds = [1, 2, 3].map(
      seed =>
        stage(`L3/skilled/${seed}`).l3?.survival ?? {
          seed,
          valid: false,
          s1: null,
          density: { near30: [], maxConcurrent: 0, cap: 0 },
        },
    );
    console.log(`[qa:threat] L3 army line over seeds 1–10: ${JSON.stringify(receipt.l3Army)}`);
  },
};

import type { ArmyLineVerdict } from './armyLine';
import type { L3SurvivalSeed } from './survivalSeeds';
declare module '../../../threat/verdict' {
  interface LevelReceipt {
    l3Army?: ArmyLineVerdict;
    l3SurvivalSeeds?: L3SurvivalSeed[];
  }
}
