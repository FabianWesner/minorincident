import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { View } from '../../../src/render/View';
import { HeroCamera } from '../../../src/render/game/HeroCamera';
import type { PerspectiveMode } from '../../../src/render/game/heroPose';
import { Shots } from '../../../src/render/shots';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../src/sim/world/types';

const second = 60;
type Around = { others?: object[]; clear?: (at: { x: number; y: number; z: number }) => boolean; inside?: (at: Vector3) => boolean };

/** She stands at 4, -3 and looks along +x; a film shows `film` and then ends. */
function stage(mode: PerspectiveMode, { others = [], clear = () => true, inside = () => false }: Around = {}) {
  const player = { id: 1, transform: { x: 4, y: 0.72, z: -3, yaw: 0 }, survivor: { diedAt: null } } as unknown as EntitySnapshot;
  const world = {
    solids: { clear },
    systems: {},
    entities: { get: () => player, iterate: () => [player, ...others] },
  } as unknown as SimWorld;
  const view = new View();
  view.resize(1280, 800);
  view.reset(player.transform);
  view.streetPreview = true;
  view.perspective = { mode, choose() {} };
  const hero = new HeroCamera(world, view);
  hero.vehicles = { inside, clearLens() {} };
  let passenger: EntitySnapshot | undefined;
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) {
      hero.advance(player, player.transform, 1 / 60, undefined, passenger);
      view.update(player.transform, 1 / 60, hero.cut);
    }
    return view.camera.position.clone();
  };
  const film = (position: Vector3, target: Vector3) => {
    const shot = new Shots();
    shot.position.copy(position);
    shot.target.copy(target);
    view.film(shot.placed(40, 0.5, true));
    tick();
    view.endShot(true);
  };
  return { view, player, tick, film, ride: (on: boolean) => (passenger = on ? ({ id: 7, transform: { x: 4, y: 1, z: -5, yaw: 0 } } as unknown as EntitySnapshot) : undefined) };
}
/** Where the player's own lens is, and a film picture `back` metres farther behind it that looks the same way. */
function own(mode: PerspectiveMode, around?: Around) {
  const { tick, view } = stage(mode, around),
    at = tick(90);
  return { at, ahead: view.camera.getWorldDirection(new Vector3()) };
}
function firstStep(mode: PerspectiveMode, back: number, around?: Around, turned = 0) {
  const { others = [], ...rest } = around ?? {},
    { at, ahead } = own(mode, rest),
    present: object[] = [],
    s = stage(mode, { ...rest, others: present });
  s.tick(90);
  // Only at the end of the film: before, the lens would have made room for him.
  present.push(...others);
  const from = at.clone().addScaledVector(ahead, -back);
  s.film(from, from.clone().add(ahead.clone().applyAxisAngle(new Vector3(0, 1, 0), turned)));
  return { ...s, at, from, first: s.tick() };
}

test('over a short free way the picture glides back behind her', () => {
  const { at, from, first, view } = firstStep('behind', 1.2);
  expect(first.distanceTo(from)).toBeLessThan(0.2);
  expect(first.distanceTo(at)).toBeGreaterThan(0.9);
  expect(view.showingFilm).toBe(true);
});

test.each([
  ['a long way', 6, undefined, 0],
  ['a turn of the head', 1.2, undefined, 2],
  ['somebody on the way', 1.2, { others: [{ id: 5, civilian: {}, health: { current: 100 }, transform: { x: 0.6, y: 0.72, z: -2.5, yaw: 0 } }] }, 0],
  ['a vehicle on the way', 1.2, { inside: (p: Vector3) => p.x < 0.9 }, 0],
  ['a wall on the way', 1.2, { clear: (p: { x: number }) => p.x > 0.9 || p.x < 0.7 }, 0],
] as const)('%s: a clean cut back behind her, without a picture between', (_, back, around, turned) => {
  const { from, first, view } = firstStep('behind', back, around as Around | undefined, turned);
  expect(first.distanceTo(from)).toBeGreaterThan(1);
  expect(view.showingFilm).toBe(false);
  view.present(0);
  expect(view.camera.position.distanceTo(first)).toBeLessThan(1e-6);
});

test('into her eyes the way always leads through her own head: a cut', () => {
  const { at, first } = firstStep('eyes', 1);
  expect(first.distanceTo(at)).toBeLessThan(0.05);
});

test('after the film of a ride the lens looks on from outside until she has stepped down, then it is in her eyes', () => {
  const s = stage('eyes'),
    { player, view } = s;
  s.ride(true);
  player.hidden = true;
  s.film(new Vector3(4, 2, 6), new Vector3(4, 2, -3));
  player.hidden = false;
  const head = () => view.camera.position.distanceTo(new Vector3(player.transform.x, 1.3, player.transform.z));
  s.tick();
  expect(head()).toBeGreaterThan(1.5);
  expect(view.eye).toBeUndefined();
  s.ride(false);
  s.tick(4);
  expect(view.eye).toBeUndefined();
  let before = head();
  for (let i = 0; i < second && !view.eye; i++) {
    before = head();
    s.tick();
  }
  expect(view.eye).toBeDefined();
  expect(before).toBeGreaterThan(1.5);
  expect(head()).toBeLessThan(0.4);
});
