import { expect, test } from 'vitest';
import { coversFace, figureRects } from '../../src/ui/hud/panelRects';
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
