import { expect, test } from 'vitest';
import '../../src/levels/audio';
import { AudioGraph, type GraphVoice } from '../../src/audio/AudioGraph';
import { LevelAlarms } from '../../src/audio/BaseAlarm';
import { AudioEventMapper, type AudioEventHost } from '../../src/audio/AudioEventMapper';
import { audioCues } from '../../src/data/audioCues';
import { l4 } from '../../src/levels/L4/data';
import { levelConfig } from '../../src/presentation/levelPresentation';
import { levelPackage } from '../../src/sim/level/levelRegistry';
import type { SimWorld } from '../../src/sim/root/SimWorld';

class FakeParam {
  value: number;
  constructor(initial = 0) {
    this.value = initial;
  }
  setValueAtTime(value: number): this {
    this.value = value;
    return this;
  }
  linearRampToValueAtTime(value: number): this {
    this.value = value;
    return this;
  }
  exponentialRampToValueAtTime(value: number): this {
    this.value = value;
    return this;
  }
  setTargetAtTime(value: number): this {
    this.value = value;
    return this;
  }
  cancelScheduledValues(): this {
    return this;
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
  sampleRate = 48000;
  destination = {};
  listener = { positionX: new FakeParam(), positionY: new FakeParam(), positionZ: new FakeParam(), setPosition() {}, setOrientation() {} };
  createGain() {
    return fakeNode({ gain: new FakeParam(1) });
  }
  createBiquadFilter() {
    return fakeNode({ type: 'lowpass', frequency: new FakeParam(), Q: new FakeParam() });
  }
  createDynamicsCompressor() {
    return fakeNode({ threshold: new FakeParam(), knee: new FakeParam(), ratio: new FakeParam(), attack: new FakeParam(), release: new FakeParam() });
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
    return fakeNode({
      buffer: null as unknown,
      loop: false,
      loopStart: 0,
      loopEnd: 0,
      playbackRate: new FakeParam(1),
      onended: null as null | (() => void),
      start() {},
      stop() {},
    });
  }
  createPanner() {
    return fakeNode({
      panningModel: 'equalpower',
      distanceModel: 'inverse',
      refDistance: 1,
      maxDistance: 10000,
      rolloffFactor: 1,
      positionX: new FakeParam(),
      positionY: new FakeParam(),
      positionZ: new FakeParam(),
    });
  }
}
function createRig() {
  const context = new FakeAudioContext();
  const graph = new AudioGraph(context as unknown as BaseAudioContext, 'high');
  const alarms = new LevelAlarms(graph, () => {}, () => levelConfig(levelPackage('L4')).audio);
  const buffer = context.createBuffer(1, 48000, 48000) as unknown as AudioBuffer;
  const world = { tick: 0, entities: { get: () => undefined }, systems: {} } as unknown as SimWorld;
  const loops = new Map<string, GraphVoice>();
  const host: AudioEventHost = {
    world,
    context: context as unknown as AudioContext,
    graph,
    alarm: alarms,
    arc: () => null,
    level: () => 'L4',
    storyScore: () => false,
    settings: { tinnitus: false },
    available: () => true,
    offscreen: () => false,
    play: (id, options = {}) => {
      const cue = audioCues[id];
      if (!cue) return null;
      return graph.play(cue, buffer, { ...options, time: options.time ?? context.currentTime });
    },
    loop: (key, id, options) => {
      const voice = host.play(id, { ...options, loop: true });
      if (voice) loops.set(key, voice);
      return voice;
    },
    stopLoop: key => {
      loops.get(key)?.stop();
      loops.delete(key);
    },
    caption: () => {},
    ring: () => {},
    haptic: () => {},
    musicIntensity: () => {},
    stinger: () => {},
    pickupFanfare: () => {},
  };
  const mapper = new AudioEventMapper(host);
  const sirenVoices = () => [...graph.active.values()].filter(voice => voice.cue === 'base.siren');
  const advance = (dt: number) => {
    context.currentTime = Math.round((context.currentTime + dt) * 10000) / 10000;
    graph.retire(context.currentTime);
    mapper.advance();
    alarms.update(context.currentTime);
  };
  const combatBurst = () => {
    // A heavy stacked fight like squad Bravo's arrival: several shooters, distinct weapon cues (the same-cue burst cap trims each to 7).
    let shot = 0;
    for (const weapon of ['rifle', 'pistol', 'shotgun', 'hunting-rifle', 'hmg'] as const)
      for (let i = 0; i < 7; i++, shot++)
        mapper.event({
          type: 'ally.attack',
          tick: world.tick,
          sourceId: 10 + shot,
          targetId: 0,
          role: 'soldier',
          weapon,
          hit: true,
          from: { x: -3.5 + (shot % 5), z: 24.8 - (shot % 3) },
          to: { x: 0, z: 25 },
        } satisfies Parameters<AudioEventMapper['event']>[0]);
  };
  return { context, graph, alarms, mapper, sirenVoices, advance, combatBurst };
}

test('ringing the L4 siren keeps its voices sounding through the combat and fades at the authored end', () => {
  const rig = createRig();
  rig.mapper.event({ type: 'l4.siren', tick: 0, at: { x: -21, z: -18.5 }, lured: 20 });
  expect(rig.alarms.siren.active, 'siren starts on l4.siren').toBe(true);
  expect(rig.sirenVoices(), 'two town-hall speakers and the non-positional bed').toHaveLength(3);
  const bed = rig.sirenVoices().find(voice => !voice.position);
  expect(bed, 'bed voice is present').toBeDefined();
  expect(bed!.source.loop).toBe(true);
  expect(bed!.baseGain, 'the wail carries over combat away from the town-hall horns').toBeGreaterThanOrEqual(0.2);

  const holdS = l4.opening.sirenAudio.holdS,
    fadeS = l4.opening.sirenAudio.fadeS;
  expect(holdS + fadeS, 'the siren holds through the whole lure').toBeGreaterThanOrEqual(l4.opening.lure.lureS);
  // Heavy fire at the Lakeshore post: the old limiter stole the priority-90 voices within half a second.
  for (let step = 0; step < Math.round((holdS - 0.1) * 10); step++) {
    if (step % 4 === 0) rig.combatBurst();
    rig.advance(0.1);
    const voices = rig.sirenVoices();
    expect(voices, `siren still playing at ${((step + 1) * 0.1).toFixed(1)} s`).toHaveLength(3);
    expect(voices.every(voice => !voice.stopped), `siren voices alive at ${((step + 1) * 0.1).toFixed(1)} s`).toBe(true);
  }
  const beforeFade = rig.sirenVoices().find(voice => !voice.position)!.baseGain;
  for (let step = 0; step < Math.round((fadeS / 2) * 10); step++) {
    if (step % 4 === 0) rig.combatBurst();
    rig.advance(0.1);
  }
  const midFade = rig.sirenVoices().find(voice => !voice.position)!.baseGain;
  expect(midFade, 'siren fades naturally instead of cutting out').toBeGreaterThan(0);
  expect(midFade).toBeLessThan(beforeFade * 0.8);
  for (let t = 0; t < fadeS; t += 0.1) rig.advance(0.1);
  expect(rig.alarms.siren.active, 'siren releases after the authored fade').toBe(false);
  expect(rig.sirenVoices()).toHaveLength(0);
});
