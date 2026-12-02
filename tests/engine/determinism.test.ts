// Determinism is the engine's root contract: replays, telemetry, bots, checkpoints and every
// sim test depend on "same seed + same input = same state", independent of the render rate.
import { expect, test } from 'vitest';
import { Clock } from '../../src/core/Clock';
import { Recorder } from '../../src/input/Recorder';
import { emptyInput, type InputFrame } from '../../src/core/InputFrame';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { stateHash } from '../../src/sim/world/stateHash';
import { fnv1a } from '../../src/core/Rng';
import { type RunnerLevel } from '../../tools/sim-runner/levels';
import { loadLevel } from '../../tools/sim-runner/load';
import { EntityStore } from '../../src/sim/world/EntityStore';

// Replaces the D-CURE build assertion that required exactly 97 pushables. Stream/save reservations
// must preserve the actor sequence even when prop records have different counts and placement order.
test('authored prop keys and actor sequences survive prop insertions, streaming reservation and checkpoint restore', () => {
  const record = () => ({
    kind: 'identity-probe',
    archetype: 'probe',
    faction: 'environment',
    health: { current: 1, max: 1 },
    transform: { x: 0, y: 0, z: 0, yaw: 0 },
  });
  // Prop records take keyed auxiliary ids, so the first actor after the player is id 2 whatever the prop count.
  for (const [level, firstActor] of Object.entries({ L1: 2, L4: 2 })) {
    const sharedIds: number[] = [];
    for (const delta of [-4, 0, 4]) {
      const store = new EntityStore(),
        player = store.create(record());
      for (let i = 0; i < 4 + delta; i++) store.createAuxiliary(record(), `prop:${level}/extra-${i}`);
      const shared = store.createAuxiliary(record(), `prop:${level}/shared`);
      sharedIds.push(shared.id);
      expect(store.create(record()).id, `${level}/${delta}: first actor`).toBe(firstActor);
      store.reserveIds(store.values().map(e => e.id));
      expect(store.create(record()).id, `${level}/${delta}: streamed actor`).toBe(firstActor + 1);
      store.restore(structuredClone(store.values()), player);
      const pooled = { ...record(), id: 0 };
      store.adopt(pooled);
      expect(pooled.id, `${level}/${delta}: restored actor`).toBe(firstActor + 2);
      expect(store.get(shared.id)?.kind).toBe('identity-probe');
      store.reset();
      store.create(record());
      expect(store.createAuxiliary(record(), `prop:${level}/shared`).id).toBe(shared.id);
      expect(store.create(record()).id, `${level}/${delta}: reset actor`).toBe(firstActor);
    }
    expect(new Set(sharedIds).size, `${level}: stable authored key`).toBe(1);
  }
});

/** A square walk with periodic attacks, rack changes and interact presses: enough to touch movement, combat and props. */
function scripted(tick: number, frame: InputFrame = emptyInput()): InputFrame {
  const direction = Math.floor(tick / 60) % 4;
  frame.move.x = direction === 0 ? 1 : direction === 2 ? -1 : 0;
  frame.move.z = direction === 1 ? 1 : direction === 3 ? -1 : 0;
  frame.left = { down: tick % 45 === 0, held: tick % 45 < 20, up: tick % 45 === 20 };
  frame.selector = tick % 150 === 0 ? 1 : 0;
  return frame;
}

test('render rate does not change the simulation: 600 ticks hash the same at 30, 60 and 144 Hz', async () => {
  const hashes: string[] = [];
  for (const fps of [30, 60, 144]) {
    const world = new SimWorld();
    await world.init();
    world.loadScenario('empty', 1);
    try {
      const clock = new Clock();
      for (let frame = 0; frame < fps * 10; frame++)
        clock.advance(1 / fps, () => {
          world.applyInput(scripted(world.tick), 'keyboard');
          world.update();
        });
      expect(world.tick).toBe(601); // the clock starts at tick 1
      hashes.push(stateHash(world.getState()));
    } finally {
      world.dispose();
    }
  }
  expect(new Set(hashes).size).toBe(1);
});

