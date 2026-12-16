import { describe, expect, it } from 'vitest';
import { ReadableLines, lineFadeOutTicks } from '../../src/ui/readableLines';
import { readingTicks } from '../../src/sim/missions/kit/speechBubble';
import { TICKS_PER_SECOND as TICKS } from '../../src/core/maths';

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
});
