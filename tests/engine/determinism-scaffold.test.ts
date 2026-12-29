// Wave 3 K (docs/process/core-systems-design.md §3): per-entity RNG streams, agent identity, and the per-request A*
// state behind the fair PathQueue the infected routes use (F2).
import { describe, expect, it } from 'vitest';
import { Rng, draw, entityStream, seedOf } from '../../src/core/Rng';
import { goldenAngle, onBeat, personal, personalHash, phaseOf, sideOf, type AgentIdentity } from '../../src/core/agent';
import { personal as groupPersonal } from '../../src/sim/group/groupNature';
import { AgentKeys } from '../../src/sim/world/AgentKeys';
import type { EntitySnapshot } from '../../src/sim/world/types';
import { PathSearch } from '../../src/sim/nav/SearchState';
import { NavGrid } from '../../src/sim/nav/NavGrid';
import { PathQueue } from '../../src/sim/nav/PathQueue';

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
  it('search() finds the same path as path(), in one call or in slices interleaved with other searches', () => {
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
    const other = new PathSearch();
    while (state === 'partial') {
      // Other callers use the shared workspace between slices (one-shot path, another resumable search).
      if (calls % 2) nav.path(nav.cell(-8, 8), nav.cell(-8, -8), [], 30);
      else nav.search(other, nav.cell(8, 8), nav.cell(8, -8), 5, []);
      state = nav.search(s, from, to, 7, sliced);
      calls++;
    }
    expect(state).toBe('found');
    expect(calls).toBeGreaterThan(3);
    expect(sliced).toEqual(expected);
  });
  it('path() keeps no state between calls: a budget too small for the route never finds it', () => {
    const nav = grid(),
      [from, to] = route(nav);
    let found = false;
    for (let i = 0; !found && i < 50; i++) found = nav.path(from, to, [], 5);
    expect(found).toBe(false);
  });
  it('a failed search keeps its explored pocket; escapeCell reads only that set', () => {
    // A closed 3 x 3 m box beside open ground: the search from inside fails, and the escape cell lies outside the box.
    const nav = new NavGrid(
      { width: 20, depth: 20 },
      [
        { x: 0, y: 1, z: -2, halfX: 2, halfY: 1, halfZ: 0.25 },
        { x: 0, y: 1, z: 2, halfX: 2, halfY: 1, halfZ: 0.25 },
        { x: -2, y: 1, z: 0, halfX: 0.25, halfY: 1, halfZ: 2 },
        { x: 2, y: 1, z: 0, halfX: 0.25, halfY: 1, halfZ: 2 },
      ],
      0.3,
      { x: 0, z: 0 },
    );
    const s = new PathSearch();
    expect(nav.search(s, nav.cell(0, 0), nav.cell(6, 6), Infinity, [])).toBe('failed');
    expect(s.cells.length).toBeGreaterThan(4);
    expect(s.size).toBe(s.cells.length);
    // Another search in between does not change what the failed request explored.
    nav.path(nav.cell(6, -6), nav.cell(-6, -6), [], Infinity);
    const outside = nav.escapeCell({ x: 0, z: 0 }, 0, 6, s);
    expect(s.cells).not.toContain(outside);
    expect(nav.escapeCell({ x: 0, z: 0 }, 0, 6, null), 'without an explored set the nearest cell inside the box').not.toBe(outside);
  });
  it('a blocked goal fails without a search', () => {
    const nav = grid();
    expect(nav.search(new PathSearch(), nav.cell(-6, 0), nav.cell(0, 0), Infinity, [])).toBe('failed');
  });
});

