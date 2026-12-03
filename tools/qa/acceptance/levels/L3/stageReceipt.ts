/** Adds the level's native stage evidence and seed receipts to its acceptance result. */
import { type StageReceipt } from '../stageReceipt';
import { armyLineVerdict } from './armyLine';
import { l3ArmySeeds } from './armySeeds';
export const stageReceipt: StageReceipt = async base => {
  const army = base.threat?.l3Squad?.army ?? null,
    checkpoint = base.threat?.phases.find(phase => phase.key === 'step/checkpoint');
  base.l3Army = armyLineVerdict([
    { seed: 1, valid: !!base.run?.completed && army !== null, army, attacksPerMinute: checkpoint?.attacksPerMinute ?? null },
    ...(await l3ArmySeeds('low')),
  ]);

  return base;
};
