import { Group } from 'three';
import { expect, it, vi } from 'vitest';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { World } from '../../../tools/filmmotion/core/world';
import { brother, Children } from '../../../tools/filmmotion/crowd/street/brother';
import * as given from '../../../tools/filmmotion/crowd/street/given';

function child() {
  const figure = { gait: { hiding: false }, intent: {}, skin: { hip: [0, 1, 0] }, tick: vi.fn() };
  return { figure, reset: vi.fn(), crowd: vi.fn(), keep: vi.fn(), dispose: vi.fn() };
}

it('follows the escort path and yields to the seat only while hidden', () => {
  const e = { id: 8, transform: { x: 1, y: 0.7, z: 2, yaw: 0 }, escort: { child: true, state: 'follow' }, hidden: false };
  const scene = { tick: 2, entities: { iterate: () => [e] } };
  const d = child(), children = new Children(new World(), () => d as never);
  const draw = () => children.draw(scene as unknown as SimWorld, {} as never);
  draw();
  expect(d.reset).toHaveBeenCalledOnce();
  e.transform.x += 0.05;
  scene.tick++;
  draw();
  expect(d.figure.intent).toMatchObject({ vx: expect.closeTo(3), vz: 0 });
  e.escort.state = 'cover';
  scene.tick++;
  draw();
  expect(d.figure.gait.hiding).toBe(true);
  Object.assign(e, { passengerOf: 12 });
  scene.tick++;
  draw();
  expect(d.crowd).toHaveBeenCalledTimes(4);
  e.hidden = true;
  scene.tick++;
  draw();
  expect(d.dispose).toHaveBeenCalledOnce();
  e.hidden = false;
  scene.tick++;
  draw();
  expect(d.reset).toHaveBeenCalledTimes(2);
  children.dispose();
});

it('takes the world position of the visible ending mark only with the film child served', () => {
  const { film, casting } = given;
  const world = { tick: 1, entities: { iterate: () => [] } } as unknown as SimWorld;
  const group = new Group(), mark = new Group();
  group.position.z = 100;
  mark.position.set(1, 0, 4);
  group.add(mark);
  const d = child(), children = new Children(new World(), () => d as never);
  try {
    given.give({}, { strict: true });
    expect(brother(world, mark)).toBe(false);
    given.give({ brother: { motion: { sheet: 'child', persona: 'warm' }, light: true, ill: false } }, { strict: true });
    expect(brother(world, mark)).toBe(true);
    group.visible = false;
    children.draw(world, {} as never);
    expect(d.crowd).not.toHaveBeenCalled();
    group.visible = true;
    children.draw(world, {} as never);
    expect(d.reset).toHaveBeenCalledWith(expect.any(World), 1, 104, 0, 1);
    expect(d.crowd).toHaveBeenCalledOnce();
  } finally {
    children.dispose();
    given.give(film, casting);
  }
});
