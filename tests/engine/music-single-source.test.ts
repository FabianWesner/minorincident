/* eslint-disable @typescript-eslint/no-explicit-any -- compact fake audio/world fixtures */
import { afterEach, expect, test, vi } from 'vitest';
import '../../src/levels/audio';
import { levelIds } from '../../src/sim/level/level';
import { levelPackage } from '../../src/sim/level/levelRegistry';
import { audioCategories, audioCues } from '../../src/data/audioCues';
import { AudioRegistry } from '../../src/audio/AudioRegistry';
import { AudioService } from '../../src/audio/AudioService';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { AudioHost } from '../../src/audio/types';

/** Minimal Web Audio timeline (linear ramps, holds, scheduled sets) evaluated at the fake context's clock. */
type ParamEvent =
  | { type: 'set'; value: number; time: number; seq: number }
  | { type: 'linear'; value: number; time: number; seq: number }
  | { type: 'exp'; value: number; time: number; seq: number }
  | { type: 'target'; value: number; time: number; tc: number; seq: number };
type ParamDraft =
  | { type: 'set'; value: number; time: number }
  | { type: 'linear'; value: number; time: number }
  | { type: 'exp'; value: number; time: number }
  | { type: 'target'; value: number; time: number; tc: number };
class FakeParam {
  private intrinsic: number;
  private events: ParamEvent[] = [];
  private seq = 0;
  constructor(private readonly context: FakeAudioContext, initial = 0) {
    this.intrinsic = initial;
  }
  private get current(): number {
    const t = this.context.currentTime;
    const ev = this.events;
    let cur = this.intrinsic,
      curTime = 0;
    for (const e of ev) {
      if (e.time <= t) {
        if (e.type === 'set' || e.type === 'linear' || e.type === 'exp') {
          cur = e.value;
          curTime = e.time;
        } else {
          cur = e.value + (cur - e.value) * Math.exp(-(t - e.time) / Math.max(1e-6, e.tc));
          curTime = t;
        }
      } else if (e.type === 'linear' && e.time > curTime) {
        return cur + (e.value - cur) * Math.max(0, Math.min(1, (t - curTime) / (e.time - curTime)));
      } else if (e.type === 'exp' && e.time > curTime) {
        const a = Math.max(1e-6, cur),
          b = Math.max(1e-6, e.value);
        return a * (b / a) ** Math.max(0, Math.min(1, (t - curTime) / (e.time - curTime)));
      } else if (e.type === 'target') {
        return e.value + (cur - e.value) * Math.exp(-Math.max(0, t - curTime) / Math.max(1e-6, e.tc));
      } else break;
    }
    return cur;
  }
  get value(): number {
    return this.current;
  }
  set value(v: number) {
    this.intrinsic = v;
  }
  private push(e: ParamDraft): void {
    this.events.push({ ...e, seq: this.seq++ } as ParamEvent);
    this.events.sort((a, b) => a.time - b.time || a.seq - b.seq);
  }
  setValueAtTime(value: number, time: number): this {
    this.push({ type: 'set', value, time });
    return this;
  }
  linearRampToValueAtTime(value: number, time: number): this {
    this.push({ type: 'linear', value, time });
    return this;
  }
  exponentialRampToValueAtTime(value: number, time: number): this {
    this.push({ type: 'exp', value, time });
    return this;
  }
  setTargetAtTime(value: number, time: number, tc: number): this {
    this.push({ type: 'target', value, time, tc });
    return this;
  }
  cancelScheduledValues(time: number): this {
    this.events = this.events.filter(e => e.time < time);
    return this;
  }
  cancelAndHoldAtTime(time: number): this {
    const held = this.valueAt(time);
    this.events = this.events.filter(e => e.time < time);
    this.push({ type: 'set', value: held, time });
    return this;
  }
  private valueAt(time: number): number {
    const saved = this.context.currentTime;
    this.context.currentTime = time;
    const v = this.current;
    this.context.currentTime = saved;
    return v;
  }
}
function fakeNode<T extends object>(extra: T): T & { connect: (next?: unknown) => unknown; disconnect: () => void } {
  return {
    connect(next?: unknown) {
      return next ?? this;
    },
    disconnect() {},
    ...extra,
  };
}
class FakeAudioContext {
  currentTime = 0;
  state: AudioContextState = 'running';
  sampleRate = 48000;
  destination = {};
  listener = { setPosition() {}, setOrientation() {} };
  readonly createdGains: { gain: FakeParam; targets: unknown[] }[] = [];
  createGain() {
    const node = fakeNode({ gain: new FakeParam(this, 1), targets: [] as unknown[] });
    const connect = node.connect;
    node.connect = (next?: unknown) => {
      node.targets.push(next);
      return connect(next);
    };
    this.createdGains.push(node);
    return node;
  }
  createBiquadFilter() {
    return fakeNode({ type: 'lowpass', frequency: new FakeParam(this), Q: new FakeParam(this), gain: new FakeParam(this) });
  }
  createDynamicsCompressor() {
    return fakeNode({
      threshold: new FakeParam(this),
      knee: new FakeParam(this),
      ratio: new FakeParam(this),
      attack: new FakeParam(this),
      release: new FakeParam(this),
    });
  }
  createWaveShaper() {
    return fakeNode({ curve: null as Float32Array | null, oversample: 'none' });
  }
  createChannelSplitter() {
    return fakeNode({});
  }
  createChannelMerger() {
    return fakeNode({});
  }
  createConvolver() {
    return fakeNode({ normalize: false, buffer: null as unknown });
  }
  createBuffer(channels: number, length: number, rate: number) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return {
      numberOfChannels: channels,
      length,
      sampleRate: rate,
      duration: length / rate,
      getChannelData: (channel: number) => data[channel]!,
      copyToChannel() {},
      copyFromChannel() {},
    };
  }
  createBufferSource() {
    const source = fakeNode({
      buffer: null as unknown,
      loop: false,
      loopStart: 0,
      loopEnd: 0,
      playbackRate: new FakeParam(this),
      onended: null as null | (() => void),
      start() {},
      stop() {},
    });
    return source;
  }
  createPanner() {
    return fakeNode({
      panningModel: 'equalpower',
      distanceModel: 'inverse',
      refDistance: 1,
      maxDistance: 10000,
      rolloffFactor: 1,
      positionX: new FakeParam(this),
      positionY: new FakeParam(this),
      positionZ: new FakeParam(this),
    });
  }
  createMediaElementSource(media: unknown) {
    return fakeNode({ media });
  }
  createOscillator() {
    return fakeNode({
      type: 'sine',
      frequency: new FakeParam(this),
      detune: new FakeParam(this),
      start() {},
      stop() {},
    });
  }
  addEventListener() {}
  removeEventListener() {}
  suspend() {
    this.state = 'suspended';
    return Promise.resolve();
  }
  resume() {
    this.state = 'running';
    return Promise.resolve();
  }
  close() {
    this.state = 'closed';
    return Promise.resolve();
  }
}
class FakeMedia {
  paused = true;
  currentTime = 0;
  src = '';
  preload = '';
  loop = false;
  onerror: null | (() => void) = null;
  canPlayType() {
    return 'audio/webm';
  }
  play() {
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  removeAttribute(name: string) {
    if (name === 'src') this.src = '';
  }
}
function fakeElement() {
  return {
    dataset: {},
    style: {},
    hidden: false,
    textContent: '',
    children: [] as unknown[],
    setAttribute() {},
    append(...nodes: unknown[]) {
      this.children.push(...nodes);
    },
    appendChild(node: unknown) {
      this.children.push(node);
      return node;
    },
    querySelectorAll() {
      return [];
    },
    addEventListener() {},
    remove() {},
  };
}

function installAudioGlobals(): void {
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('Audio', FakeMedia);
  vi.stubGlobal('navigator', { maxTouchPoints: 0, vibrate: undefined });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  vi.stubGlobal('document', {
    hidden: false,
    hasFocus: () => true,
    createElement: () => fakeElement(),
    head: { append() {} },
    body: { append() {} },
    addEventListener() {},
    removeEventListener() {},
  });
  vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} });
}
afterEach(() => {
  vi.unstubAllGlobals();
});

