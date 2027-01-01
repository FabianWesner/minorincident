import { PerspectiveCamera, Vector3 } from 'three';
import { expect, test } from 'vitest';
import rig from '../../fixtures/heroine-rig.json' with { type: 'json' };
import { toolOf, tools } from '../../../tools/filmmotion/core/actions';
import { character } from '../../../tools/filmmotion/core/characters';
import { Figure } from '../../../tools/filmmotion/core/figure';
import { qrot } from '../../../tools/filmmotion/core/math';
import { buildSkeleton } from '../../../tools/filmmotion/core/skeleton';
import { weapons, type Arms, type Weapon, type WeaponName } from '../../../tools/filmmotion/core/weapons';
import { World } from '../../../tools/filmmotion/core/world';
import type { Around } from '../../../tools/filmmotion/crowd/street/eyeArms';
import { OwnBody } from '../../../tools/filmmotion/crowd/street/OwnBody';
import { eyesFov } from '../../../src/render/game/heroPose';
import { her } from '../../../tools/filmpack/her';

// Her own rig (joints and where they stand), without her skin.
type Row = [string, number, number, number, number];
const rows = rig as Row[];
const skeleton = buildSkeleton(rows.map(r => r[0]), rows.map(r => r[1]), rows.map(r => r.slice(2) as number[]), { position: [], index: [], weight: [] }, 42);
const all = Object.keys(weapons) as WeaponName[];
const melee = all.filter(n => ['one', 'two'].includes(weapons[n].kind)), guns = all.filter(n => ['pistol', 'long'].includes(weapons[n].kind)), thrown = all.filter(n => weapons[n].kind === 'thrown');

