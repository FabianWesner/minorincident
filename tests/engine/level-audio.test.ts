import { firstLevel, levelIds } from '../../src/sim/level/level';
import { expect, test, vi } from 'vitest';
import '../../src/levels/audio';
import { audioCategories, audioCues, eventCues, resolvedAudioCue } from '../../src/data/audioCues';
import { AudioEventMapper, type AudioEventHost } from '../../src/audio/AudioEventMapper';
import { levelConfig } from '../../src/presentation/levelPresentation';
import { levelPackage } from '../../src/sim/level/levelRegistry';
import { levelAudio, levelAudioSynthesis, levelMusic, storyBeat } from '../../src/audio/levelAudio';
import { MusicDirector } from '../../src/audio/MusicDirector';
import { AudioService } from '../../src/audio/AudioService';
import { engineMix } from '../../src/audio/vehicleEngine';
import type { MissionState } from '../../src/sim/missions/types';
import type { GameEvent } from '../../src/sim/world/types';

test('level packages register their own banks, event cues and reactions (src/levels/LN/views/audio.ts)', () => {
  expect(audioCategories).toContain('l1arc');
  expect(audioCategories).toContain('street-panic');
  expect(audioCategories).toContain('music-L10-fx');
  expect(audioCues['l1.blast'].category).toBe('l1arc');
  expect(audioCues['l1.blast'].offset).toBeCloseTo(12.83);
  expect(audioCues['l1.ringing'].offset).toBeCloseTo(13.81);
  expect(audioCues['l1.outro.sting'].category).toBe('l1arc');
  expect(eventCues['follower.alarm']).toBe('civilian.hey');
  expect(audioCues[eventCues['follower.alarm']!]).toBeDefined();
  for (const id of ['street.panic.glass', 'street.panic.scream', 'street.panic.loop', 'street.panic.infected', 'street.panic.run', 'street.panic.car-alarm', 'street.panic.fall', 'street.panic.distant'])
    expect(audioCues[id], `shared panic cue ${id}`).toBeDefined();
  expect(eventCues['l2.alarm']).toBe('facility.alarm-bell');
  expect(eventCues['l6.bang']).toBe('door.wood');
  expect(levelMusic('L10')?.pursuit?.heartbeat).toBe('l10.heartbeat');
  expect(levelConfig(levelPackage('L10')).hud.checkpointNames['cure-complex']).toBe('the dispersal complex');

  const arcEvent = vi.fn(),
    play = vi.fn(),
    stinger = vi.fn();
  const host = {
    available: () => true,
    arc: () => ({ phase: 'calm', event: arcEvent }),
    level: () => 'L4',
    storyScore: () => false,
    context: { currentTime: 1 },
    play,
    stinger,
    caption: vi.fn(),
    alarm: { onEvent: () => false },
    world: { entities: new Map() },
  } as unknown as AudioEventHost;
  const mapper = new AudioEventMapper(host);
  mapper.event({ type: 'l1.blast', tick: 1 } as GameEvent);
  expect(arcEvent).toHaveBeenCalledWith('l1.blast', 1);
  mapper.event({ type: 'l6.bang', tick: 1, breach: 0, position: { x: 1, z: 2 } } as GameEvent);
  expect(play).toHaveBeenCalledWith('door.wood', expect.objectContaining({ position: { x: 1, z: 2 }, priority: 110 }));
  mapper.event({ type: 'l4.beat', tick: 1 } as GameEvent);
  expect(play).toHaveBeenCalledWith('civilian.scream', expect.anything(), undefined);
  expect(stinger).toHaveBeenCalledWith('elite', 'L4');
  play.mockClear();
  mapper.event({ type: 'civilian.saved', tick: 2, id: 21 });
  mapper.event({ type: 'escort.revived', tick: 3, id: 22 });
  expect(play).toHaveBeenCalledTimes(1);
  expect(play).toHaveBeenCalledWith('ui.pickup', expect.anything(), 21);
  mapper.beginLevel();
  mapper.event({ type: 'escort.revived', tick: 1, id: 22 });
  expect(play).toHaveBeenCalledTimes(2);
});

