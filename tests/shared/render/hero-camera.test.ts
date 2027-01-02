import { expect, test } from 'vitest';
import { Mesh, PerspectiveCamera, PlaneGeometry, Vector3 } from 'three';
import { smallRoom, View } from '../../../src/render/View';
import { HeroCamera } from '../../../src/render/game/HeroCamera';
import { behindFraming, freeReach, passingReach, type PerspectiveMode } from '../../../src/render/game/heroPose';
import { perspectiveChoice, perspectiveKey } from '../../../src/game/perspectives';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../src/sim/world/types';

type Clear = (at: { x: number; y: number; z: number }) => boolean;
function stage(clear: Clear = () => true) {
  const view = new View();
  const player = { id: 1, transform: { x: 4, y: 0.72, z: -3, yaw: 0.6 }, survivor: { diedAt: null } } as unknown as EntitySnapshot;
  const world = { solids: { clear }, systems: {}, entities: { get: () => player, iterate: () => [player] } } as unknown as SimWorld;
  view.resize(1280, 800);
  view.reset(player.transform);
  const saved: PerspectiveMode[] = [];
  const allow = (mode: PerspectiveMode) => {
    view.perspective = {
      mode,
      choose(next) {
        this.mode = next;
        saved.push(next);
      },
    };
  };
  const hero = new HeroCamera(world, view);
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) {
      hero.advance(player, player.transform, 1 / 60);
      view.update(player.transform, 1 / 60);
    }
  };
  return { view, player, hero, tick, allow, saved };
}
const pose = (camera: PerspectiveCamera) => [...camera.matrixWorld.elements, ...camera.projectionMatrix.elements];

test('switched off, the camera of the game and its cursor plane are the ones without this feature', () => {
  const { view, player, tick } = stage();
  const plain = new View();
  plain.resize(1280, 800);
  plain.reset(player.transform);
  for (let i = 0; i < 40; i++) {
    player.transform.x += 0.05;
    tick();
    plain.update(player.transform, 1 / 60);
  }
  expect(pose(view.camera)).toEqual(pose(plain.camera));
  expect(view.playLens).toBeUndefined();
  expect(view.look).toBeUndefined();
  expect(view.cycleCamera).toBeUndefined();
  expect(view.pointerCamera).toBe(view.camera);
});

test('the key goes round game, behind, eyes, and the camera the simulation reads never notices', () => {
  const { view, player, hero, tick, allow, saved } = stage();
  const plain = new View();
  plain.resize(1280, 800);
  plain.reset(player.transform);
  allow('game');
  const feet = new Vector3();
  const seen: (string | undefined)[] = [];
  for (let i = 0; i < 200; i++) {
    if (i % 50 === 10) view.cycleCamera!();
    if (i % 7 === 0) view.look?.turn(0.02, 0.01);
    player.transform.x += 0.04;
    tick();
    plain.update(player.transform, 1 / 60);
    expect(pose(view.simCamera)).toEqual(pose(plain.simCamera));
    if (i % 50 === 9) seen.push(view.eye ? 'eyes' : view.behind ? 'behind' : view.playLens ? 'gliding' : 'game');
    if (i === 55) {
      feet.set(player.transform.x, 0, player.transform.z);
      const away = view.camera.position.distanceTo(feet);
      expect(away).toBeGreaterThan(behindFraming.foot.back);
      expect(away).toBeLessThan(behindFraming.foot.back + 1.2);
      // The cursor stays free behind her and aims in the picture that is shown.
      expect(view.pointerCamera).toBe(view.camera);
    }
  }
  expect(saved).toEqual(['behind', 'eyes', 'game', 'behind']);
  expect(seen).toEqual(['game', 'behind', 'eyes', 'game']);
  expect(hero.pitch).toBeGreaterThan(0.1);
});

test('the change is a glide: no step of the lens is a jump', () => {
  const { view, tick, allow } = stage();
  allow('game');
  tick(5);
  const last = view.camera.position.clone();
  view.cycleCamera!();
  let largest = 0;
  for (let i = 0; i < 40; i++) {
    tick();
    largest = Math.max(largest, last.distanceTo(view.camera.position));
    last.copy(view.camera.position);
  }
  // 19 m in 24 ticks, fastest in the middle.
  expect(largest).toBeLessThan(1.4);
});

