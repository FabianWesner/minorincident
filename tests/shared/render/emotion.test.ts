import { expect, test } from 'vitest';
import { Emotion, type EmotionCues } from '../../../src/render/characters/emotion/model';
import { courierChannels, packFace, unpackFace } from '../../../src/render/characters/emotion/faces';
import { FaceTick } from '../../../src/render/characters/emotion/faceBudget';
import { EmotionField } from '../../../src/render/characters/emotion/field';
import { expression, InfectedMoods, slackFace } from '../../../src/render/characters/emotion/infected';
import type { EntitySnapshot } from '../../../src/sim/world/types';

const calm = (time: number, extra: Partial<EmotionCues> = {}): EmotionCues => ({ time, health: 1, ...extra });
function run(emotion: Emotion, from: number, to: number, cues: (t: number) => Partial<EmotionCues> = () => ({})) {
  let face = emotion.update(calm(from, cues(from)));
  for (let tick = Math.round(from * 60) + 1; tick <= Math.round(to * 60); tick++) face = emotion.update(calm(tick / 60, cues(tick / 60)));
  return face;
}

test('blinks follow a personal, repeatable clock with natural gaps', () => {
  const blinks = (id: number) => {
    const e = new Emotion(id),
      times: number[] = [];
    let closed = false;
    for (let tick = 0; tick < 60 * 30; tick++) {
      const now = e.update(calm(tick / 60)).blink > 0.6;
      if (now && !closed) times.push(tick);
      closed = now;
    }
    return times;
  };
  const a = blinks(12);
  expect(a).toEqual(blinks(12));
  expect(a).not.toEqual(blinks(13));
  expect(a.length).toBeGreaterThan(5);
  expect(a.length).toBeLessThan(20);
  const gaps = a.slice(1).map((t, i) => t - a[i]);
  expect(Math.min(...gaps)).toBeGreaterThanOrEqual(15);
  // Not metronomic: the gaps vary.
  expect(new Set(gaps).size).toBeGreaterThan(3);
});

test('two figures in the same moment carry different emotions', () => {
  const cues = (t: number) => ({ threat: t < 2 ? 12 - t * 4 : 4, threats: 1 });
  const faces = [3, 4, 5, 6].map(id => {
    const e = new Emotion(id);
    const face = { ...run(e, 0, 3, cues) };
    return { fear: e.state.fear, lids: face.lids, lift: face.lift };
  });
  expect(new Set(faces.map(f => f.fear.toFixed(3))).size).toBe(4);
  expect(new Set(faces.map(f => f.lids.toFixed(3))).size).toBe(4);
});

test('a threat closing in raises fear smoothly, and fear lingers after it is gone', () => {
  const e = new Emotion(7);
  run(e, 0, 2);
  expect(e.dominant()).toBe('calm');
  e.update(calm(2.02, { threat: 1.5, threats: 2 }));
  const first = e.state.fear;
  expect(first).toBeGreaterThan(0);
  expect(first).toBeLessThan(0.5);
  run(e, 2.02, 3, () => ({ threat: 1.5, threats: 2 }));
  expect(e.state.fear).toBeGreaterThan(0.6);
  expect(e.dominant()).toBe('fear');
  run(e, 3, 3.5);
  expect(e.state.fear).toBeGreaterThan(0.3);
  run(e, 3.5, 10);
  expect(e.state.fear).toBeLessThan(0.15);
});

test('danger and pain never smile, in the model or in the packed portrait', () => {
  for (const id of [1, 2, 3, 40, 41, 99]) {
    const e = new Emotion(id);
    const relaxed = run(e, 0, 4, () => ({ relief: true }));
    expect(relaxed.corner).toBeGreaterThan(0.3);
    let face = run(e, 4, 5, () => ({ relief: true, threat: 2 }));
    expect(face.guarded).toBe(true);
    expect(face.corner).toBeLessThan(0);
    expect(unpackFace(packFace(face, 5, false)).brow).toBeGreaterThan(0);
    expect(courierChannels(face)[6]).toBeLessThan(-3);
    face = run(e, 5, 12, () => ({ health: 0.25 }));
    // Pain after a heavy loss of health keeps the smile away even when safe.
    expect(face.corner).toBeLessThan(0);
  }
});

