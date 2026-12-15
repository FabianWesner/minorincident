import { surfaceAt } from '../../src/audio/acoustics';
import { AudioEventMapper, type AudioEventHost } from '../../src/audio/AudioEventMapper';
import type { GameEvent } from '../../src/sim/world/types';

function audioEventFixture() {
  const target = {
    id: 2,
    faction: 'infected',
    archetype: 'infected.runner',
    health: { current: 20 },
    transform: { x: 1, y: 0, z: 0, yaw: 0 },
  };
  const context = { currentTime: 1 };
  const play = vi.fn(),
    loop = vi.fn(),
    stopLoop = vi.fn();
  const entities = new Map<number, object>([[2, target]]);
  const host = {
    available: () => true,
    level: () => 'L1',
    ring: vi.fn(),
    haptic: vi.fn(),
    settings: { tinnitus: false },
    context,
    play,
    loop,
    stopLoop,
    alarm: { onEvent: () => false },
    world: { entities },
    offscreen: () => true,
    caption: vi.fn(),
    graph: { buses: { ambience: { gain: { setTargetAtTime: vi.fn() } } } },
  } as unknown as AudioEventHost;
  const mapper = new AudioEventMapper(host);
  return { target, play, mapper, entities, loop, stopLoop, context };
}

function checkWeaponAudioEvents(): void {
  const { target, play, mapper, loop, stopLoop, context } = audioEventFixture();
  for (const [animal, move] of [
    ['zebra', 'zebra.stampede'],
    ['gorilla', 'gorilla.roar'],
  ] as const) {
    target.archetype = `infected.${animal}`;
    play.mockClear();
    mapper.event({ type: 'telegraph', tick: 1, sourceId: 2, attackId: 1, special: move, duration: 1 } as GameEvent);
    expect(play).toHaveBeenCalledWith(`animal.${animal}.tell`, expect.objectContaining({ offscreen: true }), 2);
    expect(play).toHaveBeenCalledWith(`telegraph.${move}`, expect.objectContaining({ offscreen: true }), 2);
  }
  target.archetype = 'infected.runner';
  for (const weapon of ['handgun', 'army-mg', 'shotgun', 'hunting-rifle', 'nail-gun', 'assault-rifle', 'flamethrower']) {
    play.mockClear();
    mapper.event({
      type: 'combat.hit',
      tick: 1,
      attackId: 1,
      sourceId: 1,
      targetId: 2,
      actionId: `weapon.${weapon}`,
      amount: 1,
      damageType: 'bullet',
      position: target.transform,
    } as GameEvent);
    expect(
      play.mock.calls.some(([cue]) => cue === `weapon.impact.${weapon}`),
      weapon,
    ).toBe(true);
  }
  mapper.event({
    type: 'noise',
    tick: 1,
    sourceId: 1,
    actionId: 'weapon.flamethrower',
    kind: 'ranged',
    position: target.transform,
    radius: 1,
    loudness: 1,
  } as GameEvent);
  expect(play).toHaveBeenCalledWith('weapon.flame-ignite', expect.anything(), 1);
  expect(loop).toHaveBeenCalledWith('flame:1', 'weapon.flame-loop', expect.anything(), 1);
  context.currentTime = 1.2;
  mapper.advance();
  expect(stopLoop).toHaveBeenCalledWith('flame:1');
  expect(play).toHaveBeenCalledWith('weapon.flame-stop', expect.anything(), 1);
  play.mockClear();
  const hit: GameEvent = { type: 'vehicle.infected-hit', tick: 1, sourceId: 4, targetId: 2, position: target.transform, runOver: false };
  context.currentTime = 2;
  mapper.event(hit);
  expect(play).toHaveBeenCalledWith('vehicle.zombie-hit', { position: target.transform, gain: 1, rate: 1 }, 2);
  context.currentTime = 2.04;
  mapper.event({ ...hit, targetId: 3, runOver: true });
  expect(play).toHaveBeenCalledTimes(1);
  context.currentTime = 2.1;
  mapper.event({ ...hit, targetId: 3, runOver: true });
  // A second body inside the pack window is its own, slightly quieter thump at another pitch.
  expect(play).toHaveBeenLastCalledWith('vehicle.zombie-runover', { position: target.transform, gain: 0.88, rate: 0.91 }, 3);
  play.mockClear();
  mapper.event({ type: 'mega.move-impact', tick: 1, sourceId: 2, position: { x: 7, z: 3 } });
  expect(play).toHaveBeenCalledWith('mega.impact', expect.objectContaining({ position: { x: 7, z: 3 } }), 2);
}