test('a wall behind her pulls the lens in at once, and her body leaves the picture when the lens is at her head', () => {
  let wall = -Infinity;
  const { view, player, tick, allow } = stage(at => at.x > wall);
  player.transform.yaw = 0; // facing +x, the lens stands on the -x side
  allow('behind');
  tick(40);
  expect(player.transform.x - view.camera.position.x).toBeGreaterThan(2.2);
  expect(view.hideBody).toBe(false);
  wall = player.transform.x - 1.3;
  tick();
  expect(view.camera.position.x).toBeGreaterThan(wall);
  wall = player.transform.x - 0.35;
  tick();
  expect(view.camera.position.x).toBeGreaterThan(wall);
  expect(view.hideBody).toBe(true);
  wall = -Infinity;
  tick();
  expect(player.transform.x - view.camera.position.x).toBeLessThan(0.8);
  tick(90);
  expect(player.transform.x - view.camera.position.x).toBeGreaterThan(2.2);
});

test('drawn scenery without a navigation box stops the lens too', () => {
  const roof = { occludesSegment: (_: Vector3, to: Vector3) => to.y > 3 };
  const reach = freeReach({ solids: { clear: () => true } }, roof, new Vector3(0, 1.5, 0), new Vector3(0, 1, 0), 4);
  expect(reach).toBeGreaterThan(1);
  expect(reach).toBeLessThanOrEqual(1.3);
});

test('the cross stands over the point a shot is aimed at, also with the lens beside her', () => {
  const { view, player, hero, tick, allow } = stage();
  allow('behind');
  tick(40);
  hero.turn(0, 0.15);
  tick(30);
  const { x, z } = hero.aimPoint();
  const onScreen = new Vector3(x, 0, z).project(view.camera);
  expect(Math.abs(onScreen.x)).toBeLessThan(0.02);
  expect(Math.abs(onScreen.y)).toBeLessThan(0.02);
  expect(Math.hypot(x - player.transform.x, z - player.transform.z)).toBeGreaterThan(2);
});

test('death and level lenses go first', () => {
  const { view, player, tick, allow } = stage();
  allow('eyes');
  tick(40);
  expect(view.eye).toBeDefined();
  player.survivor!.diedAt = 7;
  tick(40);
  expect(view.playLens).toBeUndefined();
  player.survivor!.diedAt = null;
  tick(40);
  const cab = { position: new Vector3(), target: new Vector3(1, 0, 0), frame: () => 70 };
  view.playLens = cab;
  tick();
  expect(view.playLens).toBe(cab);
  expect(view.look).toBeUndefined();
  expect(view.cycleCamera).toBeUndefined();
});

test.each(['behind', 'eyes'] as const)('she falls before the same camera: %s stays with her, above her, and gives way afterwards', mode => {
  const { view, player, tick, allow, hero } = stage();
  view.streetPreview = true;
  allow(mode);
  tick(40);
  const feet = player.transform.y - 0.72,
    last = view.playLens!.position.clone(),
    lowest = Math.min(last.y, feet + 1.35);
  hero.above = 1;
  player.survivor!.diedAt = 7;
  for (let i = 0; i < 110; i++) {
    tick();
    expect(hero.above).toBe(0);
    const { position } = view.playLens!;
    expect(position.distanceTo(last)).toBeLessThan(0.12);
    // Never lower than her shoulders: nobody looks up her legs.
    expect(position.y).toBeGreaterThan(lowest - 0.15);
    last.copy(position);
  }
  expect(last.y - feet).toBeGreaterThan(2.4);
  expect(Math.hypot(last.x - player.transform.x, last.z - player.transform.z)).toBeLessThan(3);
  // She is drawn, seen from outside.
  expect(view.eye).toBeUndefined();
  expect(view.hideBody).toBe(false);
  player.survivor!.diedAt = null;
  tick(60);
  expect(view.perspective!.mode).toBe(mode);
  expect(!!view.eye).toBe(mode === 'eyes');
});

test.each(['behind', 'eyes'] as const)('the %s fall follows the last metres of knockback', mode => {
  const { view, player, tick, allow } = stage();
  view.streetPreview = true;
  allow(mode);
  tick(40);
  player.survivor!.diedAt = 7;
  for (let i = 0; i < 30; i++) {
    player.transform.x += 0.09;
    tick();
  }
  tick(65);
  const { x, y, z } = player.transform;
  const body = new Vector3(x, y - 0.47, z).project(view.camera);
  expect(Math.hypot(body.x, body.y)).toBeLessThan(0.15);
});

