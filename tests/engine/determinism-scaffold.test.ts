// Wave 3 K P1 scaffolding (docs/process/core-systems-design.md §3): per-entity RNG streams, agent identity, and the
// per-request A* state behind the future fair PathQueue. Nothing here is used by the simulation yet.
import { describe, expect, it } from 'vitest';
import { Rng, draw, entityStream, seedOf } from '../../src/core/Rng';
import { goldenAngle, onBeat, personal, personalHash, phaseOf, sideOf, type AgentIdentity } from '../../src/core/agent';
import { personal as groupPersonal } from '../../src/sim/outbreak/groupNature';
import { AgentKeys } from '../../src/sim/world/AgentKeys';
import type { EntitySnapshot } from '../../src/sim/world/types';
import { NavGrid, PathSearch } from '../../src/sim/ai/NavGrid';
import { PathQueue } from '../../src/sim/steering/PathQueue';

const record = () => ({ id: 0 }) as unknown as EntitySnapshot;
/** 20 x 20 m with a wall the route must go around. */
const grid = () => new NavGrid({ width: 20, depth: 20 }, [{ x: 0, y: 1, z: 0, halfX: 0.5, halfY: 1, halfZ: 7 }], 0.5, { x: 0, z: 0 });

describe('per-entity RNG streams', () => {
  it('draw() on a seeded holder reproduces the Rng stream with the same key', () => {
    const rng = new Rng(7, 'infected:3'),
      holder = { rng: seedOf(7, 'infected:3') };
    for (let i = 0; i < 50; i++) expect(draw(holder)).toBe(rng.next());
    expect(holder.rng).toBe(rng.snapshot().state);
  });
  it('entityStream is a RandomSource over the holder field', () => {
    const a = { rng: 123 },
      b = { rng: 123 };
    const stream = entityStream(a);
    for (let i = 0; i < 5; i++) expect(stream.next()).toBe(draw(b));
    expect(a.rng).toBe(b.rng);
  });
});

describe('agent identity', () => {
  it('keys are per-system ordinals, independent of other systems', () => {
    const keys = new AgentKeys();
    const i0 = keys.assign(record(), 'infected', 1);
    keys.assign(record(), 'civilian', 1);
    keys.assign(record(), 'civilian', 1);
    const i1 = keys.assign(record(), 'infected', 1);
    const alone = new AgentKeys();
    alone.assign(record(), 'infected', 1);
    expect(alone.assign(record(), 'infected', 1)).toEqual(i1);
    expect(i0.key).not.toBe(i1.key);
    expect(keys.snapshot()).toMatchObject({ infected: 2, civilian: 2, ally: 0 });
  });
  it('pool reuse gets a fresh identity; reset and restore rewind the ordinals', () => {
    const keys = new AgentKeys(),
      e = record();
    const first = keys.assign(e, 'infected', 4);
    const second = keys.assign(e, 'infected', 4);
    expect(keys.of(e)).toBe(second);
    expect(second.key).not.toBe(first.key);
    const saved = keys.snapshot();
    keys.assign(record(), 'infected', 4);
    keys.restore(saved);
    expect(keys.assign(record(), 'infected', 4).key).toBe(2);
    keys.reset();
    expect(keys.assign(record(), 'infected', 4)).toEqual(first);
  });
  it('beats, sides and personal values are stable functions of the key', () => {
    const a: AgentIdentity = { key: 5, rng: 0, look: 5 };
    const phase = phaseOf(a, 6);
    expect(phase).toBeGreaterThanOrEqual(0);
    expect(phase).toBeLessThan(6);
    const beats = Array.from({ length: 12 }, (_, t) => onBeat(a, t, 6)).filter(Boolean).length;
    expect(beats).toBe(2);
    expect([1, -1]).toContain(sideOf(a));
    expect(personal(a, 3)).toBe(personalHash(5, 3));
    expect(personalHash(17, 9)).toBe(groupPersonal(17, 9));
    expect(goldenAngle(a)).toBeCloseTo(5 * 2.399963);
  });
});