// Engine core: the fixed-step clock, event bus, seeded RNG, service lifecycle and spatial hash
// sit under every system and every level. A change here shifts the whole simulation.
import { expect, test, vi } from 'vitest';
import { AudioGraph } from '../../src/audio/AudioGraph';
import { AudioRegistry } from '../../src/audio/AudioRegistry';

import { audioCues } from '../../src/data/audioCues';
import { Clock } from '../../src/core/Clock';
import { EventBus } from '../../src/core/EventBus';
import { Rng } from '../../src/core/Rng';
import { Services } from '../../src/core/Services';
import { SpatialHash } from '../../src/sim/spatial/SpatialHash';

test('clock: fixed 60 Hz ticks, interpolation, pause, and a frame budget that defers owed ticks without losing any', () => {
  const clock = new Clock();
  let ticks = 0;
  clock.advance(1 / 120, () => ticks++);
  expect(ticks).toBe(0);
  expect(clock.alpha).toBeCloseTo(0.5);
  clock.advance(1 / 120, () => ticks++);
  expect(ticks).toBe(1);
  clock.advance(1, () => ticks++);
  expect(ticks).toBe(6);
  expect(clock.alpha).toBeLessThan(1);
  clock.pause();
  clock.advance(1, () => ticks++);
  expect(ticks).toBe(6);
  expect(() => clock.setTimeScale(-1)).toThrow(RangeError);
  expect(() => clock.setTimeScale(NaN)).toThrow(RangeError);

  // Fake CPU clock: each tick costs `cost[tick]` ms; the expensive ticks 3 and 4 never share a frame.
  let now = 0;
  ticks = 0;
  const cost = (tick: number) => (tick === 3 ? 21 : tick === 4 ? 24 : 6);
  const budgeted = new Clock(20, 25, () => now),
    step = () => {
      now += cost(ticks);
      ticks++;
    };
  const frames: number[] = [],
    spent: number[] = [];
  for (let frame = 0; frame < 30; frame++) {
    const t = now;
    frames.push(budgeted.advance(1 / 30, step));
    spent.push(now - t);
  }
  expect(frames.slice(0, 3)).toEqual([2, 2, 1]);
  expect(Math.max(...spent)).toBeLessThanOrEqual(27);
  expect(ticks + budgeted.deferred).toBe(60);
  const free = new Clock(20);
  let n = 0;
  free.advance(0.2, () => n++);
  expect(n).toBe(12);
  const fast = new Clock(20, 25, () => now);
  fast.setTimeScale(4);
  let m = 0;
  fast.advance(1 / 30, () => {
    now += 10;
    m++;
  });
  expect(m).toBe(8);
});

test('event bus: priority order, idempotent unsubscribe, 10k ring and snapshot isolation', () => {
  const bus = new EventBus<{ tick: number; type: 'test'; value: number }>();
  const order: number[] = [];
  bus.on('test', () => order.push(3), 3);
  const off = bus.on('test', () => order.push(0), 0);
  bus.on('test', () => order.push(1), 3);
  bus.emit({ tick: 0, type: 'test', value: 1 });
  expect(order).toEqual([0, 3, 1]);
  off();
  off();
  expect(bus.listenerCount).toBe(2);
  for (let tick = 1; tick <= 10005; tick++) bus.emit({ tick, type: 'test', value: tick });
  expect(bus.events()).toHaveLength(10000);
  expect(bus.events()[0].tick).toBe(6);
  expect(bus.events(10003).map(e => e.tick)).toEqual([10004, 10005]);
  const events = bus.events();
  events[0].value = -1;
  expect(bus.events()[0].value).toBe(6);
  bus.reset();
  expect(bus.events()).toEqual([]);
  expect(bus.listenerCount).toBe(0);
});

test('event bus skips observation history and ClaimPoint observation without listeners', async () => {
  const { ClaimPoint } = await import('../../src/sim/core/ClaimPoint');
  const copy = vi.fn(event => event);
  const bus = new EventBus<{ tick: number; type: 'observed'; value: number }>(copy);
  bus.observe({ tick: 1, type: 'observed', value: 1 });
  expect(bus.events()).toEqual([]);
  expect(copy).not.toHaveBeenCalled();
  const claim = new ClaimPoint<string>();
  let observed = false;
  expect(
    claim.ask(
      'key',
      () => {
        observed = true;
      },
      () => bus.hasListener('observed'),
    ),
  ).toBeUndefined();
  expect(observed).toBe(false);
  bus.on('observed', () => {});
  expect(bus.hasListener('observed')).toBe(true);
  bus.observe({ tick: 2, type: 'observed', value: 2 });
  expect(bus.events()).toEqual([{ tick: 2, type: 'observed', value: 2 }]);
  expect(copy).toHaveBeenCalledTimes(1);
});

