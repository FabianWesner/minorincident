import { describe, expect, it } from 'vitest';
import { ReadableLines, lineFadeOutTicks } from '../../src/ui/readableLines';
import { readingTicks } from '../../src/sim/missions/kit/speechBubble';
import { TICKS_PER_SECOND as TICKS } from '../../src/core/maths';
import { storyBeat } from '../../src/sim/missions/story';
import { storyBubbleOverShot } from '../../src/presentation/objectiveView';
import type { SimWorld } from '../../src/sim/root/SimWorld';

// PO 2026-12-16: "After I delivered the package, there was a speech bubble, but only visible for a fraction of a second."
const handover = '…The sample. They have been waiting for this. Thanks. Don’t hang around.';

/** Ticks the line is drawn with full or fading opacity (the HUD formula). */
function visibleTicks(lines: ReadableLines, feed: (tick: number) => Parameters<ReadableLines['update']>[1], from: number, to: number) {
  const seen: Record<string, number> = {};
  for (let tick = from; tick < to; tick++) {
    const say = lines.update(tick, feed(tick));
    const opacity = say ? Math.min(1, (tick - say.at) / 10, 1 - (tick - say.until) / lineFadeOutTicks) : 0;
    if (say && opacity > 0) seen[say.text] = (seen[say.text] ?? 0) + 1;
  }
  return seen;
}

describe('story bubble reading time', () => {
  it('is at least 2.5 s and grows with the text', () => {
    expect(readingTicks('Hey!')).toBe(2.5 * TICKS);
    expect(readingTicks(handover)).toBeGreaterThan(5 * TICKS);
    expect(readingTicks(handover + handover)).toBeGreaterThan(readingTicks(handover));
  });

  it('keeps a line cut short by a skip press on screen for its reading time', () => {
    const lines = new ReadableLines();
    // The sim record as the skip press left it: said at 100, ended one tick later.
    const say = { id: 75, text: handover, at: 100, until: 101 };
    const seen = visibleTicks(lines, () => say, 100, 100 + 20 * TICKS);
    expect(seen[handover]).toBeGreaterThanOrEqual(readingTicks(handover));
  });

  it('follows a sim hold that is longer than the reading time', () => {
    const lines = new ReadableLines();
    const say = { id: 75, text: 'Hey!', at: 0, until: 10 * TICKS };
    expect(lines.update(5, say)?.until).toBe(10 * TICKS);
  });

  it('queues a later line behind an unread one instead of replacing it', () => {
    const lines = new ReadableLines();
    const first = { id: 2, text: 'Stand back from the glass!', at: 0, until: 114 };
    const second = { id: 3, text: 'They’re inside! Hurry!', at: 30, until: 144 };
    const seen = visibleTicks(lines, tick => (tick < 30 ? first : second), 0, 20 * TICKS);
    expect(seen[first.text]).toBeGreaterThanOrEqual(readingTicks(first.text));
    expect(seen[second.text]).toBeGreaterThanOrEqual(readingTicks(second.text));
  });

  it('ignores a line that ended long before it was first seen, and resets when the clock runs back', () => {
    const lines = new ReadableLines();
    expect(lines.update(1000, { id: 1, text: 'Old line.', at: 0, until: 100 })).toBeUndefined();
    expect(lines.update(1001, { id: 1, text: 'New line.', at: 1001, until: 1002 })?.text).toBe('New line.');
    expect(lines.update(10, null)).toBeUndefined();
  });

  it('keeps a subtitle whose sim time is too short up for its reading time, and ends a long one cleared early after reading', () => {
    const bang = 'That bang came from the Annex, right after your delivery. …Hey, are you okay? Get off the street and grab anything you can!';
    const subtitles = new ReadableLines<string>();
    // L1 radio lines ran 240 ticks (4 s), far below this line's reading time.
    const seen = visibleTicks(subtitles as unknown as ReadableLines, tick => (tick < 240 ? ({ id: 'L1.bang', text: bang, at: 0, until: 240 } as never) : undefined), 0, 20 * TICKS);
    expect(seen[bang]).toBeGreaterThanOrEqual(readingTicks(bang));
    const long = new ReadableLines<string>();
    const research = { id: 'L10.research', text: 'Short line.', at: 0, until: 840 };
    long.update(0, research);
    expect(long.update(60, undefined)?.until).toBe(readingTicks(research.text));
  });

  it('gives a line first drawn late (HUD hidden by a story beat) its full reading time from when it shows', () => {
    const lines = new ReadableLines();
    const clerk = { id: 76, text: 'Morning! Cold-chain, handle with care.', at: 979, until: 1082 };
    const seen = visibleTicks(lines, () => clerk, 1143, 1143 + 20 * TICKS);
    expect(seen[clerk.text]).toBeGreaterThanOrEqual(readingTicks(clerk.text));
  });

  it('holds a line said while a story shot hides the HUD and shows it for its full reading time afterwards', () => {
    // batch239 QA: the technician's line was said at 2788..3151, inside the handover beat that hid the HUD until 3290.
    const lines = new ReadableLines();
    const technician = { id: 75, text: handover, at: 2788, until: 3151 };
    const hiddenUntil = 3290;
    let drawnTicks = 0;
    for (let tick = 2700; tick < 2700 + 30 * TICKS; tick++) {
      const drawn = tick < 2788 || tick >= hiddenUntil;
      const say = lines.update(tick, tick >= 2788 && tick < technician.until ? technician : undefined, drawn);
      const opacity = say ? Math.min(1, (tick - say.at) / 10, 1 - (tick - say.until) / lineFadeOutTicks) : 0;
      if (drawn && say?.text === handover && opacity > 0) drawnTicks++;
    }
    expect(drawnTicks).toBeGreaterThanOrEqual(readingTicks(handover));
  });

  it('keeps the story bubble on screen over a running beat, not over a sim-pausing cinematic or the ending', () => {
    const world = (story: unknown, cinematic: unknown = null, ending = false) =>
      ({
        level: { presentation: { story: { ending: () => (ending ? { phase: 'title' } : undefined) } } },
        systems: { missions: { state: { cinematic }, controller: { story: () => story }, def: { cinematics: { c: { position: [0, 9, 9], target: [0, 0, 0] } } } } },
        entities: { get: () => undefined },
      }) as unknown as SimWorld;
    expect(storyBubbleOverShot(world(storyBeat('l1-story')))).toBe(true);
    expect(storyBubbleOverShot(world(null))).toBe(false);
    expect(storyBubbleOverShot(world(null, { id: 'c' }))).toBe(false);
    expect(storyBubbleOverShot(world(storyBeat('l1-story'), null, true))).toBe(false);
  });
});
