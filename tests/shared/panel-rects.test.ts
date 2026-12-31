import { expect, test } from 'vitest';
import { CaptionHold, CaptionSide } from '../../src/ui/hud/CaptionPlace';
import { below, coversFace, figureRects } from '../../src/ui/hud/panelRects';
import { interactionPromptPosition } from '../../src/ui/promptPosition';

const width = 960,
  height = 540;
/** A flat picture: ten metres are the whole width, x to the right and y up. */
const project = (x: number, y: number) => [x / 5, y / 2.8, 0.5];
const someone = (x: number, over: object = {}) => ({ id: 2, civilian: {}, transform: { x, y: 0, z: 0 }, ...over });
const seen = (...all: object[]) => figureRects({ entities: { iterate: () => all as never } }, project, width, height);

test('a caption stands beside the people in the picture, not over them', () => {
  const people = seen(someone(-0.5), someone(0.4)),
    size = { width: 300, height: 90 },
    at = interactionPromptPosition({ x: (width - size.width) / 2, y: 200 }, size, { left: 0, top: 0, right: width, bottom: height }, people);
  expect(people).toHaveLength(2);
  for (const r of people)
    expect(at.x + size.width <= r.left || at.x >= r.right || at.y + size.height <= r.top || at.y >= r.bottom).toBe(true);
});

test('who is hidden, dead or outside the picture takes no place', () => {
  expect(seen(someone(0, { hidden: true }), someone(0, { corpse: {} }), someone(9), { id: 3, transform: { x: 0, y: 0, z: 0 } })).toEqual([]);
});

test('the caption moves on only when a face gets under it', () => {
  const [r] = seen(someone(0)),
    size = { width: 300, height: 90 };
  expect(coversFace({ x: r.left - 100, y: r.top - 80 }, size, [r])).toBe(true);
  expect(coversFace({ x: r.left - 100, y: r.top - 100 }, size, [r])).toBe(false);
  expect(coversFace({ x: r.left - 100, y: r.bottom - 5 }, size, [r])).toBe(false);
});

test('a line keeps its place until it has hidden her for more than a second, and then goes once', () => {
  const hold = new CaptionHold();
  hold.start();
  /** The ticks at which it moves while she is under it between `from` and `to`. */
  const moves = (from: number, to: number, end: number) => {
    const out: number[] = [];
    for (let tick = from; tick < end; tick++) if (hold.gives(tick, tick < to)) out.push(tick);
    return out;
  };
  // She passes under it, three times.
  expect(moves(0, 50, 100)).toEqual([]);
  expect(moves(100, 160, 200)).toEqual([]);
  expect(moves(200, 230, 240)).toEqual([]);
  expect(moves(240, 900, 900)).toEqual([301]);
  // Whatever happens afterwards, it stays; the next line begins anew.
  expect(moves(900, 1500, 1600)).toEqual([]);
  hold.start();
  expect(moves(1600, 1700, 1700)).toEqual([1661]);
});

test('beside her a line does not change sides with every turn of the view', () => {
  const side = new CaptionSide();
  const at = (tick: number, left: boolean, words = 'Get to the station.') => side.of(tick, words, left);
  expect(at(0, true)).toBe(true);
  for (let tick = 1; tick < 50; tick++) expect(at(tick, false)).toBe(true);
  expect(at(50, true)).toBe(true);
  // She stays under it: it goes over once.
  expect(at(51, false)).toBe(true);
  expect(at(112, false)).toBe(false);
  for (let tick = 113; tick < 400; tick++) expect(at(tick, true)).toBe(false);
  expect(at(400, true, 'The gate is shut.')).toBe(true);
});

test('once a line stands, only she can send it away', () => {
  const her = { id: 1, survivor: {}, transform: { x: 0, y: 0.7, z: 0 } },
    all = [her, someone(0.4)];
  expect(figureRects({ entities: { iterate: () => all as never } }, project, width, height, 1)).toHaveLength(1);
});

test('the arrow to the next aim stays under the hint on the camera, and is left alone beside it or without it', () => {
  const hint = { left: 290, right: 670, top: 14, bottom: 48 };
  expect(below(hint, 500, 38)).toBe(74);
  expect(below(hint, 200, 38)).toBe(38);
  expect(below(hint, 500, 300)).toBe(300);
  expect(below(undefined, 500, 38)).toBe(38);
  expect(below({ left: 0, right: 0, top: 0, bottom: 0 }, 10, 10)).toBe(10);
});