test('the lens over a fallen heroine stays on her side of a wall', () => {
  const wall = (at: { x: number }) => at.x > 3.4;
  const { view, player, tick, allow } = stage(wall);
  view.streetPreview = true;
  allow('eyes');
  tick(40);
  player.survivor!.diedAt = 7;
  tick(110);
  expect(view.playLens!.position.x).toBeGreaterThan(3.4);
  expect(view.playLens!.position.distanceTo(new Vector3(4, 0.72, -3))).toBeGreaterThan(1.5);
});

test('the setting is off until the address asks for it, then remembers the camera', () => {
  const data = new Map<string, string>();
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  const open = (query = '') => perspectiveChoice(new URLSearchParams(query), storage);
  expect(open()).toBeUndefined();
  open('cameras=1')!.choose('eyes');
  expect(open()!.mode).toBe('eyes');
  expect(open('cameras=0')).toBeUndefined();
  expect(open()).toBeUndefined();
  data.set(perspectiveKey, '{broken');
  expect(open()).toBeUndefined();
});

test('the street preview keeps the chosen heading through strafes and a switch to eyes', () => {
  const { player, view, tick, hero, allow } = stage();
  view.streetPreview = true;
  allow('behind');
  tick(30);
  const heading = hero.heading;
  player.transform.yaw += 1;
  tick(15);
  expect(hero.heading).toBe(heading);
  allow('eyes');
  tick(30);
  expect(view.eye).toBe(hero);
});

test('street camera gives a crossing head room before it touches the lens', () => {
  const person = { id: 2, civilian: {}, health: { current: 100 }, transform: { x: 2, y: 0.72, z: 0 } };
  const world = { entities: { iterate: () => [person] } } as unknown as SimWorld;
  const from = new Vector3(0, 1.34, 0),
    direction = new Vector3(1, 0, 0);
  expect(passingReach(world, from, direction, 3)).toBeCloseTo(1.52);
  const side = new Vector3(0, 0, 1);
  person.transform.z = 0.3;
  passingReach(world, from, direction, 3, side);
  expect(side.z).toBeLessThan(0);
  person.transform.z = -0.3;
  passingReach(world, from, direction, 3, side.set(0, 0, 1));
  expect(side.z).toBeGreaterThan(0);
  person.transform.z = 0.7;
  expect(passingReach(world, from, direction, 3)).toBeGreaterThan(1.52);
  person.transform.z = 1;
  expect(passingReach(world, from, direction, 3)).toBe(3);
});

test('street camera stops before a long animal whose centre is beyond the lens', () => {
  const zebra = { id: 2, archetype: 'infected.zebra', infected: {}, health: { current: 100 }, transform: { x: 2, y: 0.72, z: 0 } };
  const world = { entities: { iterate: () => [zebra] } } as unknown as SimWorld;
  expect(passingReach(world, new Vector3(0, 1.34, 0), new Vector3(1, 0, 0), 1.35)).toBeLessThan(1.1);
});

test.each(['behind', 'eyes'] as const)('street %s aims through the centre after a turn and a strafe', mode => {
  const { view, player, hero, tick, allow } = stage();
  view.streetPreview = true;
  allow(mode);
  tick(30);
  hero.turn(1.2, 0.18);
  player.transform.z += 0.8;
  tick(3);
  const target = hero.aimPoint();
  const projected = new Vector3(target.x, 0, target.z).project(view.camera);
  expect(Math.abs(projected.x)).toBeLessThan(0.02);
  expect(Math.abs(projected.y)).toBeLessThan(0.02);
});

test('a blocked film shot yields to the normal camera even from eyes', () => {
  const { view, tick, allow } = stage();
  view.streetPreview = true;
  allow('eyes');
  tick(32);
  expect(view.eye).toBeDefined();
  view.filmFallback = true;
  tick();
  expect(view.eye).toBeUndefined();
  expect(view.playLens).toBeUndefined();
  expect(pose(view.camera)).toEqual(pose(view.simCamera));
});