type Shown = { name?: WeaponName; t: number; grip: number[]; end: number[]; near: number; right: number; left: number; slide: number; centre: number; outside?: boolean };
/** Plays a fight through her eyes, two pictures for each tick. Every place is told as seen: -1 to 1 across and up the picture, metres ahead. `outside`: what the figure outside carries is drawn. */
function play(name: WeaponName | undefined, pitch: number, seconds: number, script: (f: Figure, tick: number) => void, options: { aspect?: number; fights?: (tick: number) => boolean; around?: (tick: number) => Around; falls?: (tick: number) => boolean; lifts?: (tick: number) => boolean } = {}) {
  const f = new Figure(skeleton, character({ persona: 'warm', weapons: her?.weapons as Arms }), new World()), own = new OwnBody(skeleton);
  const camera = new PerspectiveCamera(eyesFov, options.aspect ?? 16 / 9, 0.05, 100), heading = 0.7, eye = new Vector3(0, 1.31, 0), v = new Vector3(), shown: Shown[] = [];
  const before = (far: number, y: number) => new Vector3(eye.x + Math.cos(heading) * far, eye.y + y, eye.z + Math.sin(heading) * far);
  f.wield(name);
  f.intent.yaw = Math.PI / 2 - heading;
  for (let tick = 1; tick <= seconds * 60; tick++) {
    script(f, tick);
    f.tick(1 / 60);
    for (const alpha of [0, 0.5]) {
      eye.set(f.intent.x, 1.31, f.intent.z);
      camera.position.copy(eye);
      camera.lookAt(eye.x + Math.cos(pitch) * Math.cos(heading), eye.y - Math.sin(pitch), eye.z + Math.cos(pitch) * Math.sin(heading));
      camera.updateMatrixWorld();
      if (options.falls?.(tick)) { own.gone(f); continue; }
      const skin = own.draw(f, tick, alpha, camera, eye, heading, pitch, +(options.fights?.(tick) ?? true), options.around?.(tick), options.lifts?.(tick) ? { tool: undefined as never, left: before(0.4, -0.27), right: before(0.4, -0.13) } : undefined);
      const w = own.arms.weapon as Weapon | undefined, { seen } = own;
      if (!w && !name) {
        // Empty hands: where each palm is.
        const fist = (i: number) => { const j = skeleton.joints.indexOf(i ? 'handR' : 'handL'), slid = skin.slide?.[i] ?? [0, 0, 0]; v.set(0, 0, 0).fromArray(Array.from(qrot([], own.turned(i ? 9 : 6), skeleton.grip[i]), (x, k) => x + skin.place[j][k] + slid[k])).applyMatrix4(camera.matrixWorldInverse); const tall = Math.tan((camera.fov * Math.PI) / 360) * -v.z; return [v.x / tall / camera.aspect, v.y / tall, -v.z]; };
        shown.push({ t: tick + alpha, grip: fist(1), end: fist(0), near: 9, right: 0, left: 0, slide: 0, centre: 9 });
        continue;
      }
      if (!w || !seen || !own.arms.level) { shown.push({ t: tick + alpha, name: seen?.name, outside: !seen, grip: [9, 9, 9], end: [9, 9, 9], near: 9, right: 0, left: 0, slide: 0, centre: 9 }); continue; }
      const size = w.scale * f.sheet.tool, joint = (n: string) => skeleton.joints.indexOf(n);
      // The turn of the body the hand is, not of its joint.
      const body = own.turned(9), at = skin.place[joint('handR')], held = (p: number[]) => qrot([], body, qrot([], seen.turn, p.map(x => x * size))).map((x, k) => x + at[k] + qrot([], body, seen.at)[k]);
      const flip = w.reversed ? -1 : 1, on = (x: number, y = 0, z = 0) => held([flip * x, y, flip * z]);
      const see = (p: ArrayLike<number>) => { v.fromArray(p as number[]).applyMatrix4(camera.matrixWorldInverse); const d = -v.z, tall = Math.tan((camera.fov * Math.PI) / 360) * d; return [v.x / tall / camera.aspect, v.y / tall, d]; };
      const far = (p: ArrayLike<number>) => v.fromArray(p as number[]).distanceTo(eye);
      // The weapon from end to end, and both arms.
      const rear = w.back ?? w.butt?.[0] ?? Math.min(-0.12, (w.second ?? 0) - 0.05), box = w.box ?? [0, w.hit[1], 0.03];
      let near = 9;
      for (let n = 0; n <= 20; n++) for (const y of [box[0], box[1]]) for (const z of [-box[2], box[2]]) near = Math.min(near, far(on(rear + ((w.hit[0] - rear) * n) / 20, y, z)));
      for (const s of ['L', 'R']) {
        const [a, b, c] = ['arm', 'foreArm', 'hand'].map(n => skin.place[joint(n + s)]);
        for (let n = 0; n <= 8; n++) for (const [p, q] of [[a, b], [b, c]]) near = Math.min(near, far(p.map((x, k) => x + ((q[k] - x) * n) / 8)) - 0.03);
      }
      const pad = (i: number) => { const j = skin.place[joint(i ? 'handR' : 'handL')]; return Array.from(qrot([], own.turned(i ? 9 : 6), skeleton.grip[i]), (x, k) => x + j[k]); };
      const gap = (p: ArrayLike<number>, q: ArrayLike<number>) => Math.hypot(...Array.from(p, (x, k) => x - q[k])), line = w.kind === 'two' ? [w.second! - 0.02, w.second! + 0.02, 0] : w.kind === 'long' ? w.fore! : undefined;
      let left = 0;
      if (line) { left = 9; for (let n = 0; n <= 40; n++) left = Math.min(left, gap(pad(0), on(line[0] - (w.pump ?? 0) + ((line[1] - line[0] + (w.pump ?? 0)) * n) / 40, line[2]))); }
      const end = see(on(w.hit[0], w.hit[1])), ahead = see(on(w.hit[0] + 40, w.hit[1]));
      shown.push({ t: tick + alpha, name: seen.name, grip: see(on(0)), end, near, right: gap(pad(1), on(0)), left, slide: Math.max(...skin.slide!.map(s => Math.hypot(...s))), centre: Math.hypot(ahead[0], ahead[1]) });
    }
  }
  return shown;
}
const inside = (p: number[], edge = 1) => p[2] > 0 && Math.abs(p[0]) < edge && Math.abs(p[1]) < edge;

test.each(guns)('%s: steady in both hands between shots, and pointing at the cross', name => {
  for (const pitch of [-0.4, 0.1, 0.5]) {
    const shots = play(name, pitch, 2, (f, tick) => { if (tick >= 40 && tick % 12 === 0 && tick < 90) f.shoot(); }).filter(s => s.t > 30);
    for (const s of shots) {
      expect(s.name).toBe(name);
      expect(inside(s.end)).toBe(true);
      expect(Math.max(s.right, s.left)).toBeLessThan(0.02);
      expect(s.near).toBeGreaterThan(0.12);
      // Low on the right, also while it kicks.
      expect(s.grip[0]).toBeGreaterThan(0.05);
      expect(s.end[1]).toBeLessThan(0.15);
    }
    const still = shots.filter(s => s.t < 40);
    expect(Math.max(...still.map(s => s.centre))).toBeLessThan(0.05);
    const way = (k: number) => Math.max(...still.map(s => s.end[k])) - Math.min(...still.map(s => s.end[k]));
    expect(Math.max(way(0), way(1))).toBeLessThan(0.02);
  }
});

