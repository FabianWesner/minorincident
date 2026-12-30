import { expect, it } from 'vitest';
import { stalls } from '../../../tools/filmlab/playTrace';

it('clips work to each late frame and keeps GPU and script intervals separate', () => {
  const page = { pid: 1, tid: 2, ts: 10000 };
  const gpu = { ...page, pid: 3 };
  const events = [
    { ...page, name: 'thread_name', args: { name: 'page' } },
    { ...gpu, name: 'thread_name', args: { name: 'gpu' } },
    { ...page, name: 'walk' },
    { ...gpu, name: 'Present', ts: 5000, dur: 40000 },
    { ...page, name: 'FunctionCall', ts: 43000, dur: 10000, args: { data: { functionName: 'frame' } } },
    { ...page, name: 'TimerFire', ts: 51000, dur: 30000 },
  ];
  expect(stalls(events, [[0, 40]])).toEqual([
    { at: 0, ms: 40, work: { 'gpu Present': 35, 'page FunctionCall frame': 7 } },
  ]);
});