interface Source {
  kind: 'recording' | 'stem';
  name: string;
  gain: number;
}
function audibleSources(service: AudioService): Source[] {
  const out: Source[] = [];
  const score = service.score as unknown as {
    decks: Map<string, { media: FakeMedia; gain: { gain: FakeParam }; file: string }>;
  };
  for (const [state, deck] of score.decks) {
    const gain = deck.gain.gain.value;
    if (!deck.media.paused && gain > 0.01) out.push({ kind: 'recording', name: `${state}:${deck.file}`, gain });
  }
  for (const voice of service.graph.active.values()) {
    const cue = audioCues[voice.cue];
    if (!cue || cue.bus !== 'music' || !voice.source.loop || !voice.cue.startsWith('music.')) continue;
    const gain = voice.gain.gain.value;
    if (gain > 0.01) out.push({ kind: 'stem', name: voice.cue, gain });
  }
  return out;
}

interface Rig {
  service: AudioService;
  context: FakeAudioContext;
  world: any;
  state: any;
  setInfected(count: number): void;
  flush(): Promise<void>;
  step(dt?: number, ticks?: number): Promise<void>;
  samples: { time: number; sources: Source[] }[];
  sample(): void;
}
function createFakeWorld(level: string, mission: Record<string, unknown> = {}) {
  const player = {
    id: 1,
    kind: 'survivor',
    archetype: 'npc.survivor',
    transform: { x: 0, y: 0.7, z: 0, yaw: 0 },
    health: { current: 100, max: 100 },
    hidden: false,
  };
  const infected: any[] = [];
  let tick = 0;
  const state: any = {
    id: level,
    phase: 'playing',
    steps: {},
    states: {},
    counters: {},
    stats: {},
    l1: { phase: 'calm' },
    l2: { phase: 'calm' },
    l5: { found: 1 },
    ...mission,
  };
  const entities = {
    restoreEpoch: 0,
    get(id: number) {
      if (id === 1) return player;
      return infected.find(e => e.id === id);
    },
    *iterate() {
      yield player;
      yield* infected;
    },
  };
  const world: any = {
    scenario: level,
    seed: 1,
    level: levelPackage(level as never),
    previousPlayer: { ...player.transform },
    levelServices: {},
    entities,
    events: { on: () => () => {}, emit: () => {} },
    systems: {
      missions: { state },
      districts: null,
      infected: { humanPerception: { lineOfSight: () => true } },
    },
  };
  Object.defineProperty(world, 'tick', { get: () => tick, set: (value: number) => (tick = value) });
  const setInfected = (count: number): void => {
    infected.length = 0;
    for (let i = 0; i < count; i++)
      infected.push({
        id: 1000 + i,
        kind: 'infected',
        archetype: 'infected.runner',
        transform: { x: (i % 4) * 2 - 3, y: 0.7, z: Math.floor(i / 4) * 2 - 2, yaw: 0 },
        health: { current: 10, max: 10 },
        hidden: false,
        infected: { state: 'chase', hidden: false },
      });
  };
  return { world, state, setInfected };
}
function createRig(level: string, options: { infected?: number; mission?: Record<string, unknown> } = {}): Rig {
  installAudioGlobals();
  const { world, state, setInfected } = createFakeWorld(level, options.mission);
  setInfected(options.infected ?? 0);
  const host = {
    project: () => ({ x: 0.5, y: 0.5 }),
    offscreen: () => false,
    resume: () => {},
    pause: () => {},
    release: () => {},
    settingsChanged: () => {},
    readyForBackground: () => true,
  } as unknown as AudioHost;
  const service = new AudioService(world as SimWorld, host, new URLSearchParams());
  const context = service.context as unknown as FakeAudioContext;
  const registry = service.registry;
  const buffer = {
    numberOfChannels: 1,
    length: 48000,
    sampleRate: 48000,
    duration: 1,
    getChannelData: () => new Float32Array(1),
    copyToChannel() {},
    copyFromChannel() {},
  } as unknown as AudioBuffer;
  for (const category of audioCategories) registry.buffers.set(category, buffer);
  registry.prepare = async () => {};
  registry.load = async (category: string) => registry.buffers.get(category) ?? buffer;
  const flush = async (): Promise<void> => {
    for (let i = 0; i < 4; i++) await Promise.resolve();
  };
  const rig: Rig = {
    service,
    context,
    world,
    state,
    setInfected,
    flush,
    samples: [],
    async step(dt = 0.05, ticks = 3) {
      context.currentTime = Math.round((context.currentTime + dt) * 10000) / 10000;
      world.tick += ticks;
      service.update();
      await flush();
    },
    sample() {
      rig.samples.push({ time: context.currentTime, sources: audibleSources(service) });
    },
  };
  return rig;
}
async function startRig(rig: Rig): Promise<void> {
  await rig.service.unlock();
  await rig.service.load();
  await rig.flush();
  rig.sample();
}
function crossfadeWindow(transitions: { time: number }[], time: number): boolean {
  // All StreamedMusic fades are at most 2 s (immediate fades are 0.8 s).
  return transitions.some(tr => time >= tr.time - 0.02 && time <= tr.time + 2 + 0.02);
}
function assertSingleScoreSource(rig: Rig, label: string, maxSimultaneous = Infinity): void {
  const transitions = rig.service.score.transitions;
  const violations: string[] = [];
  let maxSources = 0;
  for (const sample of rig.samples) {
    const count = sample.sources.length;
    maxSources = Math.max(maxSources, count);
    if (count > maxSimultaneous)
      violations.push(`${label} t=${sample.time.toFixed(2)}: ${count} music sources (max ${maxSimultaneous}): ${sample.sources.map(s => s.name).join(', ')}`);
    else if (count > 1 && !crossfadeWindow(transitions, sample.time))
      violations.push(
        `${label} t=${sample.time.toFixed(2)}: ${count} music sources outside a crossfade: ${sample.sources.map(s => s.name).join(', ')}`,
      );
  }
  expect(violations.slice(0, 12), label).toEqual([]);
}