test('shipped audio synthesis categories have one source owner', () => {
  const sources = levelAudioSynthesis([levelAudio('L10')!]);
  expect(sources.get('music-L10-fx')?.sourcePath).toBe('src/levels/L10/views/synthesis.ts');
  const synthesize = () => new Float32Array();
  expect(() => levelAudioSynthesis([
    { synthesis: { same: { sourcePath: 'one', synthesize } } },
    { synthesis: { same: { sourcePath: 'two', synthesize } } },
  ])).toThrow('Duplicate audio synthesis category: same');
});

test('each level package owns its score: recordings, story beats and gates (LevelMusic)', () => {
  // Every level streams its own calm and tension recordings; only L1 and L10 name a combat recording.
  for (const id of levelIds) expect(levelMusic(id)?.streams.calm).toBe(`calm-${id}`);
  expect(levelMusic('L1')?.streams.combat).toBe('combat');
  expect(levelMusic('L2')?.streams.combat).toBeUndefined();
  expect(levelMusic('L10')?.finaleStreams?.combat).toBe('tension-L7');
  expect(levelMusic('L5')?.ready).toBeTypeOf('function');
  expect(typeof levelAudio('L10')?.createLayer).toBe('function');
  expect(levelMusic('sandbox')).toBeUndefined();

  const mission = (id: string, extra: object): MissionState =>
    ({ id, phase: 'playing', steps: {}, states: {}, counters: {}, ...extra }) as unknown as MissionState;
  // Only the level's own playing mission sets a beat.
  expect(storyBeat('L2', mission('L1', {}))).toEqual({ beat: 'safe', minimum: 0 });
  expect(storyBeat('L1', { ...mission('L1', {}), phase: 'briefing' } as MissionState)).toEqual({ beat: 'safe', minimum: 0 });
  expect(storyBeat('L1', mission('L1', { l1: { phase: 'accident' } })).minimum).toBe(0.25);
  expect(storyBeat('L1', mission('L1', { l1: { phase: 'accident' }, steps: { firestation: { status: 'completed' } } }))).toEqual({
    beat: 'safe',
    minimum: 0,
  });
  expect(storyBeat('L2', mission('L2', { l2: { phase: 'collapse' } })).minimum).toBe(0.5);
  expect(storyBeat('L3', mission('L3', { steps: { car: { status: 'active' }, gates: { status: 'active' } } })).beat).toBe('gates');
  expect(storyBeat('L4', mission('L4', { l4: { phase: 'cellar' } })).minimum).toBe(0.25);
  expect(storyBeat('L8', mission('L8', { states: { breached: true } })).beat).toBe('breach');
  expect(storyBeat('L6', mission('L6', {})).minimum).toBe(0);
  const hunter = storyBeat('L10', mission('L10', { states: { 'mega-reveal-seen': true, 'mega-reveal-active': true } }));
  expect(hunter).toMatchObject({ beat: 'hunter', minimum: 0.5, hunted: true, reveal: true, finale: false });
  const released = mission('L10', { states: { 'cure-released': true } });
  expect(storyBeat('L10', released)).toMatchObject({ beat: 'released', minimum: 0, finale: true, over: true });
  expect(levelMusic('L10')?.released?.(released)).toBe(true);
});

test('level packages keep their score tempo for bar-synced transitions and never register music stems', () => {
  expect(levelMusic('L3')?.bpm).toBe(128);
  expect(levelMusic('L4')?.bpm).toBe(96);
  expect(levelMusic('L7')?.bpm).toBeUndefined();
  expect(new MusicDirector('L4').bar).toBeCloseTo(2.5);
  expect(new MusicDirector('L9').bar, 'default tempo').toBe(2);
  // Only the music bus sprite and L10's farm cues remain; no level registers layered stem cues or banks.
  expect(Object.keys(audioCues).filter(id => /^music\.L\d+\./.test(id))).toEqual([]);
  expect(audioCategories.filter(category => /^music-L\d+$/.test(category))).toEqual(['music-L6']);
});

