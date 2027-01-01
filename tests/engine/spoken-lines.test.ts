/** Who stands in front of her and speaks is heard: only with a recording, from where he stands, in films as well. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import '../../src/levels/audio';
import { speakerPlace } from '../../src/audio/LineVoices';
import type { GraphVoice, PlayOptions } from '../../src/audio/AudioGraph';
import { levelAudio, levelAudios, lineOf, lineVoiceCue } from '../../src/audio/levelAudio';
import { loudnessCurve } from '../../src/audio/loudness';
import { StoryVoices, type StoryVoiceHost } from '../../src/audio/StoryVoices';
import { audioCues } from '../../src/data/audioCues';
import { cureHangarConversation } from '../../src/levels/L10/data/story';
import { levelTenDialogue } from '../../src/levels/L10/dialogue';
import { FilmLine } from '../../src/render/filmLine';
import { packFace, unpackFace } from '../../src/render/characters/emotion/faces';
import { MissionUI } from '../../src/ui/MissionUI';
import { StoryCaptions } from '../../src/ui/storyCaptions';
import { moodOf, restOf, size, Words, write } from '../../tools/filmmotion/crowd/street/letter';
import { peace } from '../../tools/filmmotion/life/moods';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function studio(more: Partial<StoryVoiceHost> = {}) {
  const world = { tick: 0, still: 0 },
    context = { currentTime: 0 },
    played: { id: string; at: number; options: PlayOptions; voice: GraphVoice & { cutAt?: number } }[] = [];
  const voices = new StoryVoices(
    {
      world,
      context,
      clock: () => world.tick + world.still,
      available: () => true,
      loaded: () => true,
      left: () => false,
      lineOf: text => lineOf('L10', text),
      place: () => ({ x: 3, y: 1, z: 0 }),
      loudness: () => 0.5,
      graph: { duck: () => {}, endRadio: () => {} },
      ...more,
      play: (id, options) => {
        const end = context.currentTime + audioCues[id].duration - (options.from ?? 0);
        let cutAt: number | undefined;
        const voice = {
          position: options.position,
          get cutAt() {
            return cutAt;
          },
          get stopped() {
            return cutAt !== undefined || context.currentTime >= end;
          },
          stop: () => void (cutAt ??= context.currentTime),
        } as unknown as GraphVoice & { cutAt?: number };
        played.push({ id, at: context.currentTime, options, voice });
        return voice;
      },
    },
    () => context.currentTime * 1000,
  );
  /** One picture; with `still` the simulation waits for a film. */
  const frame = (still = false): void => {
    if (still) world.still++;
    else world.tick++;
    context.currentTime += 1 / 60;
    vi.advanceTimersByTime(1000 / 60);
  };
  return { world, context, played, voices, frame };
}

test('only the listed recordings are in the game: every one belongs to a line the level says, and a line without one stays text', () => {
  let lines = 0;
  for (const audio of levelAudios()) {
    for (const id of Object.keys(audio.lineVoices ?? {})) expect(audio.lines, id).toHaveProperty([id.replace(/\.reyes$/, '')]);
    for (const id of Object.keys(audio.lines ?? {})) {
      lines++;
      expect(!!audioCues[lineVoiceCue(id)], id).toBe(id in audio.lineVoices!);
    }
  }
  expect(lines).toBeGreaterThan(150);
  const { voices, played, frame } = studio();
  for (const id of ['L10.courier-carried', 'L1.pickup.nobody', '']) {
    voices.speak({ id, text: 'x', at: 0, until: 60, speaker: 7 });
    frame();
    expect(voices.mouth).toBeUndefined();
  }
  expect(played).toEqual([]);
});