test('with a fence at her back the lens goes round her side and eases back after it', () => {
  let fence = -Infinity;
  const { view, player, tick, allow } = stage(at => at.x > fence || at.y > 2.1);
  view.streetPreview = true;
  player.transform.yaw = 0;
  allow('behind');
  tick(40);
  const straight = view.camera.position.clone();
  fence = player.transform.x - 0.6;
  tick(45);
  expect(Math.abs(view.camera.position.z - player.transform.z)).toBeGreaterThan(1.2);
  expect(view.camera.getWorldDirection(new Vector3()).x).toBeGreaterThan(0.6);
  expect(view.hideBody).toBe(false);
  fence = -Infinity;
  const held = view.camera.position.clone();
  tick();
  expect(view.camera.position.distanceTo(held)).toBeLessThan(0.15);
  tick(120);
  expect(view.camera.position.distanceTo(straight)).toBeLessThan(0.1);
});

test('film camera keeps clearance from the head while backing up to the fence', () => {
  const { view, player, tick, allow } = stage(at => at.x > 0 || at.y > 1.9);
  view.streetPreview = true;
  player.transform.yaw = 0;
  allow('behind');
  tick(40);
  for (let i = 0; i <= 90; i++) {
    player.transform.x = 4 - 3.7 * Math.sin(i * Math.PI / 90);
    tick();
    const lens = view.camera.position;
    // The clearance query keeps 0.22 m around the lens; half of that is left at the worst.
    expect(lens.x > -0.12 || lens.y > 1.9).toBe(true);
    expect(lens.distanceTo(new Vector3(player.transform.x, 1.4, player.transform.z))).toBeGreaterThan(1.2);
    expect(view.hideBody).toBe(false);
  }
});

test('the lens never swings past so close to her head that she would leave the picture', () => {
  const posts = [
    [2.4, -3.4],
    [1.6, -1.2],
    [5.2, -0.6],
    [6.4, -3.2],
    [4.8, -5.2],
  ];
  const { view, player, tick, allow } = stage(at => at.y > 1.9 || posts.every(([x, z]) => Math.hypot(at.x - x, at.z - z) > 0.8));
  view.streetPreview = true;
  allow('behind');
  tick(40);
  let nearest = Infinity;
  for (let i = 0; i < 900; i++) {
    const a = i / 90;
    player.transform.x = 4 + 1.5 * Math.sin(a * 1.7);
    player.transform.z = -3 + 1.5 * Math.cos(a * 1.1);
    view.look?.turn(0.05 * Math.sin(a * 2.3), 0);
    tick();
    expect(view.hideBody).toBe(false);
    nearest = Math.min(nearest, view.camera.position.distanceTo(new Vector3(player.transform.x, 1.4, player.transform.z)));
  }
  expect(nearest).toBeGreaterThan(1.19);
});

test('a tall wall at her back still leaves a view from behind down the street', () => {
  const { view, player, tick, allow } = stage(at => at.x > 3.4);
  view.streetPreview = true;
  player.transform.yaw = 0;
  allow('behind');
  tick(60);
  expect(view.camera.position.x).toBeGreaterThan(3.4);
  const look = view.camera.getWorldDirection(new Vector3());
  expect(look.x).toBeGreaterThan(0.6);
  expect(-look.y).toBeLessThan(Math.sin(0.62));
  expect(view.hideBody).toBe(false);
});

test.each(['behind', 'eyes'] as const)('film passenger %s turns with the vehicle without steering the follow rig', mode => {
  const { view, player, hero, allow } = stage();
  view.streetPreview = true;
  allow(mode);
  const ride = { transform: { yaw: 1.4 } } as EntitySnapshot;
  hero.advance(player, player.transform, 1 / 60, undefined, ride);
  view.update(player.transform, 1 / 60);
  expect(hero.heading).toBe(-1.4);
  expect(view.eye === hero).toBe(mode === 'eyes');
  expect(view.camera.fov).toBe(mode === 'eyes' ? 63 : 56);
  expect(player.transform.yaw).toBe(0.6);
});

test('street eyes leave space in front of a post without backing through a second wall', () => {
  const { view, player, tick, allow } = stage(at => at.x < 4.12 && at.x > 3.65);
  player.transform.yaw = 0;
  view.streetPreview = true;
  allow('eyes');
  tick(40);
  expect(view.camera.position.x).toBeLessThan(3.9);
  expect(view.camera.position.x).toBeGreaterThan(3.65);
});

test('a street switch cuts under a roof instead of flying through it', () => {
  const { view, player, hero, allow } = stage();
  view.streetPreview = true;
  allow('eyes');
  const roof = { occludesSegment: (_a: Vector3, b: Vector3) => b.y > 3 };
  hero.advance(player, player.transform, 1 / 60, roof as Parameters<HeroCamera['advance']>[3]);
  view.update(player.transform, 1 / 60);
  expect(view.camera.position.y).toBeLessThan(3);
  expect(view.eye).toBe(hero);
});

