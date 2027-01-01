import { expect, test } from 'vitest';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import { pryHeight, pryReach } from '../../../src/render/characters/motion/prying';
import { Gunner, type Holder } from '../../../tools/filmmotion/crowd/street/guns';
import { Signs } from '../../../tools/filmmotion/crowd/street/signs';
import { moodOf, read, size, Words, write } from '../../../tools/filmmotion/crowd/street/letter';
import { peace } from '../../../tools/filmmotion/life/moods';
import { character } from '../../../tools/filmmotion/core/characters';
import { Figure } from '../../../tools/filmmotion/core/figure';
import { buildSkeleton } from '../../../tools/filmmotion/core/skeleton';
import { World } from '../../../tools/filmmotion/core/world';

// The build of the heads-and-hands crowd figure, in metres.
function figure() {
  const joints: string[] = [], parents: number[] = [], bind: number[][] = [];
  const bone = (name: string, parent: string, ...at: number[]) => {
    parents.push(joints.indexOf(parent));
    joints.push(name);
    bind.push([at[0], at[1], at[2] ?? 0]);
  };
  bone('root', '', 0, 0);
  bone('hip', 'root', 0, 0.9);
  bone('torso', 'hip', 0, 1);
  bone('chest', 'torso', 0, 1.2);
  bone('neck', 'chest', 0, 1.42);
  bone('head', 'neck', 0, 1.5);
  for (const [side, sign] of [['L', 1], ['R', -1]] as const) {
    bone('arm' + side, 'chest', sign * 0.17, 1.35);
    bone('foreArm' + side, 'arm' + side, sign * 0.17, 1.08);
    bone('hand' + side, 'foreArm' + side, sign * 0.17, 0.84);
    bone('middle' + side, 'hand' + side, sign * 0.17, 0.74);
    bone('weaponSocket' + side, 'hand' + side, sign * 0.17, 0.76);
    bone('leg' + side, 'hip', sign * 0.09, 0.86);
    bone('shin' + side, 'leg' + side, sign * 0.09, 0.47);
    bone('foot' + side, 'shin' + side, sign * 0.09, 0.09);
    bone('toe' + side, 'foot' + side, sign * 0.09, 0.03, 0.14);
  }
  const s = buildSkeleton(joints, parents, bind, { position: [], index: [], weight: [] }, 75);
  return { joints, f: new Figure(s, character({ persona: 'warm' }), new World()) };
}
const person = (clip?: string) =>
  ({ id: 7, transform: { x: 0, z: 0, yaw: 0 }, health: { current: 100 }, civilian: { state: 'calm', story: clip && { clip, start: 0 }, ally: { role: 'firefighter', targetId: 0 } } }) as unknown as EntitySnapshot;

function play(clip: string, ticks = 180) {
  const { f, joints } = figure(), signs = new Signs(), held: string[] = [];
  const d = { figure: f, hold: (name: string) => (held.push(name), f.wield(name === 'none' ? undefined : (name as never))) };
  const hands: number[][][] = [];
  for (let tick = 0; tick < ticks; tick++) {
    signs.step(d as never, person(clip), tick, 'crowbar');
    f.tick(1 / 60);
    hands.push(['L', 'R'].map(side => [...f.skin.place[joints.indexOf('hand' + side)]]));
  }
  const after = () => { signs.step(d as never, person(), ticks, 'crowbar'); return held.at(-1); };
  return { f, hands, held, after };
}

test('the crew at a door keeps both hands on the bar and takes up the crowbar afterwards', () => {
  const { hands, held, after } = play('ff-pry');
  expect(held.at(-1)).toBe('none');
  for (let tick = 60; tick < hands.length; tick++) {
    const [l, r] = hands[tick], mid = [0, 1, 2].map(k => (l[k] + r[k]) / 2);
    expect(Math.hypot(mid[1] - pryHeight, mid[2] - pryReach(tick, 0)), `hands off the bar at tick ${tick}: ${mid.map(x => x.toFixed(2))}`).toBeLessThan(0.16);
  }
  expect(after()).toBe('crowbar');
});

test('whoever beckons goes on doing it, with the free hand', () => {
  const { hands } = play('npc-wave-in', 240), high = hands.slice(60).map(([l]) => l[1]);
  let turns = 0;
  const mid = (Math.max(...high) + Math.min(...high)) / 2;
  high.forEach((y, i) => i && y > mid !== high[i - 1] > mid && turns++);
  expect(Math.max(...high)).toBeGreaterThan(1.35);
  expect(Math.max(...high) - Math.min(...high)).toBeGreaterThan(0.2);
  expect(turns).toBeGreaterThanOrEqual(5);
  expect(Math.max(...hands.map(([, r]) => r[1]))).toBeLessThan(1.3);
});

test('the part in a scene travels to the worker', () => {
  const words = new Words(), d = new Float64Array(size), e = person('ff-pry');
  expect(write(e, d, 0, words)).toBe(size);
  expect(read(d, 0, words.all).civilian!.story).toEqual({ clip: 'ff-pry', start: 0 });
  // Beside it the mood, which is counted from the end.
  write(e, d, 0, words, { ...peace(), fear: 0.3, rage: 0.7, watch: [1, 2, 3] });
  expect(read(d, 0, words.all).civilian!.story).toEqual({ clip: 'ff-pry', start: 0 });
  expect(moodOf(d, 0)).toMatchObject({ fear: 0.3, rage: 0.7, watch: [1, 2, 3] });
  write(person(), d, 0, words);
  expect(read(d, 0, words.all).civilian!.story).toBeUndefined();
});

test('whoever beckons goes on while his foe is far off, and stops when it is close', () => {
  const beckons = (foe: number) => {
    const { f } = figure(), signs = new Signs(), e = person('npc-wave-in');
    e.civilian!.ally!.targetId = 9;
    signs.step({ figure: f, hold: () => {} } as never, e, 0, 'crowbar', foe);
    return f.actor.name === 'beckon';
  };
  expect([beckons(8), beckons(2)]).toEqual([true, false]);
});

test('the officer puts the pistol away before waving and draws it again for cover', () => {
  const { f } = figure(), signs = new Signs(), held: string[] = [];
  const d: Holder = {
    figure: f,
    hold(name) {
      held.push(name);
      f.wield(name === 'none' ? undefined : name);
    },
  };
  const gun = new Gunner(d, 'pistol');
  for (let tick = 0; tick < 60; tick++) {
    const e = person('npc-wave-in');
    signs.step(d, e, tick);
    gun.step(e, tick, 0);
    f.tick(1 / 60);
    expect(held.at(-1)).toBe('none');
  }
  expect(f.actor.name).toBe('beckon');
  const cover = person();
  signs.step(d, cover, 60);
  gun.step(cover, 60, 0);
  expect(held.at(-1)).toBe('pistol');
});