test('a hit stings: flinch closes the eyes for a moment, pain fades over seconds', () => {
  const e = new Emotion(9);
  run(e, 0, 1);
  const hit = e.update(calm(1 + 2 / 60, { health: 0.8 }));
  void hit;
  const flinch = e.update(calm(1 + 6 / 60, { health: 0.8 }));
  expect(flinch.blink).toBeGreaterThan(0.5);
  expect(flinch.open).toBeGreaterThan(0.3);
  expect(e.dominant()).toBe('pain');
  const later = run(e, 1.1, 4, () => ({ health: 0.8 }));
  expect(later.blink).toBeLessThan(0.5);
  expect(e.state.pain).toBeLessThan(0.3);
});

test('attacking shows effort: knitted brows, open jaw and teeth, then it relaxes', () => {
  const e = new Emotion(11);
  run(e, 0, 1);
  const swing = run(e, 1, 1.4, () => ({ attacking: true, threat: 1.8 }));
  expect(swing.knit).toBeGreaterThan(0.5);
  expect(swing.teeth).toBeGreaterThan(0.2);
  expect(swing.corner).toBeLessThan(0);
  run(e, 1.4, 4);
  expect(e.state.effort).toBeLessThan(0.05);
});

test('relief shows only once safe; an ally falling nearby leaves grief that outlasts the moment', () => {
  const e = new Emotion(13);
  run(e, 0, 2, () => ({ relief: true, threat: 1.5 }));
  expect(e.state.relief).toBeLessThan(0.05);
  run(e, 2, 5, () => ({ relief: true }));
  expect(e.state.relief).toBeGreaterThan(0.5);
  const g = new Emotion(14);
  run(g, 0, 1);
  run(g, 1, 3, t => ({ loss: t - 1 }));
  expect(g.state.grief).toBeGreaterThan(0.4);
  const face = run(g, 3, 6, t => ({ loss: t - 1 }));
  expect(face.worry).toBeGreaterThan(0.25);
  expect(face.corner).toBeLessThan(0);
});

test('death closes the eyes within a quarter second, keeps them closed and never smiles', () => {
  const e = new Emotion(21);
  run(e, 0, 3, () => ({ relief: true }));
  run(e, 3, 3.1, () => ({ health: 0, dead: true }));
  for (const t of [3.3, 5, 20]) {
    const face = run(e, t - 0.1, t, () => ({ health: 0, dead: true, relief: true, threat: 1 }));
    expect(face.blink).toBe(1);
    expect(face.lids).toBe(0);
    expect(face.corner).toBeLessThan(0);
    const code = unpackFace(packFace(face, t, false));
    expect(code.blink).toBe(15);
    expect(code.brow).toBeGreaterThan(0);
    expect(courierChannels(face)[0]).toBe(0);
    expect(courierChannels(face)[6]).toBeLessThan(0);
  }
  expect(e.dominant()).toBe('dead');
  // A figure already dead on its first presented frame starts with closed eyes.
  const fresh = new Emotion(22).update(calm(50, { health: 0, dead: true }));
  expect(fresh.blink).toBe(1);
  // A checkpoint retry brings the figure back with open eyes.
  const back = run(e, 20, 21);
  expect(back.lids).toBeGreaterThan(0.5);
});

test('equal presentation times hold the face still; the same cues give the same face', () => {
  const a = new Emotion(31),
    b = new Emotion(31);
  const cues = (t: number) => ({ threat: 6 - t, attacking: t > 2 && t < 2.5, health: t > 3 ? 0.6 : 1 });
  const fa = { ...run(a, 0, 4, cues) },
    fb = { ...run(b, 0, 4, cues) };
  expect(fa).toEqual(fb);
  expect({ ...a.update(calm(4, cues(4))) }).toEqual(fa);
});

test('speech articulates the drawn mouth; distressed speech keeps the worried brow', () => {
  const e = new Emotion(3);
  const apertures = new Set<number>(),
    brows = new Set<number>();
  for (let tick = 0; tick < 120; tick++) {
    const t = tick / 60;
    const code = packFace(e.update(calm(t, { talking: true })), t, true);
    expect(code % 512).toBe(0);
    expect(code).toBeLessThan(2 ** 24);
    apertures.add(unpackFace(code).open);
    brows.add(unpackFace(code).brow);
  }
  expect(apertures.size).toBeGreaterThan(6);
  expect([...brows].every(b => b >= 1 && b <= 3)).toBe(true);
  const scared = new Emotion(11);
  for (let tick = 0; tick < 60; tick++) {
    const t = tick / 60;
    const code = packFace(scared.update(calm(t, { talking: true, frightened: true, threat: 3 })), t, true);
    if (tick > 20) expect(unpackFace(code).brow).toBeGreaterThanOrEqual(4);
  }
});

