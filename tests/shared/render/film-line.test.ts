import { expect, test } from 'vitest';
import { FilmLine } from '../../../src/render/filmLine';
import { readingTicks } from '../../../src/sim/missions/kit/speechBubble';

const text = '...The sample. They have been waiting for this.';

test('a line of the film stays until it is read, and no bubble repeats it', () => {
  const line = new FilmLine(),
    say = { text, at: 100, until: 400 };
  line.say(say, 100);
  expect(line.at(250)).toBe(text);
  expect(line.at(400)).toBeUndefined();
  // The bubble of the same line may outlast it; another line is free.
  expect(line.said(say)).toBe(true);
  expect(line.said({ text: 'Get in!' })).toBe(false);
});

test('skipping the film does not cut the line short', () => {
  const line = new FilmLine();
  line.say({ text, at: 100, until: 400 }, 100);
  line.say({ text, at: 100, until: 121 }, 120);
  expect(line.at(100 + readingTicks(text) - 1)).toBe(text);
  expect(line.at(100 + readingTicks(text))).toBeUndefined();
});

test('the first valid boarding call follows the last word of the retired arrival line', () => {
  const film = new FilmLine();
  film.say({ lineId: 'arrival', text: 'Keep moving.', at: 0, until: 200 }, 0);
  film.hold(250);
  film.say({ lineId: 'old', text: 'Approach.', at: 40, until: 280 }, 40);
  film.say({ lineId: 'board', text: 'Board the buses.', at: 80, until: 320 }, 80);
  const holds = (id: string) => id === 'board';
  expect(film.shown(249, holds)?.lineId).toBe('arrival');
  expect(film.shown(250, holds)?.lineId).toBe('board');
  expect(film.shown(251, holds)?.at).toBe(250);
});