describe('PathQueue', () => {
  it('serves oldest first and only spends the lane budget', () => {
    const nav = grid(),
      queue = new PathQueue({ crowd: { perRequest: 40, lane: 40 }, wide: { perRequest: 0, lane: 0 } });
    queue.request(9, 'crowd', nav, nav.cell(-6, 2), nav.cell(6, 2), 3);
    queue.request(2, 'crowd', nav, nav.cell(-6, 0), nav.cell(6, 0), 3);
    queue.request(1, 'crowd', nav, nav.cell(-6, -2), nav.cell(6, -2), 5);
    expect(queue.pending().map(r => r.owner)).toEqual([2, 9, 1]);
    queue.serve(5);
    expect(queue.pending().map(r => r.status)).toEqual(['searching', 'queued', 'queued']);
    let tick = 6;
    while (queue.pending().length && tick < 200) {
      for (const owner of [1, 2, 9]) queue.get(owner, tick);
      queue.serve(tick++);
    }
    expect(queue.pending().length).toBe(0);
    const expected: number[] = [];
    nav.path(nav.cell(-6, 0), nav.cell(6, 0), expected, Infinity);
    const request = queue.take(2, tick)!;
    expect(request.status).toBe('found');
    expect(request.path).toEqual(expected);
    expect(queue.take(2, tick)).toBeUndefined();
  });
  it('each request expands by its own allowance: a newer request never delays an older one', () => {
    const nav = grid(),
      alone = new PathQueue({ crowd: { perRequest: 10, lane: 30 }, wide: { perRequest: 0, lane: 0 } }),
      crowded = new PathQueue({ crowd: { perRequest: 10, lane: 30 }, wide: { perRequest: 0, lane: 0 } });
    alone.request(4, 'crowd', nav, nav.cell(-6, 0), nav.cell(6, 0), 1);
    crowded.request(4, 'crowd', nav, nav.cell(-6, 0), nav.cell(6, 0), 1);
    crowded.request(3, 'crowd', nav, nav.cell(-6, 2), nav.cell(6, 2), 2);
    const doneAt = (queue: PathQueue) => {
      for (let tick = 2; tick < 200; tick++) {
        queue.get(3, tick);
        if (queue.get(4, tick)!.status === 'found') return tick;
        queue.serve(tick);
      }
      return -1;
    };
    expect(doneAt(crowded)).toBe(doneAt(alone));
  });
  it('under the lane cap a far request, even an older one, never delays a request nearer the focus', () => {
    const nav = grid(),
      focus = { x: -30, z: 0 },
      alone = new PathQueue({ crowd: { perRequest: 10, lane: 10 }, wide: { perRequest: 0, lane: 0 } }),
      crowded = new PathQueue({ crowd: { perRequest: 10, lane: 10 }, wide: { perRequest: 0, lane: 0 } });
    // Owner 3 starts 36 m from the focus (band 1) and asked first; owner 4 starts 24 m away (band 0).
    crowded.request(3, 'crowd', nav, nav.cell(6, 2), nav.cell(-6, 2), 1);
    alone.request(4, 'crowd', nav, nav.cell(-6, 0), nav.cell(6, 0), 2);
    crowded.request(4, 'crowd', nav, nav.cell(-6, 0), nav.cell(6, 0), 2);
    const doneAt = (queue: PathQueue) => {
      for (let tick = 2; tick < 200; tick++) {
        queue.get(3, tick);
        if (queue.get(4, tick)!.status === 'found') return tick;
        queue.serve(tick, focus);
      }
      return -1;
    };
    expect(doneAt(crowded)).toBe(doneAt(alone));
    expect(crowded.get(3, 200)?.status, 'the far request is still served once the near one is done').not.toBe('queued');
  });
  it('request() replaces the owner request; cancel, clear and idle owners drop it', () => {
    const nav = grid(),
      queue = new PathQueue({ crowd: { perRequest: 10, lane: 10 }, wide: { perRequest: 0, lane: 0 } });
    const first = queue.request(1, 'crowd', nav, nav.cell(-6, 0), nav.cell(6, 0), 1);
    const second = queue.request(1, 'crowd', nav, nav.cell(-6, 0), nav.cell(6, 4), 4);
    expect(second).not.toBe(first);
    expect(queue.pending()).toEqual([second]);
    queue.cancel(1);
    expect(queue.get(1, 4)).toBeUndefined();
    expect(queue.pending().length).toBe(0);
    queue.request(2, 'crowd', nav, nav.cell(-6, 0), nav.cell(6, 0), 10);
    queue.serve(71);
    expect(queue.get(2, 71), 'nobody asked for 61 ticks').toBeUndefined();
    queue.request(3, 'crowd', nav, nav.cell(-6, 0), nav.cell(6, 0), 10);
    queue.clear();
    expect(queue.pending().length).toBe(0);
  });
});
