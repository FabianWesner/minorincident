import { expect, test } from 'vitest';
import { finishRise } from '../../../tools/filmmotion/core/gait';
import { L, newPose, P } from '../../../tools/filmmotion/core/pose';

test('getting up from sitting lifts the travelling shoe and leaves the supporting foot planted', () => {
  for (const side of [0, 1]) {
    const shoe = P.leg[side] + L.ankle;
    const support = P.leg[1 - side] + L.ankle;
    const live = newPose();
    for (const k of [0.75, 0.875, 1]) {
      const plan = newPose();
      plan[shoe] += 0.21;
      finishRise(plan, live, k, false);
      expect(plan[shoe + 1] - live[shoe + 1]).toBeCloseTo(k === 0.875 ? 0.0735 : 0);
      expect(plan[support + 1]).toBe(live[support + 1]);
      if (k === 1) expect(plan[shoe]).toBeCloseTo(live[shoe]);
    }
  }
});
