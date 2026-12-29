/** Defines native acceptance clocks, phase admission and extra evidence owned by a level. */
import type { SharedRowContext } from '../../accept/sharedRows';
import type { PhaseReceipt } from '../../accept/census';
import type { CombatTarget } from '../targets';
export interface AcceptanceClock {
  unclocked: boolean;
  noClockYet: boolean;
  hardFields: object;
  firstFields: object;
  firstClause: string;
}
export interface AcceptancePolicy {
  markerHandoffs: readonly string[];
  escortRow: string | null;
  completedPhase: boolean;
  skilledRate: boolean;
  clock(context: SharedRowContext): AcceptanceClock;
  finishedDefense(context: SharedRowContext, combat: PhaseReceipt): boolean;
  report(context: SharedRowContext, attack: CombatTarget, combat: PhaseReceipt): void;
}
export const ordinaryAcceptance: AcceptancePolicy = {
  markerHandoffs: [],
  escortRow: null,
  completedPhase: false,
  skilledRate: true,
  clock: () => ({
    unclocked: false,
    noClockYet: false,
    hardFields: {},
    firstFields: { miaFound: undefined },
    firstClause: 'stationary first real player attack (phase clock)',
  }),
  finishedDefense: () => false,
  report: () => {},
};