describe('per-request A* state', () => {
  const route = (nav: NavGrid) => [nav.cell(-6, 0), nav.cell(6, 0)] as const;
  it('search() finds the same path as path(), in one call or in slices', () => {
    const nav = grid(),
      [from, to] = route(nav);
    const expected: number[] = [];
    expect(nav.path(from, to, expected, Infinity)).toBe(true);
    const whole: number[] = [];
    expect(nav.search(new PathSearch(), from, to, Infinity, whole)).toBe('found');
    expect(whole).toEqual(expected);
    const s = new PathSearch(),
      sliced: number[] = [];
    let state = nav.search(s, from, to, 7, sliced),
      calls = 1;
    while (state === 'partial') {
      // Another caller uses the shared workspace between slices.
      nav.path(nav.cell(-8, 8), nav.cell(-8, -8), [], 30);
      state = nav.search(s, from, to, 7, sliced);
      calls++;
    }
    expect(state).toBe('found');
    expect(calls).toBeGreaterThan(3);
    expect(sliced).toEqual(expected);
  });
  it('search() leaves a parked path() request intact', () => {
    const nav = grid(),
      [from, to] = route(nav);
    const expected: number[] = [];
    nav.path(from, to, expected, Infinity);
    const result: number[] = [];
    let found = nav.path(from, to, result, 5);
    nav.search(new PathSearch(), nav.cell(8, 8), nav.cell(8, -8), Infinity, []);
    for (let i = 0; !found && i < 500; i++) found = nav.path(from, to, result, 5);
    expect(found).toBe(true);
    expect(result).toEqual(expected);
  });
  it('a blocked goal fails without a search', () => {
    const nav = grid();
    expect(nav.search(new PathSearch(), nav.cell(-6, 0), nav.cell(0, 0), Infinity, [])).toBe('failed');
  });
});

describe('PathQueue', () => {
  it('serves oldest first and only spends the lane budget', () => {
    const nav = grid(),
      queue = new PathQueue({ crowd: nav, wide: null }, { crowd: 40, wide: 0, slice: 10 });
    const a = {},
      b = {},
      c = {};
    queue.request(b, 9, 'crowd', nav.cell(-6, 2), nav.cell(6, 2), 3);
    queue.request(a, 2, 'crowd', nav.cell(-6, 0), nav.cell(6, 0), 3);
    queue.request(c, 1, 'crowd', nav.cell(-6, -2), nav.cell(6, -2), 5);
    expect(queue.pending().map(r => r.owner)).toEqual([2, 9, 1]);
    queue.serve();
    expect(queue.pending().every(r => r.status === 'searching')).toBe(true);
    let ticks = 1;
    while (queue.pending().length && ticks < 200) {
      queue.serve();
      ticks++;
    }
    expect(queue.pending().length).toBe(0);
    const expected: number[] = [];
    nav.path(nav.cell(-6, 0), nav.cell(6, 0), expected, Infinity);
    const request = (a as { request?: { status: string; path: number[] } }).request!;
    expect(request.status).toBe('found');
    expect(request.path).toEqual(expected);
  });
  it('request() is idempotent for the same goal and replaces a changed one', () => {
    const nav = grid(),
      queue = new PathQueue({ crowd: nav, wide: null }, { crowd: 10, wide: 0, slice: 5 });
    const route: { request?: ReturnType<PathQueue['request']> } = {};
    const first = queue.request(route, 1, 'crowd', nav.cell(-6, 0), nav.cell(6, 0), 1);
    expect(queue.request(route, 1, 'crowd', nav.cell(-6, 0), nav.cell(6, 0), 4)).toBe(first);
    const second = queue.request(route, 1, 'crowd', nav.cell(-6, 0), nav.cell(6, 4), 4);
    expect(second).not.toBe(first);
    expect(queue.pending()).toEqual([second]);
    queue.cancel(route);
    expect(route.request).toBeUndefined();
    expect(queue.pending().length).toBe(0);
  });
});