test('courier channels stay inside the authored preset ranges', () => {
  const e = new Emotion(1);
  const cases: Partial<EmotionCues>[] = [
    {},
    { threat: 0.5, threats: 5 },
    { attacking: true },
    { health: 0.1, down: true },
    { relief: true },
    { aiming: true },
  ];
  let t = 0;
  for (const c of cases) {
    const face = run(e, t, t + 2, () => c);
    t += 2;
    const [lid, asym, outer, lift, width, gap, corner, teeth] = courierChannels(face);
    expect(lid).toBeGreaterThanOrEqual(0);
    expect(lid).toBeLessThanOrEqual(1.18);
    expect(Math.abs(asym)).toBeLessThanOrEqual(0.34);
    expect(outer).toBeGreaterThanOrEqual(-13);
    expect(outer).toBeLessThanOrEqual(17.5);
    expect(Math.abs(lift)).toBeLessThanOrEqual(9);
    expect(width).toBeGreaterThanOrEqual(21);
    expect(width).toBeLessThanOrEqual(41);
    expect(gap).toBeGreaterThanOrEqual(2);
    expect(gap).toBeLessThanOrEqual(22);
    expect(corner).toBeGreaterThanOrEqual(-15);
    expect(corner).toBeLessThanOrEqual(17);
    expect(teeth).toBeGreaterThanOrEqual(0);
    expect(teeth).toBeLessThanOrEqual(1);
  }
});

function body(id: number, state: string, hp = 10, x = 0): EntitySnapshot {
  return {
    id,
    faction: 'infected',
    transform: { x, y: 0, z: 0, yaw: 0 },
    health: { current: hp, max: 10 },
    infected: { state },
  } as unknown as EntitySnapshot;
}

test('infected moods follow awareness and damage without overwriting portrait bits', () => {
  const moods = new InfectedMoods();
  const pose = (code: number) => Math.floor(code / 512 / 128) % 16;
  const code = moods.code(body(5, 'wander'), 0);
  expect(code % 512).toBe(0);
  expect(pose(code)).toBe(expression.drift);
  expect(pose(moods.code(body(5, 'chase'), 180))).toBe(expression.notice);
  expect(pose(moods.code(body(5, 'chase'), 239))).toBe(expression.hunt);
  expect(pose(moods.code(body(5, 'chase', 6), 241))).toBe(expression.wince);
  expect(pose(moods.code(body(5, 'chase', 6), 420))).toBe(expression.hunt);
  expect(moods.code(body(5, 'dead', 0), 421)).toBe(slackFace);
  expect(287 + code).toBeLessThan(2 ** 24);
});

test('the field scans threats once per tick and remembers a person dying nearby', () => {
  const entities: EntitySnapshot[] = [body(50, 'chase', 10, 3), body(51, 'chase', 10, 20)];
  const ally = { id: 60, faction: 'civilian', civilian: {}, transform: { x: 1, y: 0, z: 0, yaw: 0 }, health: { current: 5, max: 5 } };
  entities.push(ally as unknown as EntitySnapshot);
  const world = { tick: 10, entities: { iterate: () => entities } };
  const field = new EmotionField(world);
  const near = field.threat(0, 0);
  expect(near.distance).toBeCloseTo(3);
  expect(near.count).toBe(1);
  expect(field.lossAge(0, 0)).toBe(Infinity);
  ally.health.current = 0;
  world.tick = 11;
  expect(field.lossAge(0, 0)).toBe(0);
  world.tick = 71;
  expect(field.lossAge(0, 0)).toBeCloseTo(1);
  expect(field.lossAge(40, 0)).toBe(Infinity);
  field.blast(0, 0, 3, 70);
  expect(field.blastAge(2, 0)).toBeCloseTo(1 / 60);
});

