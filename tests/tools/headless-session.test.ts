// Headless game session (tools/headless/session.ts) on a real level: agent controls move the courier through the
// production sim, observations report what the HUD would, the protocol answers errors as data, and a mid-level snapshot
// restores to the same place. The short per-level runs live in headless-levels.test.ts.
import { afterAll, describe, expect, test } from 'vitest';
import { HeadlessGame } from '../../tools/headless/session';
import { handle } from '../../tools/headless/protocol';
import { stateHash } from '../../src/sim/world/stateHash';

const game = new HeadlessGame();
afterAll(() => game.dispose());

describe('headless session (L1)', () => {
  test('load reports the opening objective, the courier and nearby actors', async () => {
    const o = await game.load({ level: 'L1', seed: 1 });
    expect(o.level).toBe('L1');
    expect(o.phase).toBe('playing');
    expect(o.objective?.text).toBeTruthy();
    expect(o.objective?.target).not.toBeNull();
    expect(o.player?.hp).toBeGreaterThan(0);
    expect(o.player?.vehicle).toBeNull();
    expect(o.actors.length).toBeGreaterThan(0);
    expect(o.actors.every((a, i) => i === 0 || o.actors[i - 1]!.d <= a.d)).toBe(true);
    expect(game.checkpoints().ids.length).toBeGreaterThan(0);
  });

  test('moving toward the objective marker closes the distance; until=arrive can stop a step early', async () => {
    const start = game.observe();
    const target = start.objective!.target!;
    const after = game.step({ moveTo: target }, 180, ['arrive']);
    expect(after.ran).toBeGreaterThan(0);
    expect(after.ran).toBeLessThanOrEqual(180);
    expect(after.objective!.distance!).toBeLessThan(start.objective!.distance! - 3);
    expect(after.tick).toBe(start.tick + after.ran);
  });

  test('a snapshot restores the courier at the same place and tick', async () => {
    game.step({ move: 'E' }, 30);
    const before = game.observe();
    const snapshot = game.snapshot();
    game.step({ move: 'W' }, 60);
    const restored = await game.restore(snapshot);
    expect(restored.level).toBe('L1');
    expect(restored.player!.x).toBeCloseTo(before.player!.x, 1);
    expect(restored.player!.z).toBeCloseTo(before.player!.z, 1);
    expect(restored.objective?.step).toBe(before.objective?.step);
  });

  test('protocol: errors come back as data, observe and speed answer', async () => {
    expect(await handle(game, { cmd: 'nope' })).toMatchObject({ ok: false, error: expect.stringMatching(/unknown cmd/) });
    expect(await handle(game, { cmd: 'step', controls: { fly: true } })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/unknown control/),
    });
    expect(await handle(game, { cmd: 'retry' })).toMatchObject({ ok: false, error: expect.stringMatching(/retry needs phase retry/) });
    expect(await handle(game, { cmd: 'load', level: 'L99' })).toMatchObject({ ok: false });
    expect(await handle(game, { cmd: 'observe' })).toMatchObject({ ok: true, level: 'L1', phase: 'playing' });
    const speed = await handle(game, { cmd: 'speed' });
    expect(speed).toMatchObject({ ok: true });
    expect((speed as unknown as { ticks: number }).ticks).toBeGreaterThan(0);
  });

  test('the level bot plays and hands control back', async () => {
    await game.load({ level: 'L1', seed: 1 });
    const o = game.bot(600);
    expect(o.ran).toBe(600);
    expect(o.events.some(e => e.e === 'objective.completed' || e.e === 'dialogue.line') || o.objective !== null).toBe(true);
    game.releaseBot();
    const next = game.step({ move: 'stop' }, 1);
    expect(next.ran).toBe(1);
  });
});

describe('determinism', () => {
  test('same level, seed and inputs give the same observations', async () => {
    const play = async () => {
      const g = new HeadlessGame();
      try {
        let o = await g.load({ level: 'L1', seed: 3 });
        const trace: unknown[] = [];
        for (let i = 0; i < 8; i++) {
          o = g.step(o.objective?.target ? { routeTo: o.objective.target, ...(i % 4 === 3 ? { interact: true } : {}) } : { move: 'E' }, 45);
          trace.push(o);
        }
        return JSON.stringify(trace);
      } finally {
        g.dispose();
      }
    };
    expect(await play()).toBe(await play());
  });
});

describe('start anywhere', () => {
  test('an authored checkpoint and save overrides load through the game restore', async () => {
    const g = new HeadlessGame();
    try {
      const o = await g.load({ level: 'L5', seed: 1, checkpoint: 'survivor-3', character: 'male', gearTier: 4 });
      expect(o.checkpoint).toBe('survivor-3');
      expect(o.player).toMatchObject({ character: 'male', gearTier: 4 });
      expect(g.step({ move: 'E' }, 30).player!.x).toBeGreaterThan(o.player!.x);
      await expect(g.load({ level: 'L5', checkpoint: 'nowhere' })).rejects.toThrow(/Unknown checkpoint/);
    } finally {
      g.dispose();
    }
  });
});

describe('player-faithful observation', () => {
  test('visibility filters and wall distances only read the world', async () => {
    const play = async (filter: 'all' | 'screen' | 'sight') => {
      const g = new HeadlessGame();
      g.observeOptions.filter = filter;
      try {
        let o = await g.load({ level: 'L1', seed: 2 });
        for (let i = 0; i < 6; i++) o = g.step(o.objective?.target ? { routeTo: o.objective.target } : {}, 40);
        return { o, hash: stateHash(g.world!.getState()) };
      } finally {
        g.dispose();
      }
    };
    const all = await play('all'),
      sight = await play('sight');
    expect(sight.hash).toBe(all.hash);
    expect(sight.o.actors.length).toBeLessThanOrEqual(all.o.actors.length);
    expect(sight.o.actors.every(a => all.o.actors.some(b => b.id === a.id))).toBe(true);
    const open = all.o.open!;
    expect(Object.keys(open)).toEqual(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']);
    expect(Object.values(open).every(m => m >= 0 && m <= 20)).toBe(true);
  });
});