test.each(melee)('%s: the blow is seen from its start to the hit and back', name => {
  for (const pitch of [-0.2, 0.1, 0.4]) for (const move of ['forehand', 'backhand', 'overhead'] as const) {
    const hit = 0.25, start = 40, shots = play(name, pitch, 2, (f, tick) => { if (tick === start || tick === start + 32) f.act(move, hit, [0.8, 1, 0.7], toolOf(f.weapon!)); }).filter(s => s.t > 30);
    for (const s of shots) {
      expect(s.name).toBe(name);
      expect(Math.max(s.right, s.left)).toBeLessThan(0.02);
      expect(s.near).toBeGreaterThan(0.12);
      expect(inside(s.end, 1.02)).toBe(true);
    }
    const strikes = shots.find(s => s.t >= start + hit * 60)!;
    expect(inside(strikes.end, 0.75)).toBe(true);
  }
});

test.each(thrown)('%s: leaves the raised hand, and the next one comes up', name => {
  const shots = play(name, 0.1, 2, (f, tick) => { if (tick === 40) f.act('throw', 0.05, undefined, toolOf(f.weapon!)); });
  expect(shots.filter(s => s.t > 30 && s.t < 40).every(s => s.name === name && inside(s.grip))).toBe(true);
  const empty = shots.filter(s => s.t > 46 && s.t < 54);
  expect(empty.every(s => s.name === undefined && inside(s.grip))).toBe(true);
  expect(shots.at(-1)!.name).toBe(name);
  expect(Math.min(...shots.map(s => s.near))).toBeGreaterThan(0.12);
});

test('one goes down and the other comes up within 0.4 seconds, in both hands', () => {
  for (const [a, b] of [['rocket-launcher', 'machine-gun'], ['axe', 'pistol'], ['pistol', 'shovel'], ['machine-gun', 'rocket-launcher']] as const) {
    const shots = play(a, 0.1, 2, (f, tick) => { if (tick === 50) f.wield(b); });
    const first = shots.find(s => s.name === b)!, before = shots[shots.indexOf(first) - 1], up = shots.filter(s => s.t >= 50 + 0.4 * 60);
    // The change itself is below the picture.
    expect(before.grip[1]).toBeLessThan(-1);
    expect(first.grip[1]).toBeLessThan(-1);
    const rest = shots.at(-1)!;
    for (const s of up) expect(Math.hypot(...[0, 1].map(k => s.end[k] - rest.end[k]))).toBeLessThan(0.05);
    expect(up[0].t - 50).toBeGreaterThan(0.25 * 60 - 8);
  }
});

test('a blow with what she has just taken out lands in the picture', () => {
  const shots = play('machine-gun', 0.1, 2, (f, tick) => { if (tick === 50) { f.wield('axe'); f.act('forehand', 0.2, [0.8, 1, 0.7], toolOf(f.weapon!)); } });
  const strikes = shots.find(s => s.t >= 50 + 12)!;
  expect(strikes.name).toBe('axe');
  expect(inside(strikes.end, 0.75)).toBe(true);
});

test('it sinks out of the picture after the fight, and comes up at once for a shot', () => {
  const shots = play('shotgun', 0.1, 5, () => {}, { fights: tick => tick < 60 });
  expect(shots.filter(s => s.t > 260).every(s => s.name === undefined)).toBe(true);
  // As long as anything of it is in the picture, both hands are on it.
  expect(Math.max(...shots.filter(s => inside(s.end) || inside(s.grip)).map(s => Math.max(s.right, s.left)))).toBeLessThan(0.02);
});

test('a tool lifted off its board comes into her own hold in one piece, in both hands', () => {
  const shots = play('axe', 0.1, 3, () => {}, { fights: () => false, lifts: tick => tick > 20 && tick <= 35 }).filter(s => s.t > 21 && s.t < 60);
  expect(shots.length).toBeGreaterThan(60);
  for (const [k, s] of shots.entries()) {
    expect(s.name).toBe('axe');
    expect(inside(s.grip), `the grip at ${s.t}`).toBe(true);
    expect(Math.max(s.right, s.left), `the hands at ${s.t}`).toBeLessThan(0.02);
    if (k) expect(Math.hypot(...s.grip.map((x, n) => x - shots[k - 1].grip[n])), `a jump at ${s.t}`).toBeLessThan(0.06);
  }
  // It stands upright before her until she has stepped back.
  expect(shots.filter(s => s.t < 45).every(s => s.end[1] > 0.5)).toBe(true);
});

