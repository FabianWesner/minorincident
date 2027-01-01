import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import '../../src/levels/audio';
import { readFileSync } from 'node:fs';
import type { GraphVoice, PlayOptions } from '../../src/audio/AudioGraph';
import { AudioEventMapper, type AudioEventHost } from '../../src/audio/AudioEventMapper';
import { StoryVoices } from '../../src/audio/StoryVoices';
import { audioCues } from '../../src/data/audioCues';
import { cureHangar, cureHangarConversation } from '../../src/levels/L10/data/story';
import { levelTenDialogue } from '../../src/levels/L10/dialogue';
import { levelTenAudio } from '../../src/levels/L10/views/audio';
import { levelTenPresentation } from '../../src/levels/L10/presentation';
import type { GameEvent } from '../../src/sim/world/types';
import { ReadableLines } from '../../src/ui/readableLines';
import { StoryCaptions } from '../../src/ui/storyCaptions';
import { MissionUI } from '../../src/ui/MissionUI';
import imports from '../../assets/audio/imports.json' with { type: 'json' };

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function booth(loaded = true) {
  const world = { tick: 0 },
    context = { currentTime: 0 },
    state = { available: true, loaded, left: (() => false) as (id: string) => boolean };
  const played: { id: string; at: number; from: number; voice: GraphVoice & { cutAt?: number } }[] = [],
    ducks: [number, number][] = [],
    ended: number[] = [];
  const voices = new StoryVoices(
    {
      world,
      context,
      available: () => state.available,
      loaded: () => state.loaded,
      graph: {
        duck: (_kind, t = 0, duration = 0) => void ducks.push([t, duration]),
        endRadio: (t = context.currentTime) => void ended.push(t),
      },
      left: id => state.left(id),
      play: (id: string, options: PlayOptions) => {
        const from = options.from ?? 0,
          end = context.currentTime + audioCues[id].duration - from;
        const voice = {
          get stopped() {
            return this.cutAt !== undefined || context.currentTime >= end;
          },
          stop() {
            this.cutAt ??= context.currentTime;
          },
        } as GraphVoice & { cutAt?: number };
        played.push({ id, at: context.currentTime, from, voice });
        return voice;
      },
    },
    () => context.currentTime * 1000,
  );
  /** One rendered frame: game time and sound run together unless paused. */
  const frame = (paused = false): void => {
    if (!paused) world.tick++;
    context.currentTime += 1 / 60;
    vi.advanceTimersByTime(1000 / 60);
  };
  return { world, context, state, played, ducks, ended, voices, frame };
}
const line = (id: string, at = 0) => ({ id, text: id, at, until: at + 60 });

/** Everybody in the hangar speaks; she stays text, and so does what Voss says about the way until its shorter wording is recorded. */
const hangarVoices = cureHangarConversation.map(([id]) => id as string).filter(id => !['L10.courier-carried', 'L10.voss-delivery'].includes(id));

test('the line table: every entry has a subtitle, a declared cue in the level bank, a ledger recipe and a master of that length', () => {
  const table = levelTenAudio.lineVoices!;
  expect(Object.keys(table)).toEqual(expect.arrayContaining(['L10.farmstead', 'L10.mega-identity', ...hangarVoices]));
  const recipes = imports.cues as Record<string, { source: string }>,
    sources = imports.sources as Record<string, { file?: string; license: string }>;
  for (const [id, seconds] of Object.entries(table)) {
    expect(levelTenDialogue, id).toHaveProperty([id.replace(/\.reyes$/, '')]);
    expect(audioCues[`voice.${id}`]).toMatchObject({
      category: 'voice-L10',
      bus: 'dialogue',
      duration: seconds,
      initial: false,
      rateSpread: 0,
    });
    const source = sources[recipes[`voice.${id}`].source];
    expect(source.license).toMatch(/^Generated with Codex Sound for this project on 2026-12-(24|31)$/);
    // FLAC STREAMINFO: total samples at 48 kHz.
    const total = readFileSync(source.file!).readUInt32BE(8 + 14);
    expect(Math.abs(total / 48000 - seconds), id).toBeLessThan(0.02);
  }
  expect(levelTenPresentation.config!.audio!.levelBanks).toContain('voice-L10');
});