test('L10 audio layer owns the siren, cure vent and release music', () => {
  const param = () => ({ value: 0, linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() });
  const stops = vi.fn();
  const audioNode = () => ({ connect: vi.fn(function (this: unknown, next: unknown) { return next; }), disconnect: vi.fn() });
  const context = {
    currentTime: 0,
    createGain: () => ({ ...audioNode(), gain: param() }),
    createBiquadFilter: () => ({ ...audioNode(), frequency: param(), Q: param() }),
    createOscillator: () => ({ ...audioNode(), detune: param(), frequency: param(), start: vi.fn(), stop: stops }),
  };
  const state: { cureFront?: { elapsed: number; fronts: { x: number; z: number }[] } } = {};
  const world = { tick: 0, entities: new Map(), systems: { missions: { state } } };
  const play = vi.fn(() => ({})), loop = vi.fn(), stopLoop = vi.fn();
  const layer = levelAudio('L10')!.createLayer!({ world, context, musicBus: audioNode(), play, loop, stopLoop, muteAmbientOneShots: vi.fn() } as never);
  const player = { transform: { x: 1180, z: 95 } } as never;
  layer.update(player);
  expect(stopLoop).toHaveBeenCalledWith('tide:vent');
  layer.ambient!(player);
  expect(play).toHaveBeenCalledTimes(1);
  layer.ambient!(player);
  expect(play).toHaveBeenCalledTimes(1);
  expect(stopLoop).toHaveBeenCalledWith('dawn:birds');
  state.cureFront = { elapsed: 480, fronts: [{ x: 30, z: 40 }] };
  world.tick = 3000;
  layer.update(player);
  expect(loop).toHaveBeenCalledWith('tide:vent', 'generator.idle', expect.objectContaining({ position: { x: 30, y: 2, z: 40 } }));
  layer.ambient!(player);
  expect(play).toHaveBeenCalledTimes(1);
  expect(loop).toHaveBeenCalledWith('dawn:birds', 'bed.birds', expect.objectContaining({ gain: expect.any(Number) }));
  layer.dispose();
  expect(stops).toHaveBeenCalledTimes(9);
});

test('level-owned audio layers drive the convoy radio, shelter and sanctuary ambience', () => {
  const updateRadio = vi.fn(), muteAmbientOneShots = vi.fn(), play = vi.fn(), loop = vi.fn(), stopLoop = vi.fn();
  const player = { transform: { x: 0, z: 0 } } as never;
  const l4State = { phase: 'convoy', seated: true, convoyIds: [17, 17, 17, 17, 17] };
  const l4World = {
    systems: { missions: { state: { l4: l4State } } },
    entities: { get: (id: number) => id === 17 ? { transform: { x: 3, z: 4 } } : undefined },
  };
  const l4Layer = levelAudio('L4')!.createLayer!({ world: l4World, updateRadio } as never);
  l4Layer.update(player);
  expect(updateRadio).toHaveBeenLastCalledWith(true, true, 5, expect.objectContaining({ gain: 0.6 }));
  l4State.phase = 'war'; l4State.seated = false;
  l4Layer.update(player);
  expect(updateRadio).toHaveBeenLastCalledWith(false, false, 5, expect.anything());
  l4Layer.dispose();

  const metro = { phase: 'shelter' };
  const l6World = { tick: 0, systems: { missions: { state: { l6: metro } } } };
  const l6Layer = levelAudio('L6')!.createLayer!({ world: l6World, muteAmbientOneShots, play } as never);
  // The blackout bed (12-17, astra-13) adds a sparse tick/groan ambience from tick 214 on; the radio cadence is asserted on its own cues.
  const radio = () => play.mock.calls.filter(([cue]) => cue === 'dialogue.radio' || cue === 'ui.switch').length;
  const bed = () => play.mock.calls.filter(([cue]) => cue === 'infected.vocal' || cue === 'ui.tick').length;
  l6Layer.ambient!(player);
  expect(muteAmbientOneShots).toHaveBeenCalledTimes(1);
  expect(play).toHaveBeenCalledWith('dialogue.radio', expect.anything());
  expect(radio()).toBe(1);
  expect(bed(), 'no blackout bed before tick 214').toBe(0);
  l6World.tick = 213; l6Layer.ambient!(player);
  expect(play).toHaveBeenCalledTimes(1);
  l6World.tick = 214; l6Layer.ambient!(player);
  expect(bed()).toBe(1);
  l6World.tick = 599; l6Layer.ambient!(player);
  expect(radio(), 'radio waits for its interval').toBe(1);
  l6World.tick = 600; l6Layer.ambient!(player);
  expect(radio()).toBe(2);
  expect(play).toHaveBeenCalledWith('ui.switch', expect.anything());
  metro.phase = 'escape'; l6World.tick = 1200; l6Layer.ambient!(player);
  expect(radio(), 'no radio outside the shelter phase').toBe(2);
  expect(muteAmbientOneShots).toHaveBeenCalledTimes(6);
  l6Layer.dispose();

  const state = { id: 'L8', states: { breached: false } };
  const l8Layer = levelAudio('L8')!.createLayer!({ world: { systems: { missions: { state } } }, loop, stopLoop } as never);
  l8Layer.ambient!(player);
  expect(loop).toHaveBeenCalledWith('calm-bed', 'bed.zoo-animals', expect.objectContaining({ gain: 0.65 }));
  state.states.breached = true; l8Layer.ambient!(player);
  expect(stopLoop).toHaveBeenCalledWith('calm-bed');
  l8Layer.dispose();
});