test('a serialized recording replays the identical state hash at every tick; snapshots are copies; reset frees everything', async () => {
  const original = new SimWorld(),
    replay = new SimWorld();
  await original.init();
  await replay.init();
  try {
    original.loadScenario('combat-arena', 42);
    replay.loadScenario('combat-arena', 42);
    const modern = {
      ...emptyInput(),
      move: { x: 1, z: 0 },
      aim: { x: 1, z: 0 },
      aimSource: 'pointer' as const,
      mouseAttack: true,
      left: { down: false, held: true, up: false },
    };
    for (let tick = 0; tick < 60; tick++) {
      original.applyInput(
        {
          ...modern,
          moveTarget: { x: -10, z: 10 },
          attackTarget: { id: 99, side: 'LEFT' },
          attackInPlace: true,
          pointerGround: true,
          pointerTarget: true,
        },
        'mouse-keyboard',
      );
      replay.applyInput(modern, 'mouse-keyboard');
      original.update();
      replay.update();
      expect(original.getEntity(1)!.transform, `legacy commands are inert at tick ${tick}`).toEqual(replay.getEntity(1)!.transform);
    }
    expect(original.getEntity(1)!.transform.x).toBeGreaterThan(3);
    original.loadScenario('combat-arena', 42);
    const recorder = new Recorder();
    recorder.start({ seed: 42, level: 'combat-arena' });
    const hashes: string[] = [],
      frame = emptyInput();
    for (let tick = 0; tick < 600; tick++) {
      scripted(tick, frame);
      recorder.capture(frame);
      original.applyInput(frame, 'keyboard');
      original.update();
      hashes.push(stateHash(original.getState()));
    }
    const data = recorder.stop(),
      roundTrip = Recorder.parse(Recorder.serialize(data));
    expect(roundTrip).toEqual(data);
    replay.loadScenario(roundTrip.level, roundTrip.seed);
    recorder.play(roundTrip);
    for (const expected of hashes) {
      replay.applyInput(recorder.next()!, 'keyboard');
      replay.update();
      expect(stateHash(replay.getState())).toBe(expected);
    }
    expect(recorder.next()).toBeNull();
    expect(replay.getState()).toEqual(original.getState());
    expect(() => Recorder.parse('{"version":99}')).toThrow();
    const state = replay.getState();
    state.entities[0].transform.x = 999;
    expect(replay.getState().entities[0].transform.x).not.toBe(999);
    replay.reset();
    expect(replay.getState().perf).toEqual({ entities: 0, bodies: 0, colliders: 0, listeners: 0 });
  } finally {
    original.dispose();
    replay.dispose();
  }
});

// One short script over real levels (streets, interiors, vehicles, scripted missions): two runs with the
// same seed agree at every checkpoint, a different seed diverges.
test('real levels replay deterministically: same seed and script give the same hash on L1, L4 and L10', async () => {
  const levels: RunnerLevel[] = ['L1', 'L4', 'L10'];
  for (const level of levels) {
    const run = async (seed: number) => {
      const world = await loadLevel(level, seed),
        samples: string[] = [];
      try {
        for (let tick = 0; tick < 360; tick++) {
          world.applyInput(scripted(tick), 'keyboard');
          world.update();
          if (tick % 60 === 59) samples.push(stateHash(world.getState()));
        }
        return samples;
      } finally {
        world.dispose();
      }
    };
    const a = await run(1),
      b = await run(1);
    expect(a, level).toEqual(b);
    if (level === 'L1') expect((await run(2)).at(-1), 'another seed diverges').not.toBe(a.at(-1));
  }
}, 240_000);

// Wave 3 F1 goal: infected decisions are keyed by agent identity, not by the shared entity-id sequence. One unrelated
// record created early (a dropped hand prop takes the next actor id, so every later spawn gets an id one higher) must
// leave the infected-only state identical over the whole run.
test('locality: an unrelated early entity does not change infected decisions (L8, 1800 ticks)', async () => {
  const run = async (extra: boolean) => {
    const world = await loadLevel('L8', 1),
      samples: string[] = [];
    let firstLate = Infinity,
      late = 0;
    try {
      if (extra)
        firstLate = world.entities.create({
          kind: 'dropped-prop',
          archetype: 'prop.bag',
          faction: 'environment',
          health: { current: 1, max: 1 },
          transform: { x: 4000, y: 0, z: 4000, yaw: 0 },
          droppedProp: 'bag',
        }).id;
      for (let tick = 0; tick < 1800; tick++) {
        world.applyInput(scripted(tick), 'keyboard');
        world.update();
        if (tick % 60 !== 59) continue;
        const infected = world.entities
          .values()
          .filter(e => e.infected && e.agent)
          .map(e => {
            if (e.id > firstLate) late++;
            const b = e.infected!;
            return [
              e.agent!.key,
              Math.round(e.transform.x * 1e3),
              Math.round(e.transform.z * 1e3),
              b.state,
              e.health.current,
              b.human?.mode ?? '-',
            ];
          })
          .sort((p, q) => (p[0] as number) - (q[0] as number));
        samples.push(fnv1a(JSON.stringify(infected)).toString(16));
      }
      return { samples, late };
    } finally {
      world.dispose();
    }
  };
  const base = await run(false),
    shifted = await run(true);
  // Meaningful only if infected spawned after the extra record (their ids moved by one).
  expect(shifted.late, 'infected samples with a shifted id').toBeGreaterThan(0);
  expect(shifted.samples).toEqual(base.samples);
}, 240_000);

