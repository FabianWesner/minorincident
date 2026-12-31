/**
 * Tick-field coverage and the one rebase rule (core-systems design §7, flip F7): every tick-like numeric field that
 * appears in a live entity, the mission/level state or any checkpoint seam snapshot must be named by its descriptor
 * (`tick` or `notTick`), so a new absolute-tick field cannot silently miss checkpoint restore. A per-level round trip
 * checks that a restore keeps the age / remaining time of every tick field of the restored entities and level state.
 */
import { describe, expect, it } from 'vitest';
import { emptyInput } from '../../src/core/InputFrame';
import { rebaseTicks, tickFields, type AnyTickFields } from '../../src/core/ticks';
import { getEntityTicks } from '../../src/sim/world/entityTicks';
import { missionStateTicks } from '../../src/sim/missions/types';
import { checkpointSeams } from '../../src/sim/missions/checkpointSeams';
import { testInternals } from '../../src/sim/missions/Mission';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { runnerLevels } from '../../tools/sim-runner/levels';
import { loadLevel } from '../../tools/sim-runner/load';
import { preset } from '../../src/sim/progression/Campaign';
import { l9Of } from '../../src/levels/L9/access';
import { emptyBoarding, type BoardingState } from '../../src/sim/vehicles/Boarding';

/** Names that hold an absolute sim tick by convention. */
const tickName = /(At|Until|Tick|Ready|Started|Expiry|Next)$|^(at|until|tick|started|start|expires|nextDot|entered|next|due)$/;

function uncovered(value: unknown, fields: AnyTickFields | undefined, path: string, out: Set<string>): void {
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

const stateFields = (world: SimWorld): AnyTickFields => ({
  ...(missionStateTicks as AnyTickFields),
  ...((world.systems.missions?.controller?.stateTicks ?? {}) as AnyTickFields),
});

/** Tick-named fields the descriptors mark `notTick` (search probe indices). */
const notTickPath = /\.search\.(doubleBackAt|next)$|^seam:chunks\.tick$|^seam:megaPursuit\.(tick|routeAt)$/;
/** Every tick-named leaf with a set value (0 < v < MAX), as its offset from `now`. */
function ages(value: unknown, now: number, path: string, out: Map<string, number>): void {
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    const p = `${path}.${key}`;
    if (typeof child === 'number') {
      if (tickName.test(key) && !notTickPath.test(p) && child > 0 && child < Number.MAX_SAFE_INTEGER) out.set(p, child - now);
    } else ages(child, now, p, out);
  }
}

describe('tick descriptors', () => {
  it('rebaseTicks applies the one rule: 0 < v < MAX moves, unset/forever/notTick stay', () => {
    const v = {
      a: 5,
      zero: 0,
      neg: -1,
      far: -1e9,
      max: Number.MAX_SAFE_INTEGER,
      d: undefined as number | undefined,
      n: null as number | null,
      dur: 30,
      o: { at: 1 } as { at: number } | null,
      o2: null as { at: number } | null,
      list: [{ at: 1 }, { at: 0 }],
      nums: [0, 4],
      rec: { 3: 10, 8: 20 } as Record<number, number>,
    };
    rebaseTicks(
      v,
      tickFields<typeof v>({
        a: 'tick',
        zero: 'tick',
        neg: 'tick',
        far: 'tick',
        max: 'tick',
        d: 'tick',
        n: 'tick',
        dur: 'notTick',
        o: { obj: { at: 'tick' } },
        o2: { obj: { at: 'tick' } },
        list: { each: { obj: { at: 'tick' } } },
        nums: { each: 'tick' },
        rec: { values: 'tick' },
      }),
      100,
    );
    expect(v).toEqual({
      a: 105,
      zero: 0,
      neg: -1,
      far: -1e9,
      max: Number.MAX_SAFE_INTEGER,
      d: undefined,
      n: null,
      dur: 30,
      o: { at: 101 },
      o2: null,
      list: [{ at: 101 }, { at: 0 }],
      nums: [0, 104],
      rec: { 3: 110, 8: 120 },
    });
  });

  it('the coverage walk reports unnamed tick fields and honours notTick markers', () => {
    const out = new Set<string>();
    const sample = { c: { fooAt: 1, speed: 2, list: [{ until: 3 }], human: { seenTick: 4 } }, d: { started: 5 } };
    uncovered(sample, { c: { obj: { human: 'notTick' } } }, 'v', out);
    expect([...out].sort()).toEqual(['v.c.fooAt', 'v.c.list[].until', 'v.d.started']);
  });

  it(
    'every tick-like field of live entities, mission/level states and seam snapshots has a descriptor entry',
    { timeout: 300_000 },
    async () => {
      const missing = new Set<string>();
      for (const level of runnerLevels) {
        const world = await loadLevel(level, 1);
        try {
          for (let i = 0; i <= 900; i++) {
            if (i % 150 === 0) {
              const state = world.getState();
              for (const e of state.entities) uncovered(e, {
                ...(getEntityTicks() as AnyTickFields),
                ...(world.level?.actorTicks ? { levelActor: { obj: world.level.actorTicks as AnyTickFields } } : {}),
              }, 'entity', missing);
              if (world.systems.missions) uncovered(world.systems.missions.state, stateFields(world), 'mission', missing);
              for (const [name, seam] of checkpointSeams(world))
                uncovered(structuredClone(seam.snapshot()), seam.ticks as AnyTickFields | undefined, `seam:${name}`, missing);
            }
            world.applyInput(emptyInput(), 'keyboard');
            world.update();
          }
        } finally {
          world.dispose();
        }
      }
      expect([...missing].sort()).toEqual([]);
    },
  );
});

