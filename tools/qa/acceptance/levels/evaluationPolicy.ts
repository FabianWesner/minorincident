/** Defines native clause coverage and the optional seed aggregation performed by a level's acceptance policy. */
import type { Clause } from '../../accept/evaluate';
import type { NativeReceipt } from '../../accept/probe';
export type EvaluateSeed = (receipt: NativeReceipt, path: string) => Clause[];
export type NativeRequirement = { clause: string; policy: string; level?: string };
export type NativeRow = [order: number, id: string, requirements: NativeRequirement[]];
export const ordinaryEvaluation = (receipt: NativeReceipt, path: string, evaluateSeed: EvaluateSeed): Clause[] =>
  evaluateSeed(receipt, path);
