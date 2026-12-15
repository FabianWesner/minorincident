import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, test, vi } from 'vitest';
import { gzipSync } from 'three/addons/libs/fflate.module.js';
import { newCampaign, type CampaignSave } from '../../src/sim/progression/Campaign';
import { SAVE_KEY, SaveStore, decodeSave, encodeSave, saveGzip, type DeferredSaveHost } from '../../src/sim/progression/Save';

/** g-save-hitch: story-beat autosaves persist after the frame (SaveStore.queue), the large record gzipped off the main thread. */
function memory() {
  const items = new Map<string, string>();
  return {
    items,
    storage: { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v), removeItem: (k: string) => void items.delete(k) },
  };
}
function host() {
  const tasks: (() => void)[] = [],
    jobs: { bytes: Uint8Array; done: (error: unknown, gz?: Uint8Array) => void }[] = [],
    errors: unknown[] = [];
  const deferred: DeferredSaveHost = {
    schedule: task => void tasks.push(task),
    compress: (bytes, done) => void jobs.push({ bytes, done }),
    onError: error => void errors.push(error),
  };
  return { deferred, tasks, jobs, errors, run: () => tasks.splice(0).forEach(task => task()) };
}
/** An L9 crash record written by PROD batch 60: above the 64 KiB compression threshold. */
function large(): CampaignSave {
  const loaded = decodeSave(gunzipSync(readFileSync(new URL('../fixtures/saves/compat/b60-l9-crash-driving.json.gz', import.meta.url))).toString('utf8'));
  if (loaded.status !== 'ok') throw new Error('fixture');
  return loaded.save;
}

test('queued autosaves write once after the frame, newest state, same record as a synchronous write', () => {
  const small = newCampaign('female', 7);
  expect(encodeSave(small).length).toBeLessThan(65536);
  const sync = memory(),
    deferredMemory = memory(),
    h = host();
  const store = new SaveStore(deferredMemory.storage, h.deferred);
  const first = structuredClone(small);
  const second = structuredClone(small);
  second.usage['weapon.bat'] = 3;
  expect(store.queue(first)).toBe(true);
  expect(store.queue(second)).toBe(true);
  expect(h.tasks).toHaveLength(1);
  expect(store.pending).toBe(true);
  expect(deferredMemory.items.size, 'nothing is stored inside the simulation frame').toBe(0);
  h.run();
  expect(store.pending).toBe(false);
  new SaveStore(sync.storage).write(second);
  expect(deferredMemory.items.get(SAVE_KEY)).toBe(sync.items.get(SAVE_KEY));
  // Without a host (tests, tools) queue is the synchronous write.
  const plain = memory();
  new SaveStore(plain.storage).queue(second);
  expect(plain.items.get(SAVE_KEY)).toBe(sync.items.get(SAVE_KEY));
});

test('a large record is gzipped by the host, lands byte-identical, and a newer write wins over a late result', () => {
  const save = large();
  const record = encodeSave(save);
  expect(record.startsWith('minor-incident.gzip1:')).toBe(true);
  const m = memory(),
    h = host();
  const store = new SaveStore(m.storage, h.deferred);
  store.queue(save);
  h.run();
  expect(h.jobs).toHaveLength(1);
  expect(store.pending).toBe(true);
  expect(m.items.size).toBe(0);
  const job = h.jobs.pop()!;
  job.done(null, gzipSync(job.bytes, saveGzip));
  expect(m.items.get(SAVE_KEY), 'same codec, same bytes as SaveStore.write').toBe(record);
  expect(decodeSave(m.items.get(SAVE_KEY)!)).toMatchObject({ status: 'ok' });

  // A synchronous write (menu, settings, level complete) while the worker runs: the late result is dropped.
  store.queue(save);
  h.run();
  const late = h.jobs.pop()!;
  const newer = structuredClone(save);
  newer.usage['weapon.bat'] = 9;
  expect(store.write(newer)).toBe(true);
  late.done(null, gzipSync(late.bytes, saveGzip));
  expect(m.items.get(SAVE_KEY)).toBe(encodeSave(newer));

  // Worker failure: the synchronous codec, still outside the frame.
  store.queue(save);
  h.run();
  h.jobs.pop()!.done(new Error('no worker'));
  expect(m.items.get(SAVE_KEY)).toBe(record);
});