test('the indoor shoulder stays below beams even beside a low obstacle', () => {
  const { view, player, tick, allow } = stage(at => at.x > 3.2 || at.y > 1.9);
  view.streetPreview = true;
  view.streetRoom = smallRoom;
  player.transform.yaw = 0;
  allow('behind');
  tick(40);
  expect(view.camera.position.y).toBeLessThan(1.9);
  expect(view.camera.position.x).toBeGreaterThan(3.2);
});

test('a level reveal takes over the street lens and returns to the chosen view', () => {
  const { view, allow, tick } = stage();
  view.streetPreview = true;
  allow('eyes');
  tick(40);
  expect(view.eye).toBeDefined();
  view.streetCutaway = true;
  tick();
  expect(view.playLens).toBeUndefined();
  expect(view.streetLevel).toBe(false);
  view.streetCutaway = false;
  tick();
  expect(view.eye).toBeDefined();
});

test('what is said stands on the side she is not on', () => {
  const sides = new Set<boolean>();
  for (const at of [0, 1, 2, 3, 4, 5, 6, 7].map(k => (k * Math.PI) / 4)) {
    let wall = Infinity;
    const { view, hero, player, tick, allow } = stage(p => p.x * Math.cos(at) + p.z * Math.sin(at) < wall || p.y > 2.1);
    view.streetPreview = true;
    allow('behind');
    tick(40);
    hero.turn(0.4, 0);
    wall = player.transform.x * Math.cos(at) + player.transform.z * Math.sin(at) + 0.6;
    tick(60);
    const { x, y, z } = player.transform,
      across = new Vector3(x, y, z).project(view.camera).x;
    if (Math.abs(across) > 0.1) {
      expect(view.talkLeft).toBe(across > 0);
      sides.add(view.talkLeft);
    }
  }
  expect(sides.size).toBe(2);
});

test('switching under a low ceiling starts inside the room on the first frame', () => {
  for (const mode of ['behind', 'eyes'] as const) {
    const { view, allow, tick } = stage();
    view.streetPreview = true;
    view.streetRoom = smallRoom;
    allow(mode);
    tick();
    expect(view.camera.position.y).toBeLessThan(2.5);
    expect(view.look).toBeDefined();
  }
});

const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Walks her as the keys do: `side` and `ahead` against the way the camera calls forward. */
function walk(s: ReturnType<typeof stage>, side: number, ahead: number, ticks: number) {
  const move = { x: 0, z: 0 };
  (s.hero as unknown as { world: { inputFrame: unknown } }).world.inputFrame = { move };
  for (let i = 0; i < ticks; i++) {
    const way = s.hero.course + Math.atan2(side, ahead);
    move.x = Math.cos(way);
    move.z = Math.sin(way);
    s.tick();
  }
  move.x = move.z = 0;
}

test('behind her the lens swings after a step to the side and stays put while she stands or walks ahead', () => {
  const s = stage();
  s.view.streetPreview = true;
  s.allow('behind');
  s.tick(60);
  const start = s.hero.heading;
  walk(s, 0, 1, 60);
  expect(angle(s.hero.heading - start)).toBeCloseTo(0, 5);
  walk(s, 1, 0, 55);
  expect(angle(s.hero.heading - start)).toBeGreaterThan(1.3);
  const turned = s.hero.heading;
  s.tick(60);
  expect(s.hero.heading).toBe(turned);
  walk(s, -1, 1, 60);
  expect(angle(s.hero.heading - turned)).toBeLessThan(-0.9);
});

test('turning back brings the lens round behind her while her way stays straight', () => {
  const s = stage();
  s.view.streetPreview = true;
  s.allow('behind');
  s.tick(60);
  const start = s.hero.course;
  s.hero.turnBack();
  const back = s.hero.course;
  expect(Math.abs(angle(back - start))).toBeCloseTo(Math.PI, 5);
  let last = s.hero.heading;
  for (let i = 0; i < 90; i++) {
    walk(s, 0, 1, 1);
    expect(angle(s.hero.course - back)).toBeCloseTo(0, 5);
    expect(Math.abs(angle(s.hero.heading - last))).toBeLessThan(0.3);
    last = s.hero.heading;
  }
  expect(angle(s.hero.heading - back)).toBeCloseTo(0, 5);
});

