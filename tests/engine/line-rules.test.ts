/** Radio and story lines: what has been overtaken is dropped, what is urgent goes first, and every line shown can be read. */
import { describe, expect, it } from 'vitest';
import '../../src/levels/install';
import { ReadableLines, type LineRule } from '../../src/ui/readableLines';
import { FilmLine } from '../../src/render/filmLine';
import { presentationOf } from '../../src/presentation/levelPresentation';
import { levelPackage } from '../../src/sim/level/levelRegistry';
import { lineRules as L2 } from '../../src/levels/L2/lineRules';
import { lineRules as L3 } from '../../src/levels/L3/lineRules';
import { lineRules as L4 } from '../../src/levels/L4/lineRules';
import { lineRules as L6 } from '../../src/levels/L6/lineRules';
import { gateLines } from '../../src/levels/L6/dialogue';
import { lineRules as L7 } from '../../src/levels/L7/lineRules';
import { lineRules as L8 } from '../../src/levels/L8/lineRules';
import { lineRules as L10 } from '../../src/levels/L10/lineRules';
import { readingTicks } from '../../src/sim/missions/kit/speechBubble';

const long = 'A very long line about how the city was before all this began, which nobody has to hear while something bites them.';
type Said = [at: number, id: string, text: string];
/** Which line stands from which tick on. */
function shown(said: Said[], rules: (now: () => number) => Record<string, LineRule>, to = 1800, hold?: (id: string, tick: number) => number) {
  let tick = 0;
  const table = rules(() => tick),
    lines = new ReadableLines<string>(undefined, undefined, id => table[id]),
    out: [number, string][] = [];
  for (; tick < to; tick++) {
    const last = said.filter(([at]) => at <= tick).at(-1),
      say = last && tick < last[0] + 300 ? { id: last[1], text: last[2], at: last[0], until: last[0] + 300 } : undefined,
      line = lines.update(tick, say);
    if (line && hold) lines.hold(hold(line.id, tick));
    const id = line?.id ?? '';
    if (id !== (out.at(-1)?.[1] ?? '')) out.push([tick, id]);
  }
  return out.filter(([, id]) => id);
}

describe('lines of a level', () => {
  it('an urgent line does not wait for a long one, which comes back for the rest', () => {
    const seen = shown([[0, 'story', long], [30, 'contact', 'Contact!']], () => ({ contact: { urgent: true } }));
    expect(seen.map(([, id]) => id)).toEqual(['story', 'contact', 'story']);
    expect(seen[1][0]).toBe(readingTicks(''));
  });
  it('a line that is no longer true makes room, and is not said again', () => {
    const seen = shown([[0, 'welcome', long], [200, 'alarm', 'Contact!']], now => ({ alarm: { urgent: true }, welcome: { holds: () => now() < 200 } }));
    expect(seen).toEqual([[0, 'welcome'], [200, 'alarm']]);
  });
  it('a line that waited too long, or was overtaken while it waited, is dropped', () => {
    const seen = shown([[0, 'story', long], [30, 'late', 'Now!'], [60, 'false', 'Take a gun.'], [90, 'fine', 'Go on.']], now => ({
      late: { waits: 120 },
      false: { holds: () => now() < 100 },
    }));
    expect(seen.map(([, id]) => id)).toEqual(['story', 'fine']);
  });
  it('a dropped line stays away though the game still names it', () => {
    expect(shown([[0, 'story', long], [30, 'late', 'Now!']], () => ({ late: { waits: 60 } })).map(([, id]) => id)).toEqual(['story']);
  });
  it('only an urgent line breaks off a voice', () => {
    const speaks = (id: string) => (id === 'spoken' ? 700 : 0),
      rules = (urgent: boolean) => (now: () => number) => ({ spoken: { holds: () => now() < 200 }, next: { urgent } });
    const said: Said[] = [[0, 'spoken', 'Somebody says this at length.'], [250, 'next', 'Go!']];
    expect(shown(said, rules(false), 1800, speaks)[1][0]).toBeGreaterThanOrEqual(700);
    expect(shown(said, rules(true), 1800, speaks)[1][0]).toBe(250);
  });
  it('a film does not keep its line up when it is over and the line no longer true', () => {
    const film = new FilmLine();
    film.say({ lineId: 'welcome', text: long, at: 0, until: 300 }, 0);
    expect(film.shown(100, () => true)?.text).toBe(long);
    film.hold(200);
    expect(film.shown(150, () => false)?.text, 'not in the middle of a word').toBe(long);
    expect(film.shown(200, () => false)).toBeUndefined();
  });
  it('every declared line exists', () => {
    for (const [id, rules] of Object.entries({ L2, L3, L4, L6, L7, L8, L10 })) {
      const level = levelPackage(id as 'L2' | 'L3' | 'L4' | 'L6' | 'L7' | 'L8' | 'L10')!,
        lines = { ...level.dialogue, ...(id === 'L6' ? gateLines : undefined) };
      for (const line of Object.keys(rules)) {
        expect(lines, `${id} ${line}`).toHaveProperty([line]);
        expect(presentationOf({ level }).story!.line!(null as never, line), line).toBe(rules[line]);
      }
    }
  });
});