// Wave 3 F2 goal: routing is local. A far agent beyond every contact range keeps asking the shared path queue for
// routes (here a bare request owner, so population caps and perception stay out of the comparison); with aging,
// per-request search state and no global-count thresholds, the routes and decisions of every infected stay identical.
test('locality: route requests of a far agent do not change infected decisions (L8, 1800 ticks)', async () => {
  const farOwner = 0x7e000001;
  const run = async (extra: boolean) => {
    const world = await loadLevel('L8', 1),
      samples: string[] = [];
    let routes = 0;
    try {
      const ai = world.systems.infected!,
        courier = world.entities.get(1)!.transform,
        nav = ai.navigation.grid(courier);
      // Two walkable cells at least 90 m from the courier, 24 m apart and connected.
      let from = -1,
        to = -1;
      for (let cell = 0; cell < nav.blocked.length && to < 0; cell += 7) {
        if (nav.blocked[cell] || Math.hypot(nav.x(cell) - courier.x, nav.z(cell) - courier.z) < 90) continue;
        const goal = nav.nearestCell(nav.x(cell) + 12, nav.z(cell) - 20);
        if (goal >= 0 && Math.hypot(nav.x(goal) - courier.x, nav.z(goal) - courier.z) >= 90 && nav.path(cell, goal, [], 20000)) {
          from = cell;
          to = goal;
        }
      }
      expect(to, 'a far connected route').toBeGreaterThanOrEqual(0);
      for (let tick = 0; tick < 1800; tick++) {
        world.applyInput(scripted(tick), 'keyboard');
        if (extra) {
          // A new route (alternating direction) whenever the last one finished.
          const done = ai.paths.take(farOwner, world.tick),
            open = ai.paths.get(farOwner, world.tick);
          if (done?.status === 'found') routes++;
          if (!open) ai.paths.request(farOwner, 'crowd', nav, routes % 2 ? to : from, routes % 2 ? from : to, world.tick);
        }
        world.update();
        if (tick % 60 !== 59) continue;
        const infected = world.entities
          .values()
          .filter(e => e.infected && e.agent)
          .map(e => [e.agent!.key, Math.round(e.transform.x * 1e3), Math.round(e.transform.z * 1e3), e.infected!.state, e.health.current])
          .sort((p, q) => (p[0] as number) - (q[0] as number));
        samples.push(fnv1a(JSON.stringify(infected)).toString(16));
      }
      return { samples, routes };
    } finally {
      world.dispose();
    }
  };
  const base = await run(false),
    loaded = await run(true);
  expect(loaded.routes, 'the far agent kept routing').toBeGreaterThan(100);
  expect(loaded.samples).toEqual(base.samples);
}, 240_000);

// F3 (F2 open item): a far live infected shares the population and the director with everybody else, but nothing
// counted globally may steer the others (the speed-jitter sequence once stepped on a shared per-tier spawn count). It
// gets an identity outside the infected ordinals, so the others keep their keys and per-entity RNG streams.
test('locality: a far live infected does not change other infected decisions (L8, 1800 ticks)', async () => {
  const farKey = 0x7e000002;
  const run = async (extra: boolean) => {
    const world = await loadLevel('L8', 1),
      samples: string[] = [];
    try {
      const ai = world.systems.infected!,
        courier = world.entities.get(1)!.transform,
        nav = ai.navigation.grid(courier);
      if (extra)
        for (let cell = 0; cell < nav.blocked.length; cell += 7) {
          if (nav.blocked[cell] || Math.hypot(nav.x(cell) - courier.x, nav.z(cell) - courier.z) < 120) continue;
          const keys = world.entities.agentKeys.snapshot();
          const id = ai.spawn('infected.runner', { x: nav.x(cell), z: nav.z(cell) });
          world.entities.agentKeys.restore(keys);
          world.entities.get(id)!.agent = { key: farKey, rng: 12345, look: 1 };
          break;
        }
      for (let tick = 0; tick < 1800; tick++) {
        world.applyInput(scripted(tick), 'keyboard');
        world.update();
        if (tick % 60 !== 59) continue;
        const infected = world.entities
          .values()
          .filter(e => e.infected && e.agent && e.agent.key !== farKey)
          .map(e => [e.agent!.key, Math.round(e.transform.x * 1e3), Math.round(e.transform.z * 1e3), e.infected!.state, e.health.current])
          .sort((p, q) => (p[0] as number) - (q[0] as number));
        samples.push(fnv1a(JSON.stringify(infected)).toString(16));
      }
      return { samples, living: ai.population.living };
    } finally {
      world.dispose();
    }
  };
  const base = await run(false),
    loaded = await run(true);
  expect(loaded.living, 'the far infected stayed alive and counted').toBe(base.living + 1);
  expect(loaded.samples).toEqual(base.samples);
}, 240_000);