test('audio prefetch task budget bounds preparation without changing task order', () => {
  const prepare = vi.fn<(...args: unknown[]) => Promise<void>>(async () => {});
  const load = vi.fn<(...args: unknown[]) => Promise<void>>(async () => {});
  const world: { scenario: string; level: import('../../src/sim/level/level').LevelPackage | undefined } = { scenario: 'L7', level: levelPackage('L7') };
  const service = Object.assign(Object.create(AudioService.prototype) as object, { world, registry: { prepare, load } }) as unknown as AudioService;
  service.prefetchLevelBanks();
  expect(prepare).toHaveBeenCalledWith('L7', false);
  expect(load.mock.calls.map(([bank]) => bank)).toEqual(['pickups', 'weapons']);
  prepare.mockClear(); load.mockClear();
  world.scenario = 'L1'; world.level = levelPackage('L1');
  service.prefetchLevelBanks();
  expect(prepare).not.toHaveBeenCalled();
  expect(load).not.toHaveBeenCalled();
});

test('the hangar conversation stays local and the release order reaches the radio mapper', () => {
  const caption = vi.fn(), play = vi.fn();
  const host = { caption, play } as unknown as AudioEventHost;
  const line = (id: string) => levelAudio('L10')!.event!({ type: 'dialogue.line', tick: 1, id, text: id }, host, 0);
  expect(line('L10.voss-intro')).toBe(true);
  expect(line('L10.sam-delivery.reyes')).toBe(true);
  expect(caption).toHaveBeenCalledTimes(2);
  expect(play).not.toHaveBeenCalled();
  expect(line('L10.release')).toBe(false);
});

test('crossing passengers keep their captions without replaying the gate broadcast', () => {
  const caption = vi.fn(), play = vi.fn();
  const host = { caption, play } as unknown as AudioEventHost;
  const line = (id: string) => levelAudio('L9')!.event!({ type: 'dialogue.line', tick: 1, id, text: id }, host, 0);
  expect(line('L9.clingers')).toBe(true);
  expect(caption).toHaveBeenCalledWith('L9.clingers', undefined, expect.any(Number));
  expect(play).not.toHaveBeenCalled();
  expect(line('L9.gate')).toBe(true);
  expect(play).toHaveBeenCalledWith('dialogue.radio', expect.anything());
});

