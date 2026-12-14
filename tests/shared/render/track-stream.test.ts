import { afterEach, expect, test, vi } from 'vitest';
import { printDelta, TrackRaster, rasterFootprints, type PrintResult, type PrintWindow } from '../../../src/render/FootprintMask';
import { TrackStream } from '../../../src/render/TrackStream';

test('a recycled HIGH mask matches the original mask byte for byte while the camera pans and records expire', () => {
  const tracks = Array.from({ length: 624 }, (_, i) => ({
    id: i % 40,
    tick: 360 + Math.floor(i / 40) * 14,
    x: 5 * Math.sin(i),
    z: 6 * Math.cos(3 * i),
    length: i % 6 ? 0.28 : 0.12,
    paw: i % 6 === 0,
    y: i % 3 === 0 ? 0 : 4.5,
    side: i % 2 ? 1 : -1,
    yaw: i * 0.33,
  }));
  const worker = new TrackRaster(),
    buffer = new Uint8Array(4 * 1024 * 1024);
  const reference = new Uint8Array(buffer.length);
  let prior: PrintWindow['tracks'] = [];
  let tick = 612;
  for (const x of [0, 4, -4, 8, -4, 0, 24, 0]) {
    const window = { tracks: tracks.slice(Math.floor(tick / 14)), x, z: 4, tick };
    const delta = printDelta(prior, window);
    expect(delta.tracks.length).toBe(prior.length ? 0 : window.tracks.length);
    const actual = worker.paint(structuredClone(delta), buffer);
    prior = window.tracks;
    const rows = new Set<number>();
    expect(actual.pixels).toBe(rasterFootprints(reference, window.tracks, tick, x, 4, rows));
    expect(actual.rows).toEqual(rows);
    expect(Buffer.compare(buffer, reference)).toBe(0);
    tick += 560;
  }
});

test('send only new prints, including after a missed frame, and resend after reset or replacement', () => {
  const [a, b, c, d] = [1, 2, 3, 4].map(tick => ({ id: 1, tick, x: 1, y: 0, z: 1, length: 0.28, yaw: 0, side: 1, paw: false }));
  const prior = [a, b, c];
  const delta = (tracks: typeof prior) => printDelta(prior, { tracks, x: 0, z: 0, tick: 6 });
  expect(delta([b, c, d])).toMatchObject({ retained: 2, tracks: [d] });
  expect(delta([c, d])).toMatchObject({ retained: 1, tracks: [d] });
  expect(delta([b, d])).toMatchObject({ retained: 0, tracks: [b, d] });
  expect(delta([a, b, { ...c }]).retained).toBe(0);
  expect(delta([])).toMatchObject({ retained: 0, tracks: [] });
});

class FakeWorker {
  static live: FakeWorker;
  queue: PrintWindow[] = [];
  terminated = false;
  onmessage?: (message: { data: PrintResult }) => void;
  onerror?: () => void;
  constructor() {
    FakeWorker.live = this;
  }
  terminate() {
    this.terminated = true;
  }
  postMessage({ job }: { job: PrintWindow }) {
    this.queue.push(job);
  }
  reply() {
    this.onmessage?.({ data: { pixels: 0, data: new Uint8Array(), rows: new Set() } });
  }
}
afterEach(() => vi.unstubAllGlobals());

test('coalesce pans to the last window and ignore a reply after leaving the level', async () => {
  vi.stubGlobal('Worker', FakeWorker);
  const shown: number[] = [];
  const stream = new TrackStream(
    job => shown.push(job.tick),
    () => {
      throw new Error('unexpected fallback');
    },
  );
  for (const tick of [60, 66, 72]) stream.request([], tick, 4, 0);
  const waiting = stream.ready,
    w = FakeWorker.live;
  expect(w.queue).toHaveLength(1);
  w.reply();
  expect(w.queue.map(j => j.tick)).toEqual([60, 72]);
  w.reply();
  await waiting;
  stream.request([], 78, 8, 0);
  const last = stream.ready;
  stream.dispose();
  await last;
  w.reply();
  expect(w.terminated).toBe(true);
  expect(shown).toEqual([60, 72]);
});
test('a failed worker releases screenshot readiness and asks for a synchronous refresh', async () => {
  vi.stubGlobal('Worker', FakeWorker);
  const fallback = vi.fn();
  const stream = new TrackStream(vi.fn(), fallback);
  stream.request([], 60, 0, 0);
  const waiting = stream.ready;
  FakeWorker.live.onerror?.();
  await waiting;
  expect(fallback).toHaveBeenCalledOnce();
  expect(FakeWorker.live.terminated).toBe(true);
});