test('a voice starts with its subtitle, ducks the score for its length and holds the text until it is done', () => {
  const b = booth();
  expect(b.voices.speak(undefined)).toBe(0);
  const until = b.voices.speak(line('L10.voss-stay'));
  expect(b.played.map(p => p.id)).toEqual(['voice.L10.voss-stay']);
  expect(b.ducks).toEqual([[0, 2.22]]);
  expect(until).toBeGreaterThanOrEqual(2.22 * 60);
  for (let i = 0; i < 4 * 60; i++) {
    b.frame();
    b.voices.speak(line('L10.voss-stay'));
  }
  expect(b.played).toHaveLength(1);
  expect(b.voices.speak(line('L10.voss-stay'))).toBe(0);
  expect(b.voices.showing).toBe(true);
  b.voices.speak(undefined);
  expect(b.voices.showing).toBe(false);
  // Lines without a recording stay text only.
  expect(b.voices.speak(line('L10.courier-carried', 300))).toBe(0);
  expect(b.played).toHaveLength(1);
});

test('the next line cuts the voice, a pause and a lost window pick it up where it broke off, mute gives the text back', () => {
  const b = booth(),
    say = line('L10.voss-sample');
  const go = (seconds: number, paused = false): void => {
    for (let i = 0; i < seconds * 60; i++) {
      b.frame(paused);
      if (!paused) b.voices.speak(say);
    }
  };
  b.voices.speak(say);
  go(3);
  go(5, true);
  expect(b.played).toHaveLength(1);
  expect(b.played[0].voice.stopped).toBe(true);
  go(1);
  expect(b.played).toHaveLength(2);
  expect(b.played[1].from).toBeGreaterThan(2.9);
  expect(b.played[1].from).toBeLessThan(3.4);
  // The window loses focus: every one-shot is stopped, the pause menu opens, and the audio clock runs on behind it.
  b.played[1].voice.stop();
  go(30, true);
  expect(b.played).toHaveLength(2);
  go(0.1);
  expect(b.played).toHaveLength(3);
  expect(b.played[2].from).toBeGreaterThan(b.played[1].from + 0.5);
  expect(b.played[2].from).toBeLessThan(b.played[1].from + 1.2);
  b.voices.speak(line('L10.voss-cure', 999));
  expect(b.played[2].voice.stopped).toBe(true);
  expect(b.played[3].id).toBe('voice.L10.voss-cure');
  b.state.available = false;
  expect(b.voices.speak(line('L10.voss-stay', 2000))).toBe(0);
  expect(b.played).toHaveLength(4);
});

test('a recording that is not there in time leaves the line as text', () => {
  const b = booth(false);
  expect(b.voices.has('L10.farmstead')).toBe(false);
  expect(b.voices.speak(line('L10.farmstead'))).toBe(0);
  b.state.loaded = true;
  b.frame();
  b.voices.speak(line('L10.farmstead'));
  expect(b.played).toEqual([]);
});

test('the hangar scene speaks all of its recorded lines to the end, in order, each with its own subtitle', () => {
  const b = booth(),
    lines = new ReadableLines<string>(id => b.voices.has(id)),
    shownAt: Record<string, number> = {};
  let i = 0,
    at = 0;
  for (let end = 90 * 60; b.world.tick < end; b.frame()) {
    const tick = b.world.tick;
    while (i < cureHangarConversation.length && tick >= at + cureHangarConversation[i][1]) at += cureHangarConversation[i++][1];
    const said = cureHangarConversation[i];
    const shown = lines.update(
      tick,
      said ? { id: said[0], text: levelTenDialogue[said[0] as keyof typeof levelTenDialogue], at, until: at + said[1] } : undefined,
    );
    if (shown) shownAt[shown.id] ??= tick / 60;
    lines.hold(b.voices.speak(shown));
  }
  expect(b.played.map(p => p.id)).toEqual(hangarVoices.map(id => `voice.${id}`));
  for (const [n, p] of b.played.entries()) {
    expect(p.voice.cutAt, `${p.id} was cut`).toBeUndefined();
    expect(Math.abs(p.at - shownAt[p.id.replace('voice.', '')])).toBeLessThan(0.05);
    if (n) expect(p.at).toBeGreaterThanOrEqual(b.played[n - 1].at + audioCues[b.played[n - 1].id].duration);
  }
});