test('crossing engine stages retain their shared layers, roughness and no-fire policy', () => {
  const loop = vi.fn(), stopLoop = vi.fn();
  const host = { loop, stopLoop } as unknown as AudioEventHost;
  const entity = { vehicle: { floor: true, stage: 3 } } as unknown as import('../../src/sim/world/types').EntitySnapshot;
  const event = { type: 'vehicle.sound', phase: 'engine', tick: 1, rpm: 3500, speed: 0, inCar: false } as Extract<GameEvent, { type: 'vehicle.sound' }>;
  const context = { entity, source: 7, position: { x: 0, z: 0 } };
  expect(levelAudio('L9')!.vehicleEngine!(event, host, context)).toBe(true);
  // Stage 3 runs the shared diesel slower (0.78) through the 1900 Hz damage filter.
  const idle = engineMix(0, 0);
  expect(loop).toHaveBeenCalledWith('vehicle:7:low', 'vehicle.diesel-idle', expect.objectContaining({ gain: idle.idle, lowpass: 1900, rate: idle.rate * 0.78 }), 7);
  expect(loop).toHaveBeenCalledWith('vehicle:7:high', 'vehicle.diesel-load', expect.objectContaining({ gain: idle.drive, lowpass: 1900, rate: idle.rate * 0.78 }), 7);
  expect(loop).toHaveBeenCalledWith('vehicle:7:sputter', 'vehicle.sputter', expect.objectContaining({ gain: 0.5, rate: 0.84, lowpass: 1900 }), 7);
  expect(stopLoop).toHaveBeenCalledWith('vehicle:7:fire');
  loop.mockClear();
  entity.vehicle!.floor = false;
  expect(levelAudio('L9')!.vehicleEngine!(event, host, context)).toBe(false);
  expect(loop).not.toHaveBeenCalled();
});

test('crossing damage effects use staged exhaust while ordinary vehicles retain ordinary bursts', () => {
  const vehicle = levelPackage('L9')!.presentation!.vehicle!;
  const entity = { vehicle: { floor: true, stage: 4 } } as unknown as import('../../src/sim/world/types').EntitySnapshot;
  expect(vehicle.smokeColumn!(entity, true)).toEqual({ rate: 2.5, size: 1.8, shade: 0.22, trail: 0.7 });
  const ordinary = vi.fn();
  vehicle.damageEffects!(entity, ordinary);
  expect(ordinary).not.toHaveBeenCalled();
  entity.vehicle!.floor = false;
  expect(vehicle.smokeColumn!(entity, false)).toBeUndefined();
  vehicle.damageEffects!(entity, ordinary);
  expect(ordinary).toHaveBeenCalledOnce();
});


test('sandbox audio loads the default score without a campaign package', async () => {
  const prepare = vi.fn(async () => {});
  const reset = vi.fn();
  const world = { scenario: 'scene-lab', level: null, seed: 1, systems: { districts: null }, entities: new Map() };
  const service = Object.assign(Object.create(AudioService.prototype), {
    world, reset, score: {}, graph: {}, generation: 1,
    registry: { prepare, reset: vi.fn(), load: vi.fn(async () => {}) },
  }) as AudioService;
  await service.load();
  expect(reset).toHaveBeenCalledOnce();
  expect(prepare).toHaveBeenCalledWith(firstLevel(), false);
});

test('every shared cue a level declares resolves to a loadable bank (L10 cure recording uses the music-L6 bank)', () => {
  const cure = resolvedAudioCue('cure.recording');
  expect(cure?.category).toBe('music-L6');
  expect(cure?.bus).toBe('dialogue');
  expect(cure?.duration).toBeGreaterThan(0);
  for (const id of levelIds) {
    const audio = levelConfig(levelPackage(id)).audio;
    for (const cue of audio.levelCues ?? []) expect(audioCategories, `${id} ${cue}`).toContain(resolvedAudioCue(cue)?.category);
  }
  expect(levelConfig(levelPackage('L10')).audio.levelCues).toContain('cure.recording');
});