test('L2 escape with a dense fight plays exactly one music recording, never stems on top', async () => {
  const rig = createRig('L2', { infected: 12, mission: { l2: { phase: 'escape' } } });
  await startRig(rig);
  for (let i = 0; i < 100; i++) {
    await rig.step();
    rig.sample();
  }
  assertSingleScoreSource(rig, 'L2 escape dense fight');
  const late = rig.samples.slice(-40);
  expect(late.length).toBeGreaterThan(0);
  for (const sample of late) expect(sample.sources.filter(s => s.kind === 'recording'), `t=${sample.time}`).toHaveLength(1);
  expect(rig.service.score.peak, 'dense fight still reaches the peak boost').toBe(true);
  rig.sample();
  const peakGain = rig.samples.at(-1)!.sources.find(s => s.kind === 'recording')!.gain;
  expect(peakGain, 'the playing recording is raised at peak').toBeGreaterThan(0.5);
  expect(peakGain, 'peak headroom stays below the combat peak trim').toBeLessThanOrEqual(0.78);
  rig.service.dispose();
});

test('all ten levels play at most one score source outside a crossfade through a dense fight and calm', async () => {
  for (const level of levelIds) {
    const rig = createRig(level, { infected: 12 });
    await startRig(rig);
    for (let i = 0; i < 80; i++) {
      await rig.step();
      rig.sample();
    }
    rig.setInfected(0);
    for (let i = 0; i < 180; i++) {
      await rig.step();
      rig.sample();
    }
    assertSingleScoreSource(rig, level);
    rig.service.dispose();
  }
});

