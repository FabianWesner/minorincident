import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { PerspectiveCamera, Vector3 } from 'three';
import deliveries from '../../../src/assets/civilianBakes.json' with { type: 'json' };
import { decodeCivilianBake } from '../../../src/render/assets/civilianBakeData';
import { paintedFace } from '../../helpers/paintedFace';
import { EmotionField } from '../../../src/render/characters/emotion/field';
import bands from '../../../src/render/characters/faceBands.json' with { type: 'json' };
import measurements from '../../../src/render/characters/emotion/infectedLandmarks.json' with { type: 'json' };
import { expect, test } from 'vitest';
import { expression, InfectedMoods, slackFace } from '../../../src/render/characters/emotion/infected';
import { infectedStrikes } from '../../../src/data/motionTimings';
import type { EntitySnapshot } from '../../../src/sim/world/types';

function body(id = 41) {
  return {
    id,
    transform: { x: 0, y: 0, z: 0, yaw: 0 },
    health: { current: 10, max: 10 },
    infected: { state: 'wander' },
    combat: { statuses: [] },
  } as unknown as EntitySnapshot;
}
function read(code: number) {
  expect(Math.fround(code + 287)).toBe(code + 287);
  const c = code / 512;
  return { jaw: c % 16, lids: Math.floor(c / 16) % 8, pose: Math.floor(c / 128) % 16, turn: Math.floor(c / 2048) - 7 };
}

test('every strike holds through travel and shuts at resolved contact, cries sustain into release', () => {
  for (const [move, { windup }] of Object.entries(infectedStrikes)) {
    const e = body(),
      b = e.infected!,
      m = new InfectedMoods();
    Object.assign(b, { state: 'attack', until: windup, activeUntil: windup + 10, strike: { move, windup } });
    const gather = read(m.code(e, 0)),
      peak = read(m.code(e, windup - 2));
    expect(peak.jaw).toBeGreaterThan(gather.jaw + 8);
    expect(read(m.code(e, windup + 3)).jaw).toBeGreaterThan(10);
    b.state = 'chase';
    b.strike!.endedAt = windup + 5;
    const hit = read(m.code(e, windup + 5));
    if (move === 'howl' || move === 'shriek') {
      expect(hit.pose).toBe(expression[move]);
      expect(hit.jaw).toBeGreaterThan(10);
    } else expect(hit.jaw).toBe(0);
    expect(read(m.code(e, windup + 30)).pose).toBe(expression.hunt);
  }
});

test('fresh wound side outranks array order, burning outranks damage ticks and death extinguishes eyes', () => {
  const e = body(),
    m = new InfectedMoods();
  m.code(e, 0);
  Object.assign(e, {
    body: {
      wounds: [
        { tick: 3, zone: 'armL' },
        { tick: 2, zone: 'legR' },
      ],
    },
  });
  e.health.current--;
  expect(read(m.code(e, 3))).toMatchObject({ pose: expression.wince, turn: -7, lids: 0 });
  e.body!.wounds[1].tick = 6;
  e.health.current--;
  expect(read(m.code(e, 6)).turn).toBe(7);
  Object.assign(e.combat!, { statuses: [{ kind: 'burning', expires: 60 }] });
  expect(read(m.code(e, 7))).toMatchObject({ pose: expression.fire, lids: 7 });
  e.infected!.state = 'dead';
  expect(m.code(e, 8)).toBe(slackFace);
  expect(read(slackFace).lids).toBe(0);
  e.infected!.state = 'chase';
  e.infectionRise = { started: 70, until: 150 };
  expect(read(m.code(e, 70)).lids).toBeLessThan(read(m.code(e, 128)).lids);
});

test('adjacent bodies have independent fixed-tick chew and loll phases', () => {
  const m = new InfectedMoods(),
    a = body(),
    b = body(42);
  const track = (e: EntitySnapshot) => Array.from({ length: 120 }, (_, i) => read(m.code(e, i)));
  const first = track(a);
  expect(new Set(first.map(f => f.jaw)).size).toBeGreaterThan(5);
  expect(new Set(first.map(f => f.turn)).size).toBeGreaterThan(5);
  expect(track(b)).not.toEqual(first);
  expect(track(a)).toEqual(first);
});

test('grab deadline and heavy get-up follow their own clocks', () => {
  const e = body(),
    m = new InfectedMoods();
  Object.assign(e.infected!, { state: 'bite', grabUntil: 60 });
  expect(read(m.code(e, 55)).jaw).toBe(15);
  e.infected!.state = 'wander';
  e.infected!.grabUntil = 0;
  expect(read(m.code(e, 60)).jaw).toBe(0);
  Object.assign(e.combat!, { reaction: { heavy: true, started: 80, until: 330, direction: { x: 1, z: 0 } } });
  expect(read(m.code(e, 142))).toMatchObject({ pose: expression.rise, lids: 0 });
  expect(read(m.code(e, 285)).lids).toBeGreaterThan(3);
});

