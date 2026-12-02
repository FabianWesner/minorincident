/** Registry for each level's ordered controlled-fixture plan. */
import type { RunnerLevel } from '../../../sim-runner/levels';
import { fixturePlan as L1 } from './L1/fixturePlan';
import { fixturePlan as L2 } from './L2/fixturePlan';
import { fixturePlan as L3 } from './L3/fixturePlan';
import { fixturePlan as L4 } from './L4/fixturePlan';
import { fixturePlan as L5 } from './L5/fixturePlan';
import { fixturePlan as L6 } from './L6/fixturePlan';
import { fixturePlan as L7 } from './L7/fixturePlan';
import { fixturePlan as L8 } from './L8/fixturePlan';
import { fixturePlan as L9 } from './L9/fixturePlan';
import { fixturePlan as L10 } from './L10/fixturePlan';

const plans: Record<RunnerLevel, readonly string[]> = { L1, L2, L3, L4, L5, L6, L7, L8, L9, L10 };

export const fixturesFor = (level: RunnerLevel): readonly string[] => plans[level];
