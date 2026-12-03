/** A level-owned checkpoint seam replaces the default system restore while retaining system restore order. */
import { expect, test } from 'vitest';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { SnapshotSeam } from '../../src/sim/level/level';
import { captureSeams, checkpointSeams, restoreSeams } from '../../src/sim/missions/checkpointSeams';

test('owned system seams restore once, after mission state, with retry/resume context', () => {
  const restored: string[] = [];
  const seam = (name: string): SnapshotSeam => ({
    snapshot: () => ({ owner: name }),
    restore: (value, retry) => {
      expect(value).toEqual({ owner: name });
      restored.push(`${name}:${retry}`);
    },
  });
  const world = {
    systems: {
      megaPursuit: seam('default-pursuit'),
      mountedGun: seam('mounted-gun'),
      missions: { controller: { seams: () => ({ mission: seam('mission') }) } },
    },
    levelServices: {
      L10: { seams: () => ({ megaPursuit: seam('owned-pursuit'), encounters: seam('encounters') }) },
    },
  } as unknown as SimWorld;
  expect(checkpointSeams(world).map(([name]) => name)).toEqual(['encounters', 'mission', 'megaPursuit', 'mountedGun']);
  const snapshot = captureSeams(world);
  expect(snapshot.megaPursuit).toEqual({ owner: 'owned-pursuit' });
  restoreSeams(world, snapshot, 120, false);
  expect(restored).toEqual(['encounters:false', 'mission:false', 'owned-pursuit:false', 'mounted-gun:false']);
  restored.length = 0;
  restoreSeams(world, snapshot, 120);
  expect(restored).toEqual(['encounters:true', 'mission:true', 'owned-pursuit:true', 'mounted-gun:true']);
});