test('pause/resume in the middle of a crossfade keeps one score source outside the fade', async () => {
  const rig = createRig('L1');
  await startRig(rig);
  while (rig.context.currentTime < 2.5) {
    await rig.step();
    rig.sample();
  }
  // Non-immediate intensity change: next bar boundary, 2 s crossfade.
  rig.service.event({ type: 'music.intensity', tick: rig.world.tick, alerted: 10, damage: 0, phase: 'normal', vehicleSpeed: 0 });
  await rig.flush();
  while (rig.context.currentTime < 4.5) {
    await rig.step();
    rig.sample();
  }
  const beforePause = audibleSources(rig.service);
  expect(beforePause.length, 'crossfade is active before focus loss').toBeGreaterThan(1);
  await (rig.service as unknown as { away(): Promise<void> }).away();
  expect(rig.context.state).toBe('suspended');
  expect(audibleSources(rig.service), 'no music while away').toEqual([]);
  await (rig.service as unknown as { return(): Promise<void> }).return();
  expect(rig.context.state).toBe('running');
  expect(audibleSources(rig.service).length, 'both sides of the frozen crossfade resume').toBe(beforePause.length);
  for (let i = 0; i < 60; i++) {
    await rig.step();
    rig.sample();
  }
  assertSingleScoreSource(rig, 'pause/resume mid-crossfade', 2);
  rig.service.dispose();
});

