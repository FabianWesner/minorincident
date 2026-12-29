import { expect, test } from 'vitest';
import type { SurvivorState } from '../../../src/data/survivor';
import { CourierFace, expression } from '../../../src/render/characters/courierFace';

function pose(animation: SurvivorState['animation'], weapon?: string) {
  return { animation, diedAt: null, attack: weapon && { actionId: 'weapon.' + weapon, endsAt: 20 } } as SurvivorState;
}

test.each([
  ['handgun', 'squint'],
  ['shotgun', 'brace'],
  ['army-mg', 'brace'],
  ['rocket-launcher', 'wince'],
  ['fire-axe', 'effort'],
])('active %s takes priority over aim and relief', (weapon, state) => {
  expect(expression(pose('idle', weapon), 10, 1, false, true, false, false, true)).toBe(state);
});

test('death overrides every cue and closes the eyes even on the first frozen frame', () => {
  const face = new CourierFace();
  face.sample(5, 'relief', 0, 0);
  expect(face.lips.value.z).toBeGreaterThan(0);
  for (const p of [pose('die'), { ...pose('shoot', 'handgun'), diedAt: 10 }]) {
    const state = expression(p, 10, 1, true, true, true, true, true);
    expect(state).toBe('dead');
    face.sample(5, state, 0, 0);
    expect(face.lips.value.z).toBeLessThan(0);
    expect(face.eyes.value.x).toBe(0);
    expect(face.eyes.value.y).toBe(0);
  }
});

test('gaze leads the expression blend and pauses hold both', () => {
  const face = new CourierFace();
  face.sample(1, 'steady', 0, 0);
  face.sample(1.05, 'brace', 1, 0);
  const lid = face.eyes.value.x;
  const gaze = face.gaze.value.x;
  expect(gaze).toBeGreaterThan(5);
  face.sample(1.05, 'relief', -1, 0);
  expect(face.gaze.value.x).toBe(gaze);
  expect(face.eyes.value.x).toBe(lid);
  face.sample(1.25, 'brace', -1, 0);
  expect(face.eyes.value.x).toBeLessThan(lid);
  expect(face.gaze.value.x).toBeLessThan(0);
});

test('hurt and knockdown mask positive reactions only for their active interval', () => {
  const injured = pose('hurt');
  expect(expression(injured, 12, 0.2, false, false, false, false, true)).toBe('hurt');
  const fallen = { ...pose('idle'), knockdown: { started: 2, until: 24 } };
  expect(expression(fallen, 23, 0.2, false, false, false, false, true)).toBe('down');
  expect(expression(fallen, 24, 0.2, false, false, false, false, true)).toBe('strained');
  expect(expression(fallen, 24, 1, false, false, false, false, true)).toBe('relief');
});

test('blinking leaves the speech channel active', () => {
  const face = new CourierFace();
  const state = expression(pose('idle'), 1, 1, false, false, false, true, false);
  expect(state).toBe('talk');
  face.sample(1, state, 0, 0, 1);
  expect(face.gaze.value.z).toBe(0);
  face.sample(1.2, state, 0, 0, 0);
  expect(face.gaze.value.z).toBe(1);
  expect(face.gaze.value.w).toBe(1);
});
