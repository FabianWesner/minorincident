import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, test, vi } from 'vitest';

// Execute the gate's actual subprocess block without starting its browser catalog.
const source = readFileSync('tools/scenelab/gate-run.ts', 'utf8');
const block = source.slice(source.indexOf('const vehicleContact ='), source.indexOf('const lines ='));
const run = (mode: string, flag: () => boolean, shard: string | undefined, spawnSync: ReturnType<typeof vi.fn>) =>
  runInNewContext(`${block}; ({ vehicleContact, vehicleCampaign });`, { mode, flag, shard, spawnSync, process: { env: {} } });

test.each([0, 1, null])('campaign motion runs after contact exit %s', status => {
  const spawn = vi.fn().mockReturnValueOnce({ status }).mockReturnValueOnce({ status: 1 });
  const results = run('gate', () => false, undefined, spawn);
  expect(spawn.mock.calls.map(call => call[1])).toEqual([
    ['run', 'qa:vehicle-motion'],
    ['run', 'qa:vehicle-campaign-motion'],
  ]);
  expect(results.vehicleContact.status).toBe(status);
  expect(results.vehicleCampaign.status).toBe(1);
});

test.each([
  ['nightly', false, undefined],
  ['gate', true, undefined],
  ['gate', false, '1/2'],
])('vehicle checks respect selection %s/%s/%s', (mode, filtered, shard) => {
  const spawn = vi.fn();
  run(mode, () => filtered, shard, spawn);
  expect(spawn).not.toHaveBeenCalled();
});