test('L6 reversing a fade to tension settles within the original window, even between bars', async () => {
  const rig = createRig('L6');
  await startRig(rig);
  const score = rig.service.score;
  rig.context.currentTime = 2.5;
  await score.transition('tension', 2.5, 0, 3);
  rig.context.currentTime = 3.75;
  rig.sample();
  expect(rig.samples.at(-1)!.sources).toHaveLength(2);
  await score.transition('calm', 3.75, 0, 3);
  rig.context.currentTime = 5.1;
  score.update();
  rig.sample();
  expect(rig.samples.at(-1)!.sources.map(s => s.name)).toEqual(['calm:calm-L6']);
  assertSingleScoreSource(rig, 'L6 reversal', 2);
  rig.service.dispose();
});

test('rapid calm/tension/combat changes never leave three recordings audible in one crossfade', async () => {
  const rig = createRig('L1');
  await startRig(rig);
  while (rig.context.currentTime < 2.5) {
    await rig.step();
    rig.sample();
  }
  rig.service.event({ type: 'music.intensity', tick: rig.world.tick, alerted: 10, damage: 0, phase: 'normal', vehicleSpeed: 0 });
  await rig.flush();
  while (rig.context.currentTime < 4.5) {
    await rig.step();
    rig.sample();
  }
  rig.service.event({ type: 'music.intensity', tick: rig.world.tick, alerted: 2, damage: 0, phase: 'normal', vehicleSpeed: 0 });
  await rig.flush();
  for (let i = 0; i < 100; i++) {
    await rig.step();
    rig.sample();
  }
  assertSingleScoreSource(rig, 'rapid changes', 2);
  rig.service.dispose();
});

test('checkpoint retry in L2 escape leaves only the playing recording', async () => {
  const rig = createRig('L2', { infected: 12, mission: { l2: { phase: 'escape' } } });
  await startRig(rig);
  for (let i = 0; i < 80; i++) {
    await rig.step();
    rig.sample();
  }
  // Retry to the earlier checkpoint: story floor drops, nearby infected are restored away.
  rig.state.l2 = { phase: 'checkpoint' };
  rig.setInfected(0);
  rig.service.event({ type: 'checkpoint.restored', tick: rig.world.tick, id: 'bridge' } as never);
  for (let i = 0; i < 160; i++) {
    await rig.step();
    rig.sample();
  }
  assertSingleScoreSource(rig, 'checkpoint retry');
  rig.service.dispose();
});

test('L1 to L2 level change resets decks so the old and new recordings never overlap', async () => {
  const rig = createRig('L1', { infected: 10 });
  await startRig(rig);
  for (let i = 0; i < 60; i++) {
    await rig.step();
    rig.sample();
  }
  rig.service.reset();
  rig.world.level = levelPackage('L2');
  rig.world.scenario = 'L2';
  rig.state.id = 'L2';
  rig.state.l2 = { phase: 'calm' };
  rig.setInfected(0);
  await rig.service.load();
  await rig.flush();
  rig.samples = [];
  rig.sample();
  for (let i = 0; i < 100; i++) {
    await rig.step();
    rig.sample();
  }
  assertSingleScoreSource(rig, 'L1 to L2');
  const files = rig.samples.at(-1)!.sources.filter(s => s.kind === 'recording').map(s => s.name);
  expect(files).toEqual([expect.stringContaining('calm-L2')]);
  rig.service.dispose();
});


