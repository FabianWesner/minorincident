import { focusedCriteria } from './focusedCriteria';
/** Owns this level's threat verdict evidence and exceptions. */
import { ordinaryVerdict, type VerdictPolicy } from '../verdictPolicy';
export const verdictPolicy: VerdictPolicy = {
  ...ordinaryVerdict,
  focus: focusedCriteria,
  completedWindows: true,
  enrich(receipt, stage) {
    const hold = stage('L4/high-hold');
    if (hold.error || !hold.highHold) throw new Error(`Missing L4 high hold: ${hold.error ?? 'no census'}`);
    receipt.highHold = hold.highHold;
    console.log(`[qa:threat] L4 high hold: ${JSON.stringify(receipt.highHold)}`);
    const lowHold = stage('L4/low-hold');
    if (lowHold.error || !lowHold.lowHold) throw new Error(`Missing L4 low hold: ${lowHold.error ?? 'no census'}`);
    receipt.lowHold = lowHold.lowHold;
    console.log(`[qa:threat] L4 low hold: ${JSON.stringify(receipt.lowHold)}`);
    const highStationary = stage('L4/high-stationary');
    if (highStationary.error || !highStationary.highStationary)
      throw new Error(`Missing L4 high stationary census: ${highStationary.error ?? 'no census'}`);
    receipt.highStationary = highStationary.highStationary;
    console.log(`[qa:threat] L4 high stationary: ${JSON.stringify(receipt.highStationary)}`);
    const lowStationary = stage('L4/low-stationary');
    if (lowStationary.error || !lowStationary.lowStationary)
      throw new Error(`Missing L4 low stationary census: ${lowStationary.error ?? 'no census'}`);
    receipt.lowStationary = lowStationary.lowStationary;
    console.log(`[qa:threat] L4 low stationary: ${JSON.stringify(receipt.lowStationary)}`);
  },
};

import type { L4HoldCensus } from './hold';
declare module '../../../threat/verdict' {
  interface LevelReceipt {
    highHold?: ReturnType<L4HoldCensus['finish']>;
    lowHold?: ReturnType<L4HoldCensus['finish']>;
    highStationary?: ReturnType<L4HoldCensus['finish']>;
    lowStationary?: ReturnType<L4HoldCensus['finish']>;
  }
}