const chase = ['L10.finale-0', 'L10.finale-1', 'L10.finale-2'];
/** Plays the hangar conversation, then lets the courier leave after `leaveS` and hear the chase lines from `chaseS` on. */
function hangarRun(voiced: boolean, leaveS: number, chaseS: number) {
  const b = booth(voiced),
    // Without voices: the schedule as it was before any line had a recording.
    captions = voiced ? new StoryCaptions(() => b.voices) : new ReadableLines<string>(),
    text = (id: string) => levelTenDialogue[id as keyof typeof levelTenDialogue],
    said: { id: string; at: number; until: number }[] = [];
  let at = 0;
  for (const [id, ticks] of cureHangarConversation) {
    // The conversation only goes on while she is inside (LevelTenStory).
    if (at < leaveS * 60) said.push({ id, at, until: Math.min(at + ticks, leaveS * 60) });
    at += ticks;
  }
  for (const [n, id] of chase.entries())
    said.push({ id, at: (chaseS + n * 3) * 60, until: (chaseS + n * 3 + 3) * 60 });
  b.state.left = id => levelTenAudio.leftScene!(id, world as never);
  const outside = { x: cureHangar.entrance.x, z: cureHangar.min.z - 6 },
    transform = { x: 1052, z: 66 },
    world = { entities: new Map([[1, { transform }]]) },
    shown: { id: string; at: number }[] = [];
  for (; b.world.tick < 110 * 60; b.frame()) {
    const tick = b.world.tick;
    if (tick >= leaveS * 60) Object.assign(transform, outside);
    const say = said.filter(s => tick >= s.at && tick < s.until).at(-1);
    const line = captions.update(tick, say && { ...say, text: text(say.id) });
    if (line && line.id !== shown.at(-1)?.id) shown.push({ id: line.id, at: tick / 60 });
    captions.hold(b.voices.speak(line));
  }
  return { ...b, shown, first: (id: string) => shown.find(s => s.id === id)?.at };
}

test('a courier who leaves the hangar takes no voice along: it fades, the rest is text, and the chase lines come as without voices', () => {
  for (const [leave, from] of [
    [29.2, 33.7],
    [31.7, 51.7],
    [20, 24],
  ]) {
    const read = hangarRun(false, leave, from),
      heard = hangarRun(true, leave, from);
    // Nothing starts or sounds behind her; a voice cut by the door gives the score back half a second later.
    for (const p of heard.played.filter(p => !p.id.includes('finale'))) {
      expect(p.at).toBeLessThanOrEqual(leave);
      expect(p.voice.stopped).toBe(true);
      if (p.at + audioCues[p.id].duration > leave + 0.1) {
        expect(p.voice.cutAt).toBeCloseTo(leave, 1);
        expect(p.voice.fadeOut).toBe(0.5);
        expect(heard.ended.some(at => Math.abs(at - leave - 0.5) < 0.06)).toBe(true);
      }
    }
    expect(new Set(heard.shown.map(line => line.id)).size, 'a line comes back').toBe(heard.shown.length);
    for (const [n, line] of heard.shown.entries())
      if (n) expect(line.at - heard.shown[n - 1].at, `${heard.shown[n - 1].id} only flashes`).toBeGreaterThan(2.4);
    for (const line of read.shown) {
      expect(heard.first(line.id), `${line.id} is lost`).toBeDefined();
      // The first comes at once; the ones after it only wait until the one before has been heard.
      if (line.id.includes('finale')) expect(heard.first(line.id), line.id).toBeLessThanOrEqual(line.at + (line.id === chase[0] ? 0.02 : 0.6));
    }
  }
});