test('a bubble finds its line by its words, and only the one whose voice was recorded speaks it', () => {
  expect(lineOf('L1', 'Morning! Cold-chain, handle with care.')).toBe('L1.pickup.clerk');
  expect(lineOf('L2', 'Stand back from the glass!')).toBe('L2.shout.2');
  expect(lineOf('L10', levelTenDialogue['L10.sam-delivery.reyes'])).toBe('L10.sam-delivery.reyes');
  expect(lineOf('L1', 'never said')).toBeUndefined();
  const shelter = { systems: { missions: { state: { l6: { survivors: [{ id: 5, key: 'rosa' }, { id: 6, key: 'dale' }] } } } } } as never,
    says = levelAudio('L6')!.recording!;
  expect(says('L6.injury.treatment', shelter, 5)).toBe('L6.injury.treatment');
  expect(says('L6.injury.treatment', shelter, 6)).toBeUndefined();
  const cab = (key: string) =>
    ({ systems: { missions: { controller: { id: 'L9', level: { driving: { state: { samId: 9 } } } } } }, entities: new Map([[9, { civilian: { survivor: { key } } }]]) }) as never;
  const drives = levelAudio('L9')!.recording!;
  expect(drives('L9.okafor', cab('sam'))).toBe('L9.okafor');
  expect(drives('L9.briefing', cab('sam'))).toBe('L9.briefing');
  expect(drives('L9.briefing', cab('reyes'))).toBe('L9.briefing.reyes');
  expect(drives('L9.briefing', cab('dale'))).toBeUndefined();
  // No conversation half spoken, half silent.
  expect(drives('L9.bus.dale', cab('reyes'))).toBe('L9.bus.dale');
  if (!('L9.bus.warning' in levelAudio('L9')!.lineVoices!)) expect(drives('L9.bus.dale', cab('sam'))).toBeUndefined();
});

test('he is heard from his side but never too far off to be understood, and his mouth follows the recording', () => {
  const near = speakerPlace({ x: 0, z: 0 }, { x: 2, y: 0.7, z: 0 }),
    far = speakerPlace({ x: 10, z: 0 }, { x: 10, y: 0.7, z: 40 });
  expect(near).toMatchObject({ x: 2, z: 0 });
  expect(far.x).toBe(10);
  expect(far.z).toBeCloseTo(5);
  const { voices, played, frame, context } = studio(),
    say = { id: 'L10.voss-cure', text: 'x', at: 0, until: 300, speaker: 7 };
  for (let i = 0; i < 120; i++) {
    voices.speak(say);
    expect(voices.mouth?.speaker).toBe(7);
    expect(voices.mouth!.open).toBe(context.currentTime < audioCues['voice.L10.voss-cure'].duration - 0.02 ? 0.5 : voices.mouth!.open);
    frame();
  }
  expect(voices.mouth!.open, 'shut while his text stays').toBe(0);
  expect(played[0].options.position).toEqual({ x: 3, y: 1, z: 0 });
  // A second of sound, half a second of nothing.
  const curve = loudnessCurve(Float32Array.from({ length: 1500 }, (_, i) => (i < 1000 ? Math.sin(i) : 0)), 1000, 0, 1.5);
  expect(curve[10]).toBeGreaterThan(0.85);
  expect(curve[curve.length - 2]).toBe(0);
  const face = { lids: 1, blink: 0, gazeX: 0, open: 0, worry: 0, guarded: false, knit: 0, lift: 0, corner: 0 } as never;
  expect(unpackFace(packFace(face, 1, true, 1)).open).toBeGreaterThan(unpackFace(packFace(face, 1, true, 0.2)).open);
});

test('the same words are not heard over and over, but again after a retry', () => {
  const { voices, played, frame } = studio(),
    call = () => {
      for (let i = 0; i < 240; i++) {
        voices.speak({ id: 'L10.voss-cure', text: 'x', at: Math.floor(i / 120) + played.length * 100, until: 1e6 });
        frame();
      }
      voices.speak(undefined);
    };
  call();
  call();
  expect(played).toHaveLength(1);
  voices.forget();
  call();
  expect(played).toHaveLength(2);
});

test('the mouth of a film figure gets the voice on its way to the figure, with the rest of what it does', () => {
  const words = new Words(),
    numbers = new Float64Array(2 * size),
    body = { id: 7, transform: { x: 1, y: 0.7, z: 2, yaw: 0 }, health: { current: 100, max: 100 } } as never,
    rest = { does: 'talk', turn: 3, said: 1.5, pace: 1, voice: 0.6, nature: { courage: 0.1, temper: 0.2, company: 0.3, wits: 0.4, expression: 0.5 } } as const;
  expect(write(body, numbers, size, words, { ...peace(), fear: 0.3 }, undefined, rest)).toBe(2 * size);
  expect(restOf(numbers, size)).toMatchObject(rest);
  expect(moodOf(numbers, size)).toMatchObject({ fear: 0.3 });
  write(body, numbers, size, words, undefined, undefined, { ...rest, voice: undefined });
  expect(restOf(numbers, size)!.voice).toBeUndefined();
});

