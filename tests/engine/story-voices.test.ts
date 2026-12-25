import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import '../../src/levels/audio';
import { readFileSync } from 'node:fs';
import type { GraphVoice, PlayOptions } from '../../src/audio/AudioGraph';
import { AudioEventMapper, type AudioEventHost } from '../../src/audio/AudioEventMapper';
import { StoryVoices } from '../../src/audio/StoryVoices';
import { audioCues } from '../../src/data/audioCues';
import { cureHangarConversation } from '../../src/levels/L10/data/story';
import { levelTenDialogue } from '../../src/levels/L10/dialogue';
import { levelTenAudio } from '../../src/levels/L10/views/audio';
import { levelTenPresentation } from '../../src/levels/L10/presentation';
import type { GameEvent } from '../../src/sim/world/types';
import { ReadableLines } from '../../src/ui/readableLines';
import imports from '../../assets/audio/imports.json' with { type: 'json' };

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function booth(loaded = true) {
  const world = { tick: 0 },
    context = { currentTime: 0 },
    state = { available: true, loaded };
  const played: { id: string; at: number; from: number; voice: GraphVoice & { cutAt?: number } }[] = [],
    ducks: [number, number][] = [],
    ended: number[] = [];
  const voices = new StoryVoices(
    {
      world,
      context,
      available: () => state.available,
      loaded: () => state.loaded,
      graph: { duck: (_kind, t = 0, duration = 0) => void ducks.push([t, duration]), endRadio: () => void ended.push(context.currentTime) },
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

test('the line table: every entry has a subtitle, a declared cue in the level bank, a ledger recipe and a master of that length', () => {
  const table = levelTenAudio.lineVoices!;
  expect(Object.keys(table).sort()).toEqual([
    'L10.farmstead',
    'L10.mega-identity',
    'L10.sam-delivery',
    'L10.voss-cure',
    'L10.voss-sample',
    'L10.voss-stay',
  ]);
  const recipes = imports.cues as Record<string, { source: string }>,
    sources = imports.sources as Record<string, { file?: string; license: string }>;
  for (const [id, seconds] of Object.entries(table)) {
    expect(levelTenDialogue, id).toHaveProperty([id]);
    expect(audioCues[`voice.${id}`]).toMatchObject({
      category: 'voice-L10',
      bus: 'dialogue',
      duration: seconds,
      initial: false,
      rateSpread: 0,
    });
    const source = sources[recipes[`voice.${id}`].source];
    expect(source.license).toBe('Generated with Codex Sound for this project on 2026-12-24');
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
  expect(b.ducks).toEqual([[0, 3.24]]);
  expect(until).toBeGreaterThanOrEqual(3.24 * 60);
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
  expect(b.voices.speak(line('L10.voss-intro', 300))).toBe(0);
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
  b.played[1].voice.stop(); // blur stops every one-shot
  go(0.1);
  expect(b.played).toHaveLength(3);
  expect(b.played[2].from).toBeGreaterThan(b.played[1].from + 0.5);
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
  expect(b.played.map(p => p.id)).toEqual([
    'voice.L10.voss-sample',
    'voice.L10.voss-cure',
    'voice.L10.voss-stay',
    'voice.L10.sam-delivery',
  ]);
  for (const [n, p] of b.played.entries()) {
    expect(p.voice.cutAt, `${p.id} was cut`).toBeUndefined();
    expect(Math.abs(p.at - shownAt[p.id.replace('voice.', '')])).toBeLessThan(0.05);
    if (n) expect(p.at).toBeGreaterThanOrEqual(b.played[n - 1].at + audioCues[b.played[n - 1].id].duration);
  }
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