test('at rest nothing she carries is drawn: a launcher on her shoulder would stand at the lens', () => {
  for (const name of ['rocket-launcher', 'axe'] as const) {
    const shots = play(name, 0.1, 5, () => {}, { fights: tick => tick < 60 }).filter(s => s.t > 260);
    expect(shots.length).toBeGreaterThan(0);
    expect(shots.every(s => s.name === undefined && !s.outside)).toBe(true);
  }
});

test.each(['rocket-launcher', 'machine-gun', 'rifle', 'shotgun', 'pistol', 'axe', 'bat'] as const)('%s: goes down before a friend, and up at once for a blow or a shot', name => {
  const gun = guns.includes(name), close = { fights: true, friend: 0.9 }, shots = play(name, 0, 7, (f, tick) => { if (tick === 160) { if (gun) f.shoot(); else f.act('forehand', 0.25, [0.8, 1, 0.7], toolOf(f.weapon!)); } },
    { around: tick => (tick < 60 ? { fights: true } : { ...close, fires: gun && tick >= 155 && tick <= 160 }) });
  const up = shots.find(s => s.t === 50)!, low = shots.find(s => s.t === 150)!;
  expect(low.end[1]).toBeLessThan(up.end[1] - 0.15);
  // What a gun points at is the floor before her, not a face. A part of it stays in the picture.
  if (gun) expect(low.end[1]).toBeLessThan(-0.45);
  expect(low.near).toBeGreaterThan(0.12);
  expect(Math.max(low.right, low.left)).toBeLessThan(0.02);
  const then = shots.find(s => s.t === (gun ? 158 : 175))!;
  expect(inside(then.end, 1.02)).toBe(true);
  if (gun) expect(then.centre).toBeLessThan(0.05);
  expect(shots.at(-1)!.end[1]).toBeCloseTo(low.end[1], 1);
});
test.each(['rocket-launcher', 'axe'] as const)('%s: after a retry it is at once as she has it there, and stays so', name => {
  for (const wary of [true, false]) {
    const shots = play(name, 0, 3, () => {}, { around: tick => ({ fights: tick < 60, wary }), falls: tick => tick >= 60 && tick < 100 }).filter(s => s.t >= 100);
    const first = shots[0], last = shots.at(-1)!;
    expect(new Set(shots.map(s => s.name)).size).toBe(1);
    expect(first.name).toBe(wary ? name : undefined);
    expect(Math.abs(first.end[1] - last.end[1])).toBeLessThan(0.03);
    if (wary) expect(inside(last.end)).toBe(true);
  }
});

test('a second throw soon after the first shows the hand and what it throws', () => {
  const again = 42, shots = play('grenade', 0.1, 2, (f, tick) => {
    if (tick === 40 || tick === 40 + again) { f.wield('grenade'); f.act('throw', 0.05, undefined, toolOf(f.weapon!)); }
    if (tick === 44) f.wield(undefined);
  });
  const seen = shots.filter(s => s.t > 40 + again + 1 && s.t < 40 + again + 4);
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.every(s => s.name === 'grenade' && inside(s.grip))).toBe(true);
});

test.each([['jab', 0], ['cross', 1]] as const)('bare hands: a %s goes from the guard to the middle of the picture and back', (move, hand) => {
  for (const pitch of [-0.3, 0.1, 0.4]) {
    const shots = play(undefined, pitch, 2, (f, tick) => { if (tick === 60) f.act(move, 0.15, [f.intent.x + 0.64, 1.05, f.intent.z + 0.76], tools.none); });
    const fist = (tick: number) => { const s = shots.find(shot => shot.t >= tick)!; return hand ? s.grip : s.end; };
    expect(inside(fist(69), 0.72), `${move} ${pitch} at the hit ${fist(69)}`).toBe(true);
    expect(fist(69)[2]).toBeGreaterThan(fist(58)[2]);
    expect(Math.hypot(...fist(105).map((x, k) => x - fist(58)[k]))).toBeLessThan(0.1);
  }
});