describe('checkpoint restore round trip', () => {
  it.each([...runnerLevels])(
    '%s: a checkpoint restore keeps every tick field of the restored entities and level state at its age',
    { timeout: 120_000 },
    async level => {
      const world = await loadLevel(level, 1);
      try {
        const step = (n: number) => {
          for (let i = 0; i < n; i++) {
            world.applyInput(emptyInput(), 'keyboard');
            world.update();
          }
        };
        step(600);
        const mission = world.systems.missions!,
          internals = testInternals(mission);
        internals.checkpoints.set('f7-probe', internals.capture());
        const before = new Map<string, number>();
        const saved = internals.checkpoints.get('f7-probe')!;
        for (const e of saved.entities) if (e.id !== 1) ages(e, saved.tick, `e${e.id}`, before);
        ages(saved.state, saved.tick, 'mission', before);
        for (const [name, snapshot] of Object.entries(saved.seams ?? {})) ages(snapshot, saved.tick, `seam:${name}`, before);
        step(301);
        mission.restore('f7-probe');
        const after = new Map<string, number>();
        for (const e of world.entities.values()) if (e.id !== 1) ages(e, world.tick, `e${e.id}`, after);
        ages(mission.state, world.tick, 'mission', after);
        for (const [name, seam] of checkpointSeams(world)) ages(seam.snapshot(), world.tick, `seam:${name}`, after);
        const moved = [...before]
          .filter(([path, age]) => after.has(path) && after.get(path) !== age)
          .map(([path, age]) => `${path}: ${age} -> ${after.get(path)}`);
        expect(moved).toEqual([]);
      } finally {
        world.dispose();
      }
    },
  );
});

/** Compare a captured level actor subtree with its restored form: tick-named leaves keep their age; every other leaf is identical. */
function levelActorDiffs(before: unknown, after: unknown, delta: number, path: string, out: string[]): void {
  if (typeof before === 'number' && typeof after === 'number') {
    const key = path.slice(path.lastIndexOf('.') + 1);
    const expected = tickName.test(key) && before > 0 && before < Number.MAX_SAFE_INTEGER ? before + delta : before;
    if (after !== expected) out.push(`${path}: ${before} -> ${after} (expected ${expected})`);
    return;
  }
  if (before && typeof before === 'object') {
    if (!after || typeof after !== 'object') {
      out.push(`${path}: ${JSON.stringify(before)} -> ${String(after)}`);
      return;
    }
    for (const key of Object.keys(before)) if (!(key in after)) out.push(`${path}.${key}: dropped`);
    for (const key of Object.keys(after)) if (!(key in before)) out.push(`${path}.${key}: unexpected`);
    for (const key of Object.keys(before))
      if (key in after)
        levelActorDiffs(
          (before as Record<string, unknown>)[key],
          (after as Record<string, unknown>)[key],
          delta,
          `${path}.${key}`,
          out,
        );
    return;
  }
  if (before !== after) out.push(`${path}: ${String(before)} -> ${String(after)}`);
}