function testAudioContext(): BaseAudioContext {
  return {
    decodeAudioData: async () => ({ sampleRate: 24000, getChannelData: () => new Float32Array(24000 * 120) }),
    createBuffer: (_channels: number, length: number, sampleRate: number) => {
      const samples = new Float32Array(length);
      return { sampleRate, getChannelData: () => samples };
    },
  } as unknown as BaseAudioContext;
}

test('rng streams are seeded per name; services respect lifecycle order and audio rejects recurring background noise', async () => {
  {
    const read = vi.fn();
    const registry = new AudioRegistry(testAudioContext(), read);
    const bank = await registry.load('weapons');
    expect(await registry.load('weapons')).toBe(bank);
    expect(read).not.toHaveBeenCalled();
    const take = registry.get('action.weapon.army-mg', 1)!;
    expect(registry.get('action.weapon.army-mg', 2)?.variant).not.toBe(take.variant);
    const begin = Math.round(take.cue.offset * bank.sampleRate);
    expect(
      bank
        .getChannelData(0)
        .subarray(begin, begin + 2400)
        .some(x => Math.abs(x) > 0.3),
    ).toBe(true);
  }
  const a = new Rng(1, 'fixture'),
    b = new Rng(1, 'fixture'),
    other = new Rng(1, 'ai');
  expect(Array.from({ length: 100 }, () => a.next())).toEqual(Array.from({ length: 100 }, () => b.next()));
  expect(other.next()).not.toBe(new Rng(1, 'fixture').next());
  const calls: string[] = [];
  const services = new Services();
  for (const name of ['a', 'b'])
    services.add({
      init: () => {
        calls.push(`init ${name}`);
      },
      update: () => {
        calls.push(`update ${name}`);
      },
      reset: () => {
        calls.push(`reset ${name}`);
      },
      dispose: () => {
        calls.push(`dispose ${name}`);
      },
    });
  await services.init();
  services.update();
  services.reset();
  services.dispose();
  expect(calls).toEqual(['init a', 'init b', 'update a', 'update b', 'reset b', 'reset a', 'dispose b', 'dispose a']);

  // Web Audio is a device boundary: hold voice admission closed and check that
  // unwanted background noise is rejected before allocating any node or voice.
  const canAdd = vi.fn(() => false),
    graph = { limiter: { canAdd } } as unknown as AudioGraph;
  const play = (id: string, loop?: boolean) => AudioGraph.prototype.play.call(graph, audioCues[id], {} as AudioBuffer, { loop });
  const beds = Object.values(audioCues).filter(cue => cue.loop && cue.bus === 'ambience');
  expect(beds.length).toBeGreaterThan(10);
  for (const cue of beds) expect(play(cue.id), cue.id).toBeNull();
  for (const id of [
    'vehicle.fire',
    'vehicle.sputter',
    'weather.gust',
    'ambient.sprinkler',
    'ambient.lawnmower',
    'ambient.basketball',
    'ambient.news',
    'ambient.megaphone',
    'ambient.radio',
    'ambient.glass',
    'ambient.power',
    'ambient.automatic',
    'ambient.collapse',
    'ambient.debris',
  ])
    expect(play(id), id).toBeNull();
  checkWeaponAudioEvents();
  const registry = new AudioRegistry(testAudioContext(), async () => new ArrayBuffer(0));
  await registry.prepare('L1', false);
  const buffer = registry.buffers.get('vehicle-squash');
  expect(buffer).toBeDefined();
  expect(registry.get('vehicle.zombie-hit', 0)?.buffer).toBe(buffer);
  expect(registry.get('vehicle.zombie-runover', 0)?.buffer).toBe(buffer);
  expect(play('ambient.gunshot', true)).toBeNull();
  expect(canAdd).not.toHaveBeenCalled();
  for (const id of [
    'ambient.gunshot',
    'weather.thunder',
    'action.weapon.handgun',
    'telegraph.runner',
    'weapon.minigun-whir',
    'vehicle.engine-low',
    'generator.idle',
  ]) {
    play(id);
    expect(canAdd, id).toHaveBeenCalledTimes(1);
    canAdd.mockClear();
  }
});