test('a lunge stays in budget in a tight portrait, then offscreen and distant faces skip all sampling', () => {
  const e = body(),
    field = new EmotionField({ tick: 1, entities: { iterate: () => [e] } });
  const camera = new PerspectiveCamera(25, 1.77, 0.1, 400);
  e.transform.y = 0.7;
  Object.assign(e.infected!, { state: 'attack', until: 8, activeUntil: 12 });
  camera.position.set(1, 0.68, 0);
  camera.lookAt(0, 0.68, 0);
  field.bodies.begin(camera, 720);
  expect(read(field.infectedFace(e)).pose).toBe(expression.strike);
  e.transform.z = 10;
  expect(field.infectedFace(e)).toBe(0);
  e.transform.z = 0;
  e.transform.x = -120;
  expect(field.infectedFace(e)).toBe(0);
  expect(field.bodies.animated).toBe(1);
});

test('the light leaves the eyes within half a second of death, at any distance and for animals too', () => {
  const world = { tick: 100, entities: { iterate: () => [] } };
  for (const [archetype, x] of [['infected.runner', 0], ['infected.runner', -120], ['infected.zebra', 0], ['infected.elephant', -120]] as const) {
    const field = new EmotionField(world),
      e = body(),
      lids = (age: number) => read(((world.tick = 100 + age), field.infectedFace(e))).lids;
    Object.assign(e, { archetype });
    e.transform.x = x;
    Object.assign(e.infected!, { state: 'dead', deadAt: 100 });
    const camera = new PerspectiveCamera(25, 1.77, 0.1, 400);
    camera.position.set(3, 0.7, 0);
    camera.lookAt(0, 0.7, 0);
    field.bodies.begin(camera, 720);
    expect([lids(0), lids(15), lids(30), lids(900)]).toEqual([7, 4, 0, 0]);
    expect(field.infectedFace(e)).toBe(slackFace);
  }
});

test('every native infection skin has a fit on its own face, including outfits with shared rigs', () => {
  const own = Object.entries(measurements).filter(([key]) => key.startsWith('inf.'));
  expect(own.map(([key]) => key).filter(key => !key.includes(':')).sort()).toEqual(
    Object.keys(bands)
      .filter(id => id.startsWith('inf.') && !id.includes(':'))
      .sort(),
  );
  for (const [key, fit] of Object.entries(measurements)) {
    // A row for one detail level must belong to a delivered figure.
    expect(Object.keys(deliveries), key).toContain(`${key.includes(':') ? key : key + ':lod0'}:infected`);
    // Eyes and mouth, then the brute flag, the sculpted flag and the four manners.
    expect([8, 9, 10, 14], key).toContain(fit.length);
    for (const value of fit) expect(Number.isFinite(value), key).toBe(true);
    for (const i of [3, 5, 7]) expect(fit[i], key).toBeGreaterThan(0);
    expect(fit[6], key).not.toBe(0);
  }
  for (const id of own.map(([key]) => key).filter(key => !key.includes(':'))) {
    for (const lod of ['lod0', 'lod1', 'lod2']) {
      const label = `${id} ${lod}`;
      const bytes = gunzipSync(readFileSync('public' + (deliveries as Record<string, string>)[`${id}:${lod}:infected`]));
      const { geometry, clip } = decodeCivilianBake(Uint8Array.from(bytes).buffer);
      const face = paintedFace(id, lod, geometry, clip);
      // Both eyes lie on the head, also where a reduced body carries its head elsewhere.
      for (const eye of face.eyes) expect(eye.depth, `${label}: eye`).toBeGreaterThan(face.depth);
      if (!face.drawn) {
        // The figure brings its own glowing eyeballs. The frame moves its jaw and turns its head, so it must sit on them.
        const { position, _part_index: part, _emissive: glow } = geometry.attributes;
        const middle = new Vector3(),
          point = new Vector3();
        let count = 0;
        for (let i = 0; i < position.count; i++) {
          if (part.getX(i) !== clip.parts.indexOf('head') || !(glow?.getX(i) > 0)) continue;
          middle.add(point.fromBufferAttribute(position, i).applyMatrix4(face.frame));
          count++;
        }
        expect(count, `${label}: own eyes`).toBeGreaterThan(0);
        middle.divideScalar(count);
        expect(Math.hypot(middle.y, middle.z), `${label}: frame on the eyes`).toBeLessThan(0.75);
      }
      geometry.dispose();
    }
  }
});
