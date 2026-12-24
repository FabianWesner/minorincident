import { expect, test } from 'vitest';
import { PerspectiveCamera } from 'three';
import { FaceBudget, FaceTick } from '../../../src/render/characters/emotion/faceBudget';
import { Emotion, type EmotionCues } from '../../../src/render/characters/emotion/model';
import { closingFace, deadFace, packFace, unpackFace } from '../../../src/render/characters/emotion/faces';
import { restingCode } from '../../../src/render/characters/emotion/field';
import { InfectedMoods } from '../../../src/render/characters/emotion/infected';
import type { EntitySnapshot } from '../../../src/sim/world/types';

/** The game camera: 25° lens, polar 0.30π, azimuth 45°, radius 19 x zoom around (0, 0, 0). */
function gameCamera(zoom = 1) {
  const camera = new PerspectiveCamera(25, 16 / 9, 0.5, 400);
  const r = 19 * zoom,
    polar = 0.3 * Math.PI,
    az = Math.PI / 4;
  camera.position.set(r * Math.sin(polar) * Math.cos(az), r * Math.cos(polar), r * Math.sin(polar) * Math.sin(az));
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return camera;
}
/** Yaw (game convention, forward = (cos, 0, -sin)) that faces the camera from (x, z). */
function toward(camera: PerspectiveCamera, x: number, z: number) {
  return Math.atan2(-(camera.position.z - z), camera.position.x - x);
}

test('a face rests when off screen, turned away or too small, and animates when it faces the camera', () => {
  const camera = gameCamera(0.5);
  const budget = new FaceBudget();
  budget.begin(camera, 900);
  const yaw = toward(camera, 0, 0);
  expect(budget.admit(1, 0, 1.45, 0, yaw, false, true)).toBe(FaceTick.Update);
  // Back of the head.
  expect(budget.admit(2, 0, 1.45, 0, yaw + Math.PI)).toBe(FaceTick.Rest);
  // Profile still counts.
  expect(budget.facing(0, 1.45, 0, yaw + Math.PI / 2)).toBe(true);
  // Off screen.
  expect(budget.admit(3, -60, 1.45, 60, yaw)).toBe(FaceTick.Rest);
  expect(budget.pixels(-60, 1.45, 60)).toBe(0);
  // At zoom 0.5 a face at the focus is readable (> 7 px); far back it is not.
  expect(budget.pixels(0, 1.45, 0)).toBeGreaterThan(7);
  const far = new FaceBudget();
  far.begin(gameCamera(1.5), 900);
  expect(far.pixels(0, 1.45, 0)).toBeLessThan(budget.pixels(0, 1.45, 0) / 2);
});

test('small faces update every 2nd or 4th frame, staggered by id; large ones every frame', () => {
  const camera = gameCamera(0.5);
  const budget = new FaceBudget({ cap: 100, minPx: 1, fullPx: 1000 });
  const yaw = toward(camera, 0, 0);
  const updates = new Map<number, number>();
  for (let frame = 0; frame < 40; frame++) {
    budget.begin(camera, 900);
    for (let id = 10; id < 18; id++) if (budget.admit(id, 0, 1.45, 0, yaw) === FaceTick.Update) updates.set(id, (updates.get(id) ?? 0) + 1);
  }
  const px = budget.pixels(0, 1.45, 0);
  expect(px).toBeLessThan(500);
  // Below half of fullPx: every 4th frame, different phases.
  for (const n of updates.values()) expect(n).toBe(10);
  const big = new FaceBudget({ cap: 100, minPx: 1, fullPx: 2 });
  big.begin(camera, 900);
  expect(big.admit(5, 0, 1.45, 0, yaw)).toBe(FaceTick.Update);
});

test('the cap keeps the largest faces; speakers and the courier get priority', () => {
  const camera = gameCamera(0.5);
  const budget = new FaceBudget({ cap: 4, minPx: 1, fullPx: 1 });
  const place = (id: number) => ({ x: 1 - id * 0.18, z: 1 - id * 0.18 });
  let animated: number[] = [];
  for (let frame = 0; frame < 3; frame++) {
    budget.begin(camera, 900);
    animated = [];
    for (let id = 0; id < 10; id++) {
      const { x, z } = place(id);
      if (budget.admit(id, x, 1.45, z, toward(camera, x, z), id === 9, id === 8) === FaceTick.Update) animated.push(id);
    }
  }
  expect(animated).toContain(8);
  expect(animated).toContain(9);
  expect(animated.filter(id => id !== 8).length).toBeLessThanOrEqual(5);
  expect(animated).not.toContain(7);
  expect(budget.lastConsidered).toBe(10);
});

test('without a camera (tests, offline) every face updates', () => {
  const budget = new FaceBudget();
  budget.begin(undefined, 900);
  expect(budget.admit(1, 1e6, 0, 0, 0)).toBe(FaceTick.Update);
});