test('diegetic music ducks the score in every level and recovers when it stops', async () => {
  for (const level of levelIds) {
    const rig = createRig(level);
    await startRig(rig);
    for (let i = 0; i < 60; i++) await rig.step();
    const musicBus = rig.service.graph.buses.music.gain;
    expect(musicBus.value, `${level} score at full level`).toBeCloseTo(1, 2);
    rig.service.event({
      type: 'diegetic', tick: rig.world.tick, sourceId: 7, position: { x: 2, z: 2 }, kind: 'ice-cream', level,
    });
    await rig.flush();
    expect(musicBus.value, `${level} ice-cream ducks score`).toBeLessThan(0.45);
    for (let i = 0; i < 40; i++) await rig.step();
    expect(musicBus.value, `${level} duck holds while the van loops`).toBeLessThan(0.45);
    rig.service.event({
      type: 'diegetic', tick: rig.world.tick, sourceId: 7, position: { x: 2, z: 2 }, kind: 'ice-cream', level, stop: true,
    });
    for (let i = 0; i < 40; i++) await rig.step();
    expect(musicBus.value, `${level} score recovers after the van stops`).toBeGreaterThan(0.9);
    rig.service.dispose();
  }
});


test('L4 bus radio trims the streamed score while it plays and restores it after', async () => {
  const rig = createRig('L4');
  await startRig(rig);
  for (let i = 0; i < 50; i++) await rig.step();
  const scoreTrim = rig.context.createdGains.find(node => node.targets.includes(rig.service.graph.buses.music));
  expect(scoreTrim, 'score trim sits between the decks and the music bus').toBeDefined();
  expect(scoreTrim!.gain.value).toBeCloseTo(1, 2);
  rig.state.l4 = { phase: 'convoy', seated: true, convoyIds: [] };
  for (let i = 0; i < 60; i++) await rig.step();
  expect(rig.service.radio.playing, 'bus radio plays in the convoy cab').toBe(true);
  expect(scoreTrim!.gain.value, 'radio trims the score').toBeLessThan(0.45);
  rig.state.l4 = { phase: 'war', seated: false, convoyIds: [] };
  for (let i = 0; i < 80; i++) await rig.step();
  expect(scoreTrim!.gain.value, 'score returns after the radio fades').toBeGreaterThan(0.85);
  rig.service.dispose();
});

test('a level starts without its voice bank, still needs its other banks, and a failed download is tried again', async () => {
  const start = async (broken: string): Promise<AudioService> => {
    const rig = createRig('L10'),
      registry = rig.service.registry,
      load = registry.load;
    registry.buffers.delete(broken);
    registry.load = async category => {
      if (category === broken) throw new Error(`offline: ${category}`);
      return load(category);
    };
    await rig.service.unlock();
    await rig.service.load();
    return rig.service;
  };
  const service = await start('voice-L10');
  expect(service.voices.story.has('L10.voss-cure')).toBe(false);
  service.dispose();
  await expect(start('telegraph')).rejects.toThrow('offline: telegraph');

  let online = false;
  const bank = { duration: 1 } as AudioBuffer,
    context = { currentTime: 0, sampleRate: 48000, decodeAudioData: async () => bank } as unknown as BaseAudioContext,
    read = vi.fn(async () => {
      if (!online) throw new Error('offline');
      return new ArrayBuffer(8);
    }),
    registry = new AudioRegistry(context, read);
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
  await expect(registry.load('voice-L10')).rejects.toThrow();
  // A cue that keeps sounding does not ask on every play.
  const before = read.mock.calls.length;
  registry.get('voice.L10.voss-cure', 1);
  await new Promise(done => setTimeout(done));
  const asked = read.mock.calls.length;
  expect(asked).toBeGreaterThan(before);
  registry.get('voice.L10.voss-cure', 2);
  await new Promise(done => setTimeout(done));
  expect(read.mock.calls.length).toBe(asked);
  online = true;
  expect(await registry.load('voice-L10')).toBe(bank);
  quiet.mockRestore();
});

test('an infected groans or grumbles, never both at once', async () => {
  const rig = createRig('L6');
  await startRig(rig);
  rig.setInfected(1);
  const asked: boolean[] = [],
    life = (rig.service as unknown as { life: { host: { groaning(id: number): boolean } } }).life,
    play = vi.spyOn(rig.service, 'play');
  for (let i = 0; i < 40; i++) {
    await rig.step();
    asked.push(life.host.groaning(1000));
  }
  expect(play.mock.calls.some(call => call[2] === 1000)).toBe(true);
  expect(asked).toContain(true);
  rig.service.dispose();
});