test('a skipped scene, a press that cuts the line and a retry end the voice at once, and it does not begin again', () => {
  const say = { id: 'L10.voss-sample', text: 'x', at: 0, until: 900 };
  let cut = false;
  const pressed = studio({ cut: () => cut });
  for (let i = 0; i < 300; i++, pressed.frame()) {
    cut = i >= 60;
    pressed.voices.speak({ ...say, at: i < 120 ? 0 : 120 });
  }
  expect(pressed.played).toHaveLength(1);
  expect(pressed.played[0].voice.cutAt).toBeCloseTo(1, 1);
  const s = studio(),
    { film, show } = screen(s),
    text = levelTenDialogue['L10.voss-sample'];
  for (let i = 0; i < 300; i++, s.frame()) {
    if (i < 60) film.say({ text, at: s.world.tick, until: s.world.tick + 1 }, s.world.tick);
    if (i === 60) film.skip();
    if (i < 200) expect(show().said?.text, 'the words may still be read').toBe(text);
  }
  expect(s.played).toHaveLength(1);
  expect(s.played[0].voice.cutAt).toBeCloseTo(1, 1);
  // A bubble of the lost attempt may still be up after the retry.
  const lost = studio({ lineOf: () => 'L10.voss-sample' }),
    bubble = { id: 7, text: 'x', at: 0, until: 900 };
  for (let i = 0; i < 120; i++, lost.frame()) {
    if (i === 60) lost.voices.retried();
    lost.voices.bubble({ hold: () => {} } as never, bubble, true, false);
  }
  expect(lost.played).toHaveLength(1);
  lost.voices.bubble({ hold: () => {} } as never, { ...bubble, at: lost.world.tick }, true, false);
  expect(lost.played).toHaveLength(2);
});

test('two story lines are never heard at once: the second begins when the first is over', () => {
  let other = true;
  const { voices, played, frame } = studio({ free: () => !other });
  for (let i = 0; i < 200; i++, frame()) {
    other = i < 150;
    voices.speak({ id: 'L10.voss-cure', text: 'x', at: 0, until: 900 });
  }
  expect(played.map(p => Math.round(p.at * 60))).toEqual([150]);
});

/** What the mission's screen does with a film, the captions and the voice. */
function screen(s: ReturnType<typeof studio>) {
  const state: { subtitle: { id: string; text: string; until: number } | null } = { subtitle: null },
    world = {
      entities: new Map(),
      systems: { missions: { state } },
      get tick() {
        return s.world.tick;
      },
    };
  const ui = Object.assign(Object.create(MissionUI.prototype) as object, {
    world,
    lineVoice: () => s.voices,
    captions: new StoryCaptions(() => s.voices),
    captionSeen: { id: '', until: -1, at: 0 },
    speakers: new Map(),
  }) as unknown as { lines(film: FilmLine, subtitle: typeof state.subtitle, playing: boolean): { said?: { text: string }; line?: { text: string } } };
  const film = new FilmLine();
  return { state, film, show: () => ui.lines(film, state.subtitle, true) };
}

test('the film in the hangar speaks: each recording once, whole and with its text; nothing is repeated after it', () => {
  const s = studio(),
    { state, film, show } = screen(s),
    texts: string[] = [];
  let at = 0;
  const say = (id: string, ticks: number, filmed: boolean): void => {
    state.subtitle = { id, text: levelTenDialogue[id], until: at + ticks };
    for (at += ticks; s.world.tick < at; s.frame()) {
      if (filmed) film.say({ text: state.subtitle.text, at: s.world.tick, until: s.world.tick + 1 }, s.world.tick);
      const { said, line } = show(),
        text = said?.text ?? line?.text;
      if (text && texts.at(-1) !== text) texts.push(text);
      const speaking = s.played.at(-1);
      if (speaking && !speaking.voice.stopped) expect(text).toBe(levelTenDialogue[speaking.id.slice(6)]);
    }
  };
  for (const [id, ticks] of cureHangarConversation) say(id, ticks, true);
  state.subtitle = null;
  for (let i = 0; i < 900; i++, s.frame()) {
    const { said, line } = show();
    if (said ?? line) expect((said ?? line)!.text).toBe(texts.at(-1));
  }
  expect(texts).toEqual(cureHangarConversation.map(([id]) => levelTenDialogue[id]));
  // She stays text, and Voss' instruction too until its shorter wording is recorded.
  const unspoken = ['L10.courier-carried', 'L10.voss-delivery'];
  expect(s.played.map(p => p.id)).toEqual(cureHangarConversation.filter(([id]) => !unspoken.includes(id)).map(([id]) => `voice.${id}`));
  for (const p of s.played) {
    expect(p.voice.cutAt).toBeUndefined();
    expect(p.options.position, 'close by in a film').toBeUndefined();
  }
});