test('spatial hash: negative cells, moves, stable insertion order, no stale ids, conservative contact bounds', () => {
  const hash = new SpatialHash(),
    query = { x: 0, z: 0, r: 2 };
  hash.set(1, -1, -1);
  hash.set(2, 5, 0);
  hash.set(3, -5, -5);
  expect(hash.query(query)).toEqual([1]);
  hash.set(1, 10, 10);
  expect(hash.query(query)).toEqual([]);
  hash.reset();

  hash.set(3, 0, 0);
  hash.set(1, 1, 0);
  hash.set(2, 0, 1);
  hash.set(3, 0.5, 0.5);
  expect(hash.query(query, [], false)).toEqual([3, 1, 2]);
  expect(hash.query(query)).toEqual([1, 2, 3]);
  hash.delete(1);
  hash.set(8, 1, 0);
  expect(hash.query(query, [], false)).toEqual([3, 2, 8]);
  for (const bad of [NaN, Infinity, -1]) expect(() => hash.query({ ...query, r: bad })).toThrow(RangeError);
  hash.reset();

  const wide = { x: 0, z: 0, r: 12 },
    radii = new Map([
      [1, 0.35],
      [2, 2],
    ]);
  const contacts = { epoch: 0, radius: (id: number) => radii.get(id) ?? 0, intersects: (maximum: number) => maximum >= 1 };
  hash.set(1, 0, 0);
  hash.set(2, 8, 0);
  expect(hash.query(wide, [], false, undefined, contacts)).toEqual([2]);
  hash.set(2, 1, 0);
  expect(hash.query(wide, [], false, undefined, contacts)).toEqual([1, 2]);
  hash.delete(2);
  contacts.epoch++;
  expect(hash.query(wide, [], false, undefined, contacts)).toEqual([]);
  radii.set(1, 2);
  contacts.epoch++;
  expect(hash.query(wide, [], false, undefined, contacts)).toEqual([1]);
});

test('bat contact follows the surface and kill noise does not replay the swing', () => {
  const { target, play, mapper, entities } = audioEventFixture();
  for (const surface of ['hard', 'car']) {
    entities.set(2, { ...target, faction: 'environment', vehicle: surface === 'car' ? {} : undefined });

    play.mockClear();
    mapper.event({
      type: 'combat.hit',
      tick: 2,
      attackId: 2,
      sourceId: 1,
      targetId: 2,
      actionId: 'weapon.bat',
      amount: 1,
      damageType: 'melee',
      position: target.transform,
    } as GameEvent);
    expect(play.mock.calls.map(([cue]) => cue)).toContain('weapon.impact.bat.' + surface);
  }
  play.mockClear();

  mapper.event({
    type: 'noise',
    actionId: 'weapon.bat',
    tick: 3,
    sourceId: 1,
    radius: 5,
    loudness: 1,
    kind: 'melee',
    position: target.transform,
  });
  expect(play).not.toHaveBeenCalled();
});

test('walking and rolling use the top surface over district terrain', () => {
  const square = (r: number): [number, number][] => [[-r, -r], [r, -r], [r, r], [-r, r]];
  const map = {
    buildings: [], zones: [],
    surfaces: [
      { surface: 'grass' as const, polygon: square(10) },
      { surface: 'tile' as const, polygon: square(2) },
    ],
  };
  expect(surfaceAt(map, { x: 1, z: 0 })).toBe('tile');
  expect(surfaceAt(map, { x: 3, z: 0 })).toBe('grass');
});

test('infected warnings retain direction and a fall replaces the hit vocal after combat resolves', () => {
  const { mapper, target, play } = audioEventFixture();
  Object.assign(target, { infected: {}, combat: {} });
  mapper.event({ type: 'telegraph', tick: 1, attackId: 7, sourceId: 2, special: 'lunge', duration: .35, target: { id: 1, x: 0, z: 0 } });
  expect(play).toHaveBeenCalledWith('telegraph.runner', expect.objectContaining({ position: target.transform, offscreen: true }), 2);
  mapper.event({ type: 'combat.hit', tick: 2, sourceId: 1, attackId: 8, targetId: 2, amount: 2, actionId: 'weapon.bat', damageType: 'melee', position: target.transform } as GameEvent);
  Object.assign(target, { combat: { reaction: { started: 2, heavy: true } } });
  mapper.advance();
  mapper.advance();
  expect(play.mock.calls.filter(([id]) => id.startsWith('infected.')).map(([id]) => id)).toEqual(['infected.down']);
});