test('a turn back is over in 0.6 s: she runs towards the lens for less than half a second and never through it', () => {
  for (const mode of ['open', 'left', 'right'] as const) {
    // She looks along +x. A wall runs beside her, 1.2 m to one side.
    const wall = (z: number) => (mode === 'left' ? z < -4.2 : mode === 'right' ? z > -1.8 : false);
    const s = stage(at => !wall(at.z));
    s.view.streetPreview = true;
    s.player.transform.yaw = 0;
    s.allow('behind');
    s.tick(60);
    s.hero.turnBack();
    const way = s.hero.course;
    let towards = 0,
      side = 0;
    for (let i = 0; i < 60; i++) {
      s.player.transform.x += (Math.cos(way) * 4.4) / 60;
      s.player.transform.z += (Math.sin(way) * 4.4) / 60;
      walk(s, 0, 1, 1);
      expect(angle(s.hero.course - way)).toBeCloseTo(0, 5);
      const lens = s.view.camera.position,
        { x, z } = s.player.transform;
      if ((lens.x - x) * Math.cos(way) + (lens.z - z) * Math.sin(way) > 0) towards++;
      if (Math.abs(lens.z - z) > Math.abs(side)) side = lens.z - z;
      expect(Math.hypot(lens.x - x, lens.y - 1.4, lens.z - z)).toBeGreaterThan(0.9);
      expect(wall(lens.z)).toBe(false);
      if (i === 35) expect(Math.abs(angle(s.hero.heading - way))).toBeLessThan(0.02);
    }
    expect(towards).toBeLessThan(30);
    // It goes round on the side where there is no wall.
    if (mode === 'left') expect(side).toBeGreaterThan(1.5);
    if (mode === 'right') expect(side).toBeLessThan(-1.5);
  }
});

test('in a seat her eyes look around while the vehicle turns under her', () => {
  const { view, player, hero, allow } = stage();
  view.streetPreview = true;
  allow('eyes');
  const ride = { transform: { yaw: 0.4 } } as EntitySnapshot;
  const drive = () => hero.advance(player, player.transform, 1 / 60, undefined, ride);
  drive();
  drive();
  hero.turn(0.9, 0);
  drive();
  expect(hero.heading).toBeCloseTo(0.5, 5);
  expect(view.eye?.glance?.turn).toBeCloseTo(0.9, 5);
  expect(view.eye?.glance?.down).toBeCloseTo(0, 5);
  ride.transform.yaw = 0.1;
  drive();
  expect(hero.heading).toBeCloseTo(0.8, 5);
  hero.turn(9, 0);
  drive();
  expect(Math.abs(angle(hero.heading + 0.1))).toBeLessThanOrEqual(2.4 + 1e-6);
});

test('in a small room the picture cuts back to the game view: no frame lies between her eyes and the lens above', () => {
  const { hero, view, player, allow, tick } = stage();
  view.streetPreview = true;
  view.streetRoom = smallRoom;
  allow('eyes');
  tick(40);
  expect(view.eye).toBe(hero);
  expect(hero.cut).toBe(false);
  allow('game');
  hero.advance(player, player.transform, 1 / 60);
  expect(hero.cut).toBe(true);
  view.update(player.transform, 1 / 60, hero.cut);
  const above = view.camera.position.y;
  view.present(0);
  expect(view.camera.position.y).toBeCloseTo(above, 5);
  expect(view.playLens).toBeUndefined();
});

test.each([-1, 1])('Eyes turns away from a blocking cab only on landing, side %i', side => {
  const { view, player, hero, allow, tick } = stage();
  view.streetPreview = true;
  allow('eyes');
  tick(30);
  const car = { id: 7, transform: { ...player.transform, yaw: 0, z: player.transform.z - side * 2 } } as EntitySnapshot;
  Object.assign(hero.world.systems, { vehicles: { transition: { kind: 'exit', carId: 7, side } } });
  hero.world.entities.get = id => id === 7 ? car : player;
  const arrive = (heading: number) => {
    view.filmFallback = true;
    hero.advance(player, car.transform, 1 / 60, undefined, car);
    view.filmFallback = false;
    hero.heading = heading;
    tick(20);
    expect(view.eye).toBe(hero);
  };
  arrive(-side * Math.PI / 2);
  expect(hero.heading).toBeCloseTo(0);
  hero.turn(-side, 0);
  tick();
  expect(hero.heading).toBeCloseTo(-side);
  arrive(side);
  expect(hero.heading).toBeCloseTo(side);
});