test('a line of the hangar lasts as long as its recording', () => {
  for (const [id, ticks] of cureHangarConversation.slice(0, -1)) {
    const seconds = levelAudio('L10')!.lineVoices![id];
    if (seconds) expect(ticks, id).toBeGreaterThanOrEqual(Math.ceil(seconds * 60) + 10);
  }
  expect(cureHangarConversation.reduce((sum, [, ticks]) => sum + ticks, 0), 'the talk is no longer than 45 s').toBeLessThanOrEqual(45 * 60);
});

test('a film that stops the game speaks to the end, and the mission does not say it once more', () => {
  const s = studio(),
    { state, film, show } = screen(s),
    text = levelTenDialogue['L10.voss-stay'];
  state.subtitle = { id: 'L10.voss-stay', text, until: s.world.tick + 180 };
  for (let i = 0; i < 300; i++) {
    film.say({ text, at: s.world.tick, until: s.world.tick + 1 }, s.world.tick);
    show();
    s.frame(true);
  }
  s.world.still = 0;
  film.clear();
  for (let i = 0; i < 300; i++) {
    if (state.subtitle && state.subtitle.until <= s.world.tick) state.subtitle = null;
    show();
    s.frame();
  }
  expect(s.played).toHaveLength(1);
  expect(s.played[0].voice.cutAt).toBeUndefined();
});

test('a film that ends before the voice hands the line over to the mission', () => {
  const s = studio(),
    { state, film, show } = screen(s),
    text = levelTenDialogue['L10.voss-stay'];
  state.subtitle = { id: 'L10.voss-stay', text, until: 400 };
  for (let i = 0; i < 260; i++, s.frame()) {
    if (i < 60) film.say({ text, at: s.world.tick, until: s.world.tick + 1 }, s.world.tick);
    if (i === 60) film.clear();
    show();
  }
  expect(s.played).toHaveLength(1);
  expect(s.played[0].voice.cutAt).toBeUndefined();
});

test('in a film a line waits until the one before it has been heard', () => {
  const film = new FilmLine();
  film.say({ text: 'long', at: 0, until: 1 }, 0);
  film.hold(600);
  film.say({ text: 'next', at: 120, until: 121 }, 120);
  expect(film.at(599)).toBe('long');
  expect(film.at(600)).toBe('next');
  expect(film.at(600 + 149)).toBe('next');
  expect(film.at(600 + 150)).toBeUndefined();
});

test('no conversation is half spoken: with a line of it missing, the whole scene is text', () => {
  // Who says what in one breath. A later moment of the same person is another scene.
  const scenes = [
    ['L2.shout.0', 'L2.shout.1', 'L2.shout.2', 'L2.shout.3', 'L2.shout.4', 'L2.doors'],
    ['L2.checkpoint', 'L2.keepBack', 'L2.runKid'],
    ['L4.alarm', 'L4.gun', 'L4.alpha-west', 'L4.siren-armed', 'L4.squad', 'L4.key', 'L4.fallback'],
    ['L6.injury.treatment', 'L6.injury.patient'],
    ['L8.infection-setup', 'L8.infection-feed-store'],
    ['L8.hale-breach', 'L8.nadia-gate-breach', 'L8.hale-enclosures', 'L8.soldier-enclosures'],
    ['L9.mega-what', 'L9.mega-drive', 'L9.mega-drive.reyes'],
    ['L9.okafor', 'L9.sam-stays', 'L9.sam-stays.reyes'],
    ['L10.sam-coming.reyes', 'L10.sam-delivery.reyes'],
    ['L10.finale-4', 'L10.finale-5'],
    ['L10.sinkhole-warning', 'L10.finale-7'],
    ['L10.twist-bravo', 'L10.twist-ruiz', 'L10.twist-sam', 'L10.twist-sam.reyes', 'L10.twist-voss'],
  ];
  for (const ids of scenes) {
    const level = levelAudio(ids[0].split('.')[0])!;
    expect(new Set(ids.map(id => id in level.lineVoices!)).size, ids.join(', ')).toBe(1);
  }
  const hangar = (sam: boolean) => levelAudio('L10')!.recording!('L10.voss-stay', { systems: { missions: { state: { states: { 'sam-alive': sam } } } } } as never);
  expect(hangar(true)).toBe('L10.voss-stay');
  expect(hangar(false)).toBe('L10.sam-coming.reyes' in levelAudio('L10')!.lineVoices! ? 'L10.voss-stay' : undefined);
});