describe('level actor state round trip', () => {
  it('L8: a checkpoint restore preserves every level actor field and its tick age', { timeout: 120_000 }, async () => {
    const world = await loadLevel('L8', 1);
    try {
      play(world, 600);
      const mission = world.systems.missions!,
        internals = testInternals(mission);
      const subject = world.entities.values().find(e => e.id !== 1);
      expect(subject, 'a non-player actor exists').toBeDefined();
      const actor = subject! as unknown as { levelActor?: unknown };
      const now = world.tick;
      // Every level actor field, with each deadline set so its age is observable across the restore.
      const planted = {
        l8Arena: {
          carrierTarget: subject!.id + 7,
          boss: {
            scattered: true,
            enraged: false,
            displayHp: 120,
            ledgeThrow: true,
            leaderEntered: false,
            followUpThrow: true,
            smashId: 'smash-probe',
            scavengeId: subject!.id + 3,
            scavengeProgress: { x: 1, z: 2, at: now - 10 },
            motionProgress: { x: 3, z: 4, at: now - 20 },
            approachProgress: { x: 5, z: 6, at: now - 30 },
            approach: 'gorilla.roar',
            pace: { x: 0.5, z: -0.5 },
            cover: { x: 7, z: 8, until: now + 40, hold: 12 },
            coverAt: now - 50,
            hpMark: { hp: 55, at: now - 60 },
            retaliateAt: now + 70,
            mateLunge: true,
            throwAt: { id: subject!.id + 9, x: 9, z: 10 },
            shakeHits: 4,
          },
          encounter: {
            arena: 'lion',
            slot: 2,
            engaged: true,
            exposedUntil: now + 80,
            readyAt: now + 90,
            roof: true,
            barrage: 3,
            hunt: { x: 11, z: 12, until: now + 100, flank: true, mate: false },
            traversal: { start: now - 110, from: { x: 13, y: 1, z: 14 }, to: { x: 15, y: 0, z: 16 }, roof: false },
          },
        },
      };
      actor.levelActor = structuredClone(planted);
      internals.checkpoints.set('r8-level-actor', internals.capture());
      play(world, 301);
      mission.restore('r8-level-actor');
      const restored = (world.entities.get(subject!.id) as unknown as { levelActor?: unknown }).levelActor;
      const diffs: string[] = [];
      levelActorDiffs(planted, restored, world.tick - now, 'levelActor', diffs);
      expect(diffs).toEqual([]);
    } finally {
      world.dispose();
    }
  });
});

/** Set tick fields of the entities (not the player), mission state and seams, as ages from `now`. */
function allAges(entities: Iterable<{ id: number }>, state: unknown, seams: Iterable<[string, unknown]>, now: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of entities) if (e.id !== 1) ages(e, now, `e${e.id}`, out);
  ages(state, now, 'mission', out);
  for (const [name, snapshot] of seams) ages(snapshot, now, `seam:${name}`, out);
  return out;
}
/** Fields whose age moved, or that became unset (except the restored infected's dropped straight-view route cache). */
const changed = (before: Map<string, number>, after: Map<string, number>) =>
  [...before]
    .filter(([path, age]) => (after.has(path) ? after.get(path) !== age : !/\.infected\.direct\.tick$/.test(path)))
    .map(([path, age]) => `${path}: ${age} -> ${after.get(path) ?? 'unset'}`);
const play = (world: SimWorld, n: number) => {
  for (let i = 0; i < n; i++) {
    world.applyInput(emptyInput(), 'keyboard');
    world.update();
  }
};