test('getting out of a car, the lens behind her comes down on a way one can follow', () => {
  const { view, player, hero, allow } = stage();
  view.streetPreview = true;
  allow('behind');
  const vehicles = { active: 7 as number | null },
    car = { transform: player.transform };
  const world = (hero as unknown as { world: { systems: object; entities: { get: (id: number) => unknown } } }).world;
  world.systems = { vehicles };
  world.entities.get = id => (id === 7 ? car : player);
  const step = () => {
    hero.advance(player, player.transform, 1 / 60);
    view.update(player.transform, 1 / 60);
    return view.camera.position.clone();
  };
  let at = step();
  for (let i = 0; i < 90; i++) at = step();
  const chase = at.distanceTo(new Vector3(player.transform.x, 0, player.transform.z));
  vehicles.active = null;
  let most = 0;
  for (let i = 0; i < 90; i++) {
    const next = step();
    most = Math.max(most, next.distanceTo(at));
    at = next;
  }
  expect(chase).toBeGreaterThan(5);
  expect(at.distanceTo(new Vector3(player.transform.x, 0, player.transform.z))).toBeLessThan(4);
  expect(most).toBeLessThan(0.25);
});

test('getting on and off a bicycle, the lens behind her does not jump either', () => {
  const { view, player, hero, allow } = stage();
  view.streetPreview = true;
  allow('behind');
  const world = (hero as unknown as { world: { systems: object } }).world,
    bicycle = { riding: false };
  world.systems = { vehicles: { active: null, bicycle } };
  let at: Vector3 | undefined, most = 0;
  for (let i = 0; i < 270; i++) {
    bicycle.riding = i >= 90 && i < 180;
    hero.advance(player, player.transform, 1 / 60);
    view.update(player.transform, 1 / 60);
    const next = view.camera.position.clone();
    if (at && i > 60) most = Math.max(most, next.distanceTo(at));
    at = next;
  }
  expect(most).toBeGreaterThan(0.005);
  expect(most).toBeLessThan(0.1);
});

test.each(['behind', 'eyes'] as const)('the %s fall stays beneath a level-owned roof throughout the swing', mode => {
  const { view, player, hero, tick, allow } = stage();
  view.streetPreview = true;
  allow(mode);
  tick(40);
  const object = new Mesh(new PlaneGeometry(14, 14));
  object.rotation.x = -Math.PI / 2;
  object.position.set(4, 2.65, -3);
  hero.levels = [{ object }];
  player.survivor!.diedAt = 7;
  for (let i = 0; i < 110; i++) {
    tick();
    expect(view.playLens!.position.y).toBeLessThan(object.position.y);
  }
  expect(view.eye).toBeUndefined();
});

test.each(['behind', 'eyes'] as const)('a %s retry at a closed door looks along the street only once', mode => {
  const { view, player, tick, allow, hero } = stage(at => at.x < 10.8);
  view.streetPreview = true;
  allow(mode);
  tick(40);
  player.survivor!.diedAt = 7;
  tick(30);
  Object.assign(player.transform, { x: 10, yaw: 0 });
  player.survivor!.diedAt = null;
  tick();
  expect(Math.abs(Math.sin(hero.heading))).toBeCloseTo(1);
  expect(player.transform.yaw).toBe(0);
  hero.turn(-hero.heading, 0);
  tick();
  expect(hero.heading).toBeCloseTo(0);
});

test.each(['behind', 'eyes'] as const)('a knockdown lowers the %s view and releases it as she stands', mode => {
  const { view, player, tick, allow, hero } = stage();
  view.streetPreview = true;
  allow(mode);
  tick(60);
  const position = view.playLens!.position;
  const before = position.y;
  const pitch = hero.pitch;
  const floor = () => new Vector3(4, 0.25, -3).project(view.camera).y;
  const standing = floor();
  player.survivor!.knockdown = { started: 0, until: 120 };
  hero.world.tick = 30;
  tick();
  if (mode === 'behind') expect(floor()).toBeGreaterThan(standing + 0.3);
  else expect(position.y).toBeLessThan(before - 0.5);
  expect(hero.pitch).toBe(pitch);
  hero.world.tick = 120;
  tick();
  expect(floor()).toBeCloseTo(standing, 2);
});