test('the courier skin follows the emotion; weapon actions keep part of their authored read; death still wins', async () => {
  const { CourierFace } = await import('../../../src/render/characters/courierFace');
  const face = new CourierFace();
  const e = new Emotion(1);
  const scared = courierChannels(run(e, 0, 2, () => ({ threat: 1, threats: 4 })));
  face.sample(0, 'steady', 0, 0, 0, scared);
  expect(face.eyes.value.x).toBeCloseTo(scared[0]);
  expect(face.lips.value.z).toBeCloseTo(scared[6]);
  face.sample(10, 'wince', 0, 0, 0, scared);
  expect(face.eyes.value.x).toBeLessThan(scared[0]);
  expect(face.eyes.value.x).toBeGreaterThan(0.08);
  face.sample(20, 'dead', 0, 0, 0, courierChannels(run(e, 2, 3, () => ({ relief: true }))));
  expect(face.eyes.value.x).toBe(0);
  expect(face.lips.value.z).toBeLessThan(0);
});

test('a scare that passes leaves a short relief without any scripted cue', () => {
  const e = new Emotion(17);
  run(e, 0, 3, () => ({ threat: 1.2, threats: 2 }));
  expect(e.state.fear).toBeGreaterThan(0.6);
  let peak = 0;
  for (let tick = 181; tick < 60 * 18; tick++) {
    e.update(calm(tick / 60));
    peak = Math.max(peak, e.state.relief);
  }
  expect(peak).toBeGreaterThan(0.3);
  expect(e.state.relief).toBeLessThan(0.15);
  // While the threat stays, there is no relief.
  const held = new Emotion(18);
  run(held, 0, 8, () => ({ threat: 1.2 }));
  expect(held.state.relief).toBe(0);
});

test('no smile with an infected 9 m (or 24 m) away, while panicking, or for 20 s after a blast or a death nearby', () => {
  for (const id of [1, 2, 3, 40, 41, 99]) {
    for (const threat of [9, 24]) {
      const face = run(new Emotion(id), 0, 5, () => ({ threat, relief: true }));
      expect(face.guarded).toBe(true);
      expect(face.corner).toBeLessThan(0);
      // The painted resting smile is replaced by a drawn mouth (brow code > 0).
      expect(unpackFace(packFace(face, 5, false)).brow).toBeGreaterThan(0);
    }
    expect(run(new Emotion(id), 0, 5, () => ({ frightened: true })).corner).toBeLessThan(0);
    for (const cue of ['blast', 'loss'] as const) {
      const e = new Emotion(id);
      run(e, 0, 2);
      expect(run(e, 2, 20, t => ({ [cue]: t - 2 })).guarded).toBe(true);
      // Far from everything and long after, the calm face may smile again.
      expect(run(e, 20, 30, t => ({ [cue]: t - 2, relief: true })).corner).toBeGreaterThan(0);
    }
  }
});

test('effort clenches: squinted lids, teeth, jaw nearly shut; alarm opens eyes and mouth instead', () => {
  const effort = { ...run(new Emotion(5), 0, 1.5, t => ({ attacking: t > 0.5 })) };
  const alarm = { ...run(new Emotion(5), 0, 1.5, () => ({ threat: 3 })) };
  expect(effort.lids).toBeLessThan(alarm.lids - 0.3);
  expect(effort.teeth).toBeGreaterThan(0.3);
  expect(effort.open).toBeLessThan(0.2);
  expect(effort.knit).toBeGreaterThan(0.6);
  expect(alarm.teeth).toBe(0);
  expect(alarm.worry).toBeGreaterThan(0.4);
});

test('re-equipping above the new health cap keeps the portrait finite and causes no phantom hit', () => {
  const e = new Emotion(19);
  const control = new Emotion(19);
  for (const [t, health] of [[0, 100 / 80], [0.1, 100 / 80], [0.2, 1]]) {
    const face = e.update(calm(t, { health }));
    expect(face).toEqual(control.update(calm(t)));
    expect(Number.isFinite(packFace(face, t, false))).toBe(true);
  }
});

test('invalid samples cannot reach the shared body attribute or persist on a held face', () => {
  const field = new EmotionField({ tick: 1, entities: { iterate: () => [] } });
  for (const budget of [field.bodies, field.people]) {
    expect(field.portrait(budget, FaceTick.Update, 8, () => NaN)).toBe(0);
    expect(field.portrait(budget, FaceTick.Hold, 8, () => 1)).toBe(0);
    expect(field.portrait(budget, FaceTick.Update, 8, () => 56)).toBe(56);
  }
});
