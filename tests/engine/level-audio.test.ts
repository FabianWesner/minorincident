import { expect, test, vi } from 'vitest';
import '../../src/levels/audio';
import { audioCategories, audioCues, eventCues } from '../../src/data/audioCues';
import { AudioEventMapper, type AudioEventHost } from '../../src/audio/AudioEventMapper';
import { levelConfig } from '../../src/presentation/levelPresentation';
import { levelPackage } from '../../src/sim/missions/levelRegistry';
import type { GameEvent } from '../../src/sim/world/types';

test('level packages register their own banks, event cues and reactions (src/levels/LN/views/audio.ts)', () => {
  expect(audioCategories).toContain('l1arc');
  expect(audioCategories).toContain('music-L10-fx');
  expect(audioCues['l1.blast'].category).toBe('l1arc');
  expect(eventCues['l2.alarm']).toBe('l1.bell');
  expect(eventCues['l6.bang']).toBe('door.wood');
  expect(levelConfig(levelPackage('L10')).audio.pursuitHeartbeat).toBe('l10.heartbeat');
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
