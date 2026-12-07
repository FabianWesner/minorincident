import { expect, test } from 'vitest';
import type { NativeReceipt } from '../../tools/qa/accept/probe';
import { addFollowerSeeds } from '../../tools/qa/acceptance/levels/followerSeeds';
import { followerPaceVerdict } from '../../tools/qa/threat/followerPace';

const receipt = (seed: number, slow = false) => ({
  seed, run: { completed: true }, error: null,
  observation: { corgi: { ids: [] } },
  threat: { phases: [{ key: 'step/walk', followerSpeeds: [
    { id: 1, samples: 12, median: slow ? 3 : 4 },
    { id: 2, samples: 12, median: 4 },
    { id: 3, samples: 12, median: 4 },
  ] }] },
}) as unknown as NativeReceipt;

for (const [passing, expected] of [[3, true], [2, true], [1, false]] as const)
  test(`full receipts supply ${passing} of three pace votes without replay`, async () => {
    const base = receipt(1, passing < 1);
    base.seedReceipts = [receipt(2, passing < 2), receipt(3, passing < 3)];
    await addFollowerSeeds(base);
    expect(followerPaceVerdict(base.followerPaceSeeds!).pass).toBe(expected);
  });

test('a missing full seed remains unmeasured', async () => {
  const base = receipt(1);
  base.seedReceipts = [];
  await addFollowerSeeds(base);
  expect(followerPaceVerdict(base.followerPaceSeeds!).pass).toBeUndefined();
});
