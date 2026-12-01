/**
 * Tick-field coverage (core-systems design §7): every tick-like numeric field that appears in a live entity or mission
 * state must be named by its descriptor, either with a rebase rule or with an explicit `skip`/`manual` marker. A new
 * absolute-tick field therefore cannot silently miss checkpoint restore. Also pins the walker's guard semantics.
 */
import { describe, expect, it } from 'vitest';
import { emptyInput } from '../../src/input/InputFrame';
import { rebaseTicks, tickFields, type AnyTickSpec } from '../../src/core/ticks';
import { entityTicks } from '../../src/sim/world/types';
import { missionStateTicks } from '../../src/sim/missions/types';
import { l1Ticks } from '../../src/levels/L1/state';
import { l2Ticks } from '../../src/levels/L2/state';
import { l3Ticks } from '../../src/levels/L3/state';
import { l4Ticks } from '../../src/levels/L4/state';
import { l5Ticks } from '../../src/levels/L5/state';
import { l6Ticks } from '../../src/levels/L6/state';
import { loadLevel, runnerLevels } from '../../tools/sim-runner/levels';

/** Names that hold an absolute sim tick by convention. */
const tickName = /(At|Until|Tick|Ready|Started|Expiry|Next)$|^(at|until|tick|started|start|expires|nextDot|entered|next)$/;
type Fields = Readonly<Record<string, AnyTickSpec>>;

/** Level states whose restore is still hand-written (lanes C/N move their follower/boarding parts first). */
const pendingLevelStates = new Set(['l7', 'l8', 'l9']);
const levelTicks: Record<string, Fields> = { l1: l1Ticks, l2: l2Ticks, l3: l3Ticks, l4: l4Ticks, l5: l5Ticks, l6: l6Ticks } as never;

function uncovered(value: unknown, fields: Fields | undefined, path: string, out: Set<string>): void {
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    const spec = fields?.[key];
    const p = `${path}.${key}`;
    if (typeof spec === 'string') continue;
    if (typeof child === 'number') {
      if (tickName.test(key) && spec === undefined) out.add(p);
    } else if (Array.isArray(child)) {
      const each = spec?.each;
      for (const item of child) {
        if (typeof item === 'number') {
          if (tickName.test(key) && each === undefined) out.add(`${p}[]`);
        } else if (typeof each !== 'string') uncovered(item, each?.obj, `${p}[]`, out);
      }
    } else if (child && typeof child === 'object') {
      if (spec?.values !== undefined) {
        const values = spec.values;
        for (const item of Object.values(child))
          if (typeof item === 'number') continue;
          else if (typeof values !== 'string') uncovered(item, values.obj, `${p}{}`, out);
      } else uncovered(child, spec?.obj, p, out);
    }
  }
}

describe('tick descriptors', () => {
  it('rebaseTicks applies each guard exactly like the former hand lists', () => {
    const v = {
      a: 0,
      t: 0,
      t2: 5,
      d: undefined as number | undefined,
      d2: 0,
      n: null as number | null,
      g: -1,
      g2: 0,
      p: 0,
      p2: 3,
      m: Number.MAX_SAFE_INTEGER,
      m2: 7,
      s: 9,
      o: { at: 1 } as { at: number } | null,
      o2: null as { at: number } | null,
      list: [{ at: 1 }, { at: 2 }],
      nums: [0, 4],
      rec: { 3: 10, 8: 20 } as Record<number, number>,
    };
    rebaseTicks(
      v,
      tickFields<typeof v>({
        a: 'always',
        t: 'truthy',
        t2: 'truthy',
        d: 'defined',
        d2: 'defined',
        n: 'nonNull',
        g: 'gte0',
        g2: 'gte0',
        p: 'gt0',
        p2: 'gt0',
        m: 'belowMax',
        m2: 'belowMax',
        s: 'skip',
        o: { obj: { at: 'always' } },
        o2: { obj: { at: 'always' } },
        list: { each: { obj: { at: 'always' } } },
        nums: { each: 'truthy' },
        rec: { values: 'always' },
      }),
      100,
    );
    expect(v).toEqual({
      a: 100,
      t: 0,
      t2: 105,
      d: undefined,
      d2: 100,
      n: null,
      g: -1,
      g2: 100,
      p: 0,
      p2: 103,
      m: Number.MAX_SAFE_INTEGER,
      m2: 107,
      s: 9,
      o: { at: 101 },
      o2: null,
      list: [{ at: 101 }, { at: 102 }],
      nums: [0, 104],
      rec: { 3: 110, 8: 120 },
    });
  });

  it('the coverage walk reports unnamed tick fields and honours skip markers', () => {
    const out = new Set<string>();
    const sample = { c: { fooAt: 1, speed: 2, list: [{ until: 3 }], human: { seenTick: 4 } }, d: { started: 5 } };
    uncovered(sample, { c: { obj: { human: 'skip' } } } as Fields, 'v', out);
    expect([...out].sort()).toEqual(['v.c.fooAt', 'v.c.list[].until', 'v.d.started']);
  });

  it('every tick-like field of live entities and mission states has a descriptor entry', { timeout: 300_000 }, async () => {
    const missing = new Set<string>();
    for (const level of runnerLevels) {
      const world = await loadLevel(level, 1);
      for (let i = 0; i <= 900; i++) {
        if (i % 150 === 0) {
          const state = world.getState();
          for (const e of state.entities) uncovered(e, entityTicks as Fields, 'entity', missing);
          const mission = state.mission as Record<string, unknown> | null;
          if (mission && 'steps' in mission) {
            const top: Record<string, AnyTickSpec> = { ...(missionStateTicks as Fields) };
            for (const key of Object.keys(mission))
              if (levelTicks[key]) top[key] = { obj: levelTicks[key] };
              else if (pendingLevelStates.has(key)) top[key] = 'manual';
            uncovered(mission, top, 'mission', missing);
          }
        }
        world.applyInput(emptyInput(), 'keyboard');
        world.update();
      }
    }
    expect([...missing].sort()).toEqual([]);
  });
});