test('a resting face opens its eyes and closes its mouth, except the dead keep their eyes shut', () => {
  const blinking = 512 * (9 + 16 * (8 + 5) + 256 * 7 + 4096 * 5);
  expect(unpackFace(restingCode(blinking))).toEqual({ blink: 0, dart: 0, open: 0, brow: 5 });
  const dead = 512 * (15 + 16 * 8 + 256 * 2 + 4096 * 4);
  expect(unpackFace(restingCode(dead)).blink).toBe(15);
});

const calm = (time: number, extra: Partial<EmotionCues> = {}): EmotionCues => ({ time, health: 1, ...extra });
function blinkStats(id: number, cues: (t: number) => Partial<EmotionCues> = () => ({}), seconds = 120) {
  const e = new Emotion(id);
  const starts: number[] = [];
  const depths: number[] = [];
  let open = true,
    depth = 0;
  for (let tick = 0; tick < 60 * seconds; tick++) {
    const b = e.update(calm(tick / 60, cues(tick / 60))).blink;
    if (b > 0.05 && open) {
      starts.push(tick / 60);
      open = false;
      depth = 0;
    }
    if (!open) depth = Math.max(depth, b);
    if (b <= 0.05 && !open) {
      open = true;
      depths.push(depth);
    }
  }
  const gaps = starts.slice(1).map((t, i) => t - starts[i]);
  return { count: starts.length, gaps, depths };
}

test('blinks: 10-30 a minute, varied gaps, some doubles, some half blinks', () => {
  for (const id of [3, 17, 42]) {
    const { count, gaps, depths } = blinkStats(id);
    expect(count / 2).toBeGreaterThan(10);
    expect(count / 2).toBeLessThan(32);
    expect(Math.min(...gaps)).toBeGreaterThan(0.25);
    expect(gaps.filter(g => g < 0.6).length).toBeGreaterThan(0); // a double blink
    expect(depths.filter(d => d < 0.7).length).toBeGreaterThan(0); // a half blink
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const sd = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length);
    expect(sd / mean).toBeGreaterThan(0.3);
  }
});

test('fear and fatigue make blinks more frequent; a quick head turn carries a blink', () => {
  const calmRate = blinkStats(5).count;
  expect(blinkStats(5, () => ({ threat: 2, threats: 2 })).count).toBeGreaterThan(calmRate * 1.2);
  expect(blinkStats(5, () => ({ running: true }), 240).count / 2).toBeGreaterThan(calmRate);
  const e = new Emotion(8);
  for (let tick = 0; tick <= 60; tick++) e.update(calm(tick / 60, { yaw: 0 }));
  let blinked = 0;
  for (let tick = 61; tick < 75; tick++) blinked = Math.max(blinked, e.update(calm(tick / 60, { yaw: (tick - 60) * 0.12 })).blink);
  expect(blinked).toBeGreaterThan(0.8);
});

test('the jaw breathes on drawn mouths, never over the painted resting smile; speech pauses between words', () => {
  const e = new Emotion(12);
  const opens = new Set<number>();
  for (let tick = 0; tick < 240; tick++) {
    const face = e.update(calm(tick / 60, { threat: 20 }));
    opens.add(Math.round(face.open * 100));
    const code = unpackFace(packFace(face, tick / 60, false));
    if (code.brow === 0) expect(code.open).toBe(0);
  }
  expect(opens.size).toBeGreaterThan(3);
  const speaker = new Emotion(13);
  const shut: number[] = [];
  for (let tick = 0; tick < 600; tick++) {
    const t = tick / 60;
    shut.push(unpackFace(packFace(speaker.update(calm(t, { talking: true })), t, true)).open);
  }
  expect(shut.filter(o => o <= 4).length).toBeGreaterThan(30);
  expect(shut.filter(o => o >= 8).length).toBeGreaterThan(60);
});

test('infected lids twitch at uneven intervals, more often in rage', () => {
  const twitches = (state: string) => {
    const moods = new InfectedMoods();
    const body = {
      id: 77,
      faction: 'infected',
      transform: { x: 0, y: 0, z: 0, yaw: 0 },
      health: { current: 10, max: 10 },
      infected: { state },
    } as unknown as EntitySnapshot;
    let n = 0,
      was = false;
    for (let tick = 0; tick < 3600; tick++) {
      const now = Math.floor(moods.code(body, tick) / 512 / 16) % 8 === 0;
      if (now && !was) n++;
      was = now;
    }
    return n;
  };
  expect(twitches('wander')).toBeGreaterThan(10);
  expect(twitches('chase')).toBeGreaterThan(twitches('wander'));
});

test('the eyes of a dead resident fall shut within a quarter of a second and stay shut', () => {
  expect([0, 7, 15, 9000].map(ticks => unpackFace(closingFace(ticks)).blink)).toEqual([0, 7, 15, 15]);
  expect(closingFace(15)).toBe(deadFace);
});