test('a courier who stays hears the whole conversation', () => {
  const stay = hangarRun(true, 200, 200);
  expect(stay.played.map(p => p.id)).toEqual(hangarVoices.map(id => `voice.${id}`));
  for (const p of stay.played) expect(p.voice.cutAt).toBeUndefined();
});

test('a restored checkpoint ends the voice and the captions of the lost attempt, and keeps what was said before it', () => {
  const b = booth(),
    handlers = new Map<string, (e: object) => void>(),
    state: { subtitle?: { id: string; text: string; until: number } } = {};
  const ui = Object.assign(Object.create(MissionUI.prototype) as object, {
    world: {
      events: { on: (type: string, run: (e: object) => void) => (handlers.set(type, run), () => handlers.delete(type)) },
      systems: { missions: { state } },
      get tick() {
        return b.world.tick;
      },
    },
    lineVoice: () => b.voices,
    captions: new StoryCaptions(() => b.voices),
    captionSeen: { id: '', until: -1, at: 0 },
    speakers: new Map(),
  }) as unknown as {
    listen(): () => void;
    caption(s: typeof state.subtitle): ReturnType<StoryCaptions['update']>;
    captions: StoryCaptions;
  };
  const frames = (seconds: number): string[] => {
    const seen: string[] = [];
    for (let i = 0; i < seconds * 60; i++) {
      b.frame();
      if (state.subtitle && state.subtitle.until <= b.world.tick) state.subtitle = undefined;
      const line = ui.caption(state.subtitle);
      ui.captions.hold(b.voices.speak(line));
      if (line && seen.at(-1) !== line.id) seen.push(line.id);
    }
    return seen;
  };
  const say = (id: string): void => void (state.subtitle = { id, text: id, until: b.world.tick + 60 });
  const stop = ui.listen();
  say('L10.voss-sample');
  frames(1);
  say('L10.courier-carried'); // waits behind the recording when the checkpoint is saved
  frames(1);
  handlers.get('checkpoint.set')!({ type: 'checkpoint.set', id: 'hangar', tick: b.world.tick });
  frames(1);
  say('L10.voss-stay');
  frames(2);
  expect(b.played).toHaveLength(1);
  // Death and respawn: the checkpoint was saved while a line of its own was on.
  state.subtitle = { id: 'L10.voss-cure', text: 'cure', until: b.world.tick + 60 };
  handlers.get('checkpoint.restored')!({ type: 'checkpoint.restored', id: 'hangar', tick: b.world.tick });
  expect(b.played[0].voice.stopped).toBe(true);
  const seen = frames(12);
  expect([...seen].sort()).toEqual(['L10.courier-carried', 'L10.voss-cure']);
  expect(b.played.map(p => p.id)).toEqual(['voice.L10.voss-sample', 'voice.L10.voss-cure']);
  stop();
  expect(handlers.size).toBe(0);
});

test('a recorded radio line plays no generic radio cue; an unrecorded one keeps it', () => {
  const play = vi.fn(),
    caption = vi.fn(),
    duck = vi.fn();
  const host = {
    available: () => true,
    level: () => 'L1',
    arc: () => null,
    storyScore: () => false,
    context: { currentTime: 1 },
    alarm: { onEvent: () => false },
    graph: { duck },
    play,
    caption,
    world: { entities: new Map() },
    spoken: (id: string) => id === 'L10.farmstead',
  } as unknown as AudioEventHost;
  const mapper = new AudioEventMapper(host);
  mapper.event({ type: 'dialogue.line', tick: 1, id: 'L10.farmstead', text: 'a' } as GameEvent);
  expect(play).not.toHaveBeenCalled();
  expect(duck).not.toHaveBeenCalled();
  expect(caption).toHaveBeenCalledTimes(1);
  mapper.event({ type: 'dialogue.line', tick: 1, id: 'L10.other', text: 'b' } as GameEvent);
  expect(play).toHaveBeenCalledWith('dialogue.radio', expect.anything());
  expect(duck).toHaveBeenCalledTimes(1);
});
