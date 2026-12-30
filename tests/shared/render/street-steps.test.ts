import { expect, test } from 'vitest';
import { PerspectiveCamera } from 'three/webgpu';
import { Steps } from '../../../tools/filmmotion/crowd/street/steps';
import type { Figure } from '../../../tools/filmmotion/core/figure';

/** Two feet that take turns: each stands for `stand` of a cycle; `climb` metres up per step. */
function walker(cycle: number, stand: number, speed: number, run = 0, climb = 0) {
  const foot = () => ({ swing: false, y: 0, u: 0 });
  const f = { mode: 'up', actor: { name: '' }, intent: { hurtL: 0, hurtR: 0 }, gait: { feet: [foot(), foot()], moving: true, speed, run, cycle, support: 0 } };
  const steps = new Steps();
  let phase = 0.3, tick = 0, level = 0;
  const lands: number[] = [];
  const out: { up: number; side: number; roll: number }[] = [];
  const camera = new PerspectiveCamera();
  return {
    f, out, lands, steps,
    go(n: number, moving = true) {
      f.gait.moving = moving;
      f.gait.speed = moving ? speed : 0;
      for (let k = 0; k < n; k++) {
        tick++;
        if (moving) phase += 1 / 60 / cycle;
        f.gait.feet.forEach((x, i) => {
          const p = (phase + i * 0.5) % 1, swing = moving && p > stand;
          if (x.swing && !swing) {
            level += climb;
            x.y = level;
            lands.push(out.length);
          }
          x.swing = swing;
        });
        steps.step(f as unknown as Figure, tick);
        camera.position.set(0, 1.33, 0);
        camera.rotation.set(0, 0, 0);
        camera.updateMatrixWorld();
        steps.move(camera, tick + 1, 1);
        out.push({ up: camera.position.y - 1.33, side: camera.position.x, roll: camera.rotation.z });
      }
    },
  };
}
const range = (a: number[]) => Math.max(...a) - Math.min(...a);

test('walking, the lens is lowest just after a foot lands and highest over the leg that stands', () => {
  const w = walker(1, 0.62, 1.7);
  w.go(360);
  const up = w.out.map(o => o.up).slice(120);
  expect(range(up)).toBeGreaterThan(0.02);
  expect(range(up)).toBeLessThan(0.032);
  for (const at of w.lands.filter(n => n > 130 && n < 320)) {
    const step = w.out.slice(at, at + 30).map(o => o.up);
    expect(step.indexOf(Math.min(...step))).toBeLessThan(9);
    expect(step.indexOf(Math.max(...step))).toBeGreaterThan(11);
  }
  // Once to each side in two steps, under one degree.
  const side = w.out.map(o => o.side).slice(120);
  expect(range(side)).toBeGreaterThan(0.012);
  expect(Math.max(...w.out.map(o => Math.abs(o.roll)))).toBeLessThan(Math.PI / 180);
});

test('running is stronger and stopping settles without a jerk', () => {
  const w = walker(0.62, 0.36, 4.4, 1);
  w.go(300);
  const up = w.out.map(o => o.up).slice(100);
  expect(range(up)).toBeGreaterThan(0.036);
  expect(range(up)).toBeLessThan(0.055);
  w.go(60, false);
  expect(Math.abs(w.out.at(-1)!.up)).toBeLessThan(1e-3);
  for (let i = 1; i < w.out.length; i++) expect(Math.abs(w.out[i].up - w.out[i - 1].up)).toBeLessThan(0.012);
});

test('a hold on a gun leaves a third, and no share nothing', () => {
  const free = walker(1, 0.62, 1.7), aims = walker(1, 0.62, 1.7);
  aims.f.actor.name = 'aim';
  free.go(300);
  aims.go(300);
  expect(range(aims.out.map(o => o.up).slice(120)) / range(free.out.map(o => o.up).slice(120))).toBeCloseTo(0.33, 1);
  const camera = new PerspectiveCamera();
  free.steps.move(camera, 301, 0);
  expect(camera.position.toArray()).toEqual([0, 0, 0]);
});

test('pictures with no tick, one or two are as even as the time between them', () => {
  // The lens is set before the figure of the same picture is solved.
  const even = lens([1, 1, 1, 1]), jumpy = lens([2, 0, 1, 1]);
  expect(jumpy).toBeLessThan(even * 1.1);
});
function lens(ticks: number[]) {
  const w = walker(1, 0.62, 1.7), camera = new PerspectiveCamera(), ups: number[] = [];
  let solved = 0, tick = 0;
  for (let i = 0; i < 300; i++) {
    tick += ticks[i % 4];
    camera.position.set(0, 0, 0);
    camera.rotation.set(0, 0, 0);
    camera.updateMatrixWorld();
    // Time runs on by one tick a picture.
    w.steps.move(camera, i + 1, 1);
    ups.push(camera.position.y);
    if (tick > solved) w.go(tick - solved);
    solved = tick;
  }
  return Math.max(...ups.slice(1).map((u, i) => Math.abs(u - ups[i])));
}
