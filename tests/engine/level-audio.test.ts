import { expect, test, vi } from 'vitest';
import '../../src/levels/audio';
import { audioCategories, audioCues, eventCues } from '../../src/data/audioCues';
import { AudioEventMapper, type AudioEventHost } from '../../src/audio/AudioEventMapper';
import { levelConfig } from '../../src/presentation/levelPresentation';
import { levelPackage } from '../../src/sim/missions/levelRegistry';
import { levelMusic, stemBank, storyBeat } from '../../src/audio/levelAudio';
import { MusicDirector } from '../../src/audio/MusicDirector';
import type { MissionState } from '../../src/sim/missions/types';
import type { GameEvent } from '../../src/sim/world/types';

test('level packages register their own banks, event cues and reactions (src/levels/LN/views/audio.ts)', () => {
  expect(audioCategories).toContain('l1arc');
  expect(audioCategories).toContain('music-L10-fx');
  expect(audioCues['l1.blast'].category).toBe('l1arc');
  expect(eventCues['l2.alarm']).toBe('l1.bell');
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
});

test('each level package owns its score: recordings, story beats and gates (LevelMusic)', () => {
  // Every level streams its own calm and tension recordings; only L1 and L10 name a combat recording.
  for (let n = 1; n <= 10; n++) expect(levelMusic(`L${n}`)?.streams.calm).toBe(`calm-L${n}`);
  expect(levelMusic('L1')?.streams.combat).toBe('combat');
  expect(levelMusic('L2')?.streams.combat).toBeUndefined();
  expect(levelMusic('L10')?.finaleStreams?.combat).toBe('tension-L7');
  expect(levelMusic('L5')?.ready).toBeTypeOf('function');
  expect(typeof levelMusic('L10')?.tideLayer).toBe('function');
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

test('level packages own their layered stems and tempo (LevelMusic.stems)', () => {
  expect(stemBank('L3')).toBe('music-L3');
  expect(stemBank('L7'), 'L7 plays only its streamed score').toBeNull();
  expect(audioCues['music.L3.base'].category).toBe('music-L3');
  expect(audioCues['music.L4.peak'].duration).toBeCloseTo(10);
  expect(new MusicDirector('L4').bar).toBeCloseTo(2.5);
  expect(new MusicDirector('L9').bar, 'no stems: the default tempo').toBeCloseTo(2);
});