test('flush, load and clear settle pending saves; a rejected autosave keeps the stored campaign', () => {
  const save = large();
  const m = memory(),
    h = host();
  const store = new SaveStore(m.storage, h.deferred);
  // Page hide while compressing: persisted synchronously; the worker result arrives late and is ignored.
  store.queue(save);
  h.run();
  expect(store.flush()).toBe(true);
  expect(m.items.get(SAVE_KEY)).toBe(encodeSave(save));
  const stale = h.jobs.pop()!;
  const before = m.items.get(SAVE_KEY);
  stale.done(null, new Uint8Array([1, 2, 3]));
  expect(m.items.get(SAVE_KEY)).toBe(before);

  // Reading the save (menu Continue) first persists a queued autosave.
  const newer = structuredClone(save);
  newer.usage['weapon.bat'] = 4;
  store.queue(newer);
  const loaded = store.load();
  expect(loaded.status === 'ok' && loaded.save.usage['weapon.bat']).toBe(4);
  h.run();
  expect(h.jobs).toHaveLength(0);

  // Clearing the campaign drops a queued autosave instead of resurrecting it.
  store.queue(newer);
  store.clear();
  h.run();
  expect(m.items.has(SAVE_KEY)).toBe(false);

  // An invalid queued save is reported and never replaces the stored campaign.
  store.write(save);
  const stored = m.items.get(SAVE_KEY);
  store.queue({ ...save, version: 2 } as unknown as CampaignSave);
  h.run();
  expect(h.errors).toHaveLength(1);
  expect(m.items.get(SAVE_KEY)).toBe(stored);
});

test('Game autosaves capture the campaign at the event and persist it after the frame', async () => {
  const { Game } = await import('../../src/game/Game');
  const m = memory(),
    h = host();
  const campaign = newCampaign('male', 3);
  const context = { campaign, appliedCampaign: null, world: { systems: {}, entities: new Map() }, loading: false, saves: new SaveStore(m.storage, h.deferred) };
  expect(Game.prototype.saveCampaign.call(context as never, false, true)).toBe(true);
  campaign.usage['weapon.bat'] = 5; // A later attack in the same frame belongs to the next save.
  h.run();
  const stored = decodeSave(m.items.get(SAVE_KEY)!);
  expect(stored.status === 'ok' && stored.save.usage['weapon.bat']).toBeUndefined();
  // Settings and menu saves stay synchronous.
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  expect(Game.prototype.saveCampaign.call(context as never)).toBe(true);
  log.mockRestore();
  const now = decodeSave(m.items.get(SAVE_KEY)!);
  expect(now.status === 'ok' && now.save.usage['weapon.bat']).toBe(5);
});

test('a newer autosave stored on the synchronous path retires an older one still compressing (review P1)', () => {
  const a = large(),
    b = newCampaign('female', 11);
  const m = memory(),
    h = host();
  const store = new SaveStore(m.storage, h.deferred);
  store.queue(a);
  h.run(); // A goes to the worker.
  const lateA = h.jobs.pop()!;
  store.queue(b);
  h.run(); // B is small: stored in its idle callback while A still compresses.
  expect(m.items.get(SAVE_KEY)).toBe(encodeSave(b));
  expect(store.pending, 'A no longer waits for storage').toBe(false);
  lateA.done(null, gzipSync(lateA.bytes, saveGzip));
  expect(store.flush()).toBe(true);
  expect(store.load()).toMatchObject({ status: 'ok', save: { seed: 11 } });
  expect(m.items.get(SAVE_KEY)).toBe(encodeSave(b));

  // A rejected immediate save or autosave keeps a pending autosave (review P3).
  store.queue(a);
  h.run();
  const pendingA = h.jobs.pop()!;
  expect(() => store.write({ ...b, version: 2 } as unknown as CampaignSave)).toThrow();
  store.queue({ ...b, version: 2 } as unknown as CampaignSave);
  h.run();
  expect(store.pending).toBe(true);
  pendingA.done(null, gzipSync(pendingA.bytes, saveGzip));
  expect(m.items.get(SAVE_KEY)).toBe(encodeSave(a));
});
