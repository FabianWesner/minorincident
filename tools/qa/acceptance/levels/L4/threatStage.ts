/** Owns the high/low hold and stationary population census stages. */
import type { StageJob, StageResult } from '../../../threat/stageJobs';
import { runLevel } from '../../../../sim-runner/levels';
import { L4HoldCensus } from './hold';
/** L4 hold/stationary population census on either tier. */
export async function runL4Census(job: StageJob, result: StageResult): Promise<void> {
  let census: L4HoldCensus | undefined;
  const quality = job.kind === 'high-hold' || job.kind === 'high-stationary' ? 'high' : 'low';
  const stationary = job.kind === 'high-stationary' || job.kind === 'low-stationary';
  await runLevel('L4', 'complete', 1, 250, 'auto', undefined, undefined, 0, {
    quality,
    passive: true,
    ...(stationary ? { l4Profile: 'idle' as const } : {}),
    beforeBegin: world => {
      census = new L4HoldCensus(world, quality);
    },
    beforeDispose: () => {
      result.highHold = census!.finish();
    },
  });
  if (job.kind === 'low-hold') {
    result.lowHold = result.highHold;
    delete result.highHold;
  }
  if (job.kind === 'high-stationary') {
    result.highStationary = result.highHold;
    delete result.highHold;
  }
  if (job.kind === 'low-stationary') {
    result.lowStationary = result.highHold;
    delete result.highHold;
  }
}

declare module '../../../threat/stageJobs' {
  interface StageResult {
    highHold?: ReturnType<L4HoldCensus['finish']>;
    lowHold?: ReturnType<L4HoldCensus['finish']>;
    highStationary?: ReturnType<L4HoldCensus['finish']>;
    lowStationary?: ReturnType<L4HoldCensus['finish']>;
  }
}