describe('live-save resume round trip', () => {
  it.each([...runnerLevels])(
    '%s: a resumed save continues the saved clock and keeps every set tick field at its age',
    { timeout: 120_000 },
    async level => {
      const world = await loadLevel(level, 1);
      let saved;
      try {
        play(world, 900);
        saved = JSON.parse(JSON.stringify(world.systems.missions!.saveResume()));
      } finally {
        world.dispose();
      }
      const before = allAges(saved.current.entities, saved.current.state, Object.entries(saved.current.seams ?? {}), saved.current.tick);
      const resumed = await loadLevel(level, 1);
      try {
        const mission = resumed.systems.missions!;
        mission.loadResume(saved);
        expect(resumed.tick, 'the resumed clock continues at the saved tick').toBe(saved.current.tick);
        const restored = new Set(saved.current.entities.map((e: { id: number }) => e.id));
        const live = [...resumed.entities.values()].filter(e => restored.has(e.id));
        const after = allAges(
          live,
          mission.state,
          [...checkpointSeams(resumed)].map(([name, seam]) => [name, seam.snapshot()]),
          resumed.tick,
        );
        // The corgi is set down beside the courier by design (Companion.respawnNear) and starts walking anew.
        const corgi = live.find(e => e.companion)?.id;
        before.delete(`e${corgi}.locomotion.updatedAt`);
        expect(changed(before, after)).toEqual([]);
      } finally {
        resumed.dispose();
      }
    },
  );

  it('L9: a crash resume continues the saved clock; the record keeps its ages', { timeout: 120_000 }, async () => {
    const world = await loadLevel('L9', 1, preset('L9-default'));
    let crash;
    try {
      play(world, 2400);
      crash = JSON.parse(JSON.stringify(l9Of(world.systems.missions!)!.save()));
    } finally {
      world.dispose();
    }
    const records = [crash.player, crash.vehicle, ...(crash.actors ?? [])];
    const before = new Map<string, number>();
    for (const e of records) ages(e, crash.tick, `e${e.id}`, before);
    const save = preset('L9-default');
    save.l9Crash = crash;
    const resumed = await loadLevel('L9', 1, save);
    try {
      expect(resumed.tick).toBeGreaterThanOrEqual(crash.tick);
      const after = new Map<string, number>();
      for (const e of records) ages(resumed.entities.get(e.id), resumed.tick, `e${e.id}`, after);
      // Ages measured right after the resume: the loader may have run a few ticks past the saved clock.
      const drift = resumed.tick - crash.tick;
      expect(changed(new Map([...before].map(([path, age]) => [path, age - drift])), after)).toEqual([]);
    } finally {
      resumed.dispose();
    }
  });
});

/** A boarding state with every tick stamp set `age` ticks before `now` (member 7 entering, member 8 stalled and jammed). */
function filledBoarding(now: number, age: number): BoardingState {
  const stall = (at: number) => ({ x: 1, z: 2, d: 3, at, strikes: 0 });
  return {
    ...emptyBoarding(),
    boarded: [5],
    entering: { 7: now - age },
    from: { 7: { x: 1, z: 2 } },
    lastEnterAt: now - age,
    since: now - age,
    progress: { 8: { stall: stall(now - age), jam: { stall: stall(now - age) } } },
  };
}
const boardingStamps = (b: BoardingState) => [b.entering[7], b.lastEnterAt, b.since, b.progress[8].stall?.at, b.progress[8].jam?.stall?.at];

describe('boarding state held inside a level snapshot', () => {
  it('L2: the crew/corgi boarding in state.l2.boarding keeps its age across a checkpoint restore', { timeout: 120_000 }, async () => {
    const world = await loadLevel('L2', 1);
    try {
      for (let i = 0; i < 600; i++) {
        world.applyInput(emptyInput(), 'keyboard');
        world.update();
      }
      const mission = world.systems.missions!,
        internals = testInternals(mission);
      mission.state.l2!.boarding = filledBoarding(world.tick, 40);
      internals.checkpoints.set('m6b-probe', internals.capture());
      for (let i = 0; i < 301; i++) {
        world.applyInput(emptyInput(), 'keyboard');
        world.update();
      }
      mission.restore('m6b-probe');
      const restored = mission.state.l2!.boarding!;
      expect(boardingStamps(restored)).toEqual(Array(5).fill(world.tick - 40));
      const missing = new Set<string>();
      uncovered(mission.state, stateFields(world), 'mission', missing);
      expect([...missing]).toEqual([]);
    } finally {
      world.dispose();
    }
  });

  it('L9: the truck walk-in in driving.state.walk is rebased by the l9 seam descriptor', { timeout: 120_000 }, async () => {
    const world = await loadLevel('L9', 1);
    try {
      const seam = checkpointSeams(world).find(([name]) => name === 'l9')![1];
      const snapshot = structuredClone(seam.snapshot()) as { state: { driving?: { walk?: BoardingState } } };
      snapshot.state.driving = { ...(snapshot.state.driving ?? {}), walk: filledBoarding(1000, 40) };
      const missing = new Set<string>();
      uncovered(snapshot, seam.ticks as AnyTickFields, 'seam:l9', missing);
      expect([...missing]).toEqual([]);
      rebaseTicks(snapshot, seam.ticks as AnyTickFields, 301);
      expect(boardingStamps(snapshot.state.driving.walk!)).toEqual(Array(5).fill(1000 - 40 + 301));
    } finally {
      world.dispose();
    }
  });
});
