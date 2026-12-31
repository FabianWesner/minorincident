import { expect, test } from 'vitest';
import { BufferGeometry, Float32BufferAttribute, Group, Mesh } from 'three';
import { meeting, model, type Doll } from '../../../tools/filmmotion/crowd/street/meeting';
import { Figure } from '../../../tools/filmmotion/core/figure';

test('a shared weapon transform agrees with the drawn grip on every vertex', () => {
  const root = new Group(), socket = new Group(), holder = new Group();
  socket.name = 'weaponSocketR';
  holder.name = 'held_tool';
  root.add(socket);
  socket.add(holder);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([1, 2, 3, 0, 0, 0, -4, 3, 1], 3));
  holder.add(new Mesh(geometry));
  const figure = Object.create(Figure.prototype);
  Object.assign(figure, {
    s: { joints: ['handR'] }, skin: { place: [[-5, 1, 2]] },
    weapon: { scale: 0.87 }, sheet: { tool: 1.1 },
    inHand: { at: [0.1, 0.2, 0.04], turn: [0, 0.6, 0, 0.8] }, shown: new Float64Array(40),
  });
  figure.shown.set([0.6, 0, 0, 0.8], 36);
  const original = [[3, 2, -1], [0, 0, 0], [1, 3, 4]].map(p => figure.onWeapon(p));
  expect(model({ figure, model: { meshes: [], root } })?.edge).toEqual(original);
});

test('the nearest crossing wins even on negative cell boundaries and long triangles', () => {
  const striker = { figure: { weapon: {}, actor: {} }, contactModel: {
    cloth: [], edge: [[-0.125, 0, 1], [-0.125, 0, 1.5], [2, 0, 4]],
  } } as unknown as Doll;
  const target = { figure: {
    skin: {}, s: { bind: [[0, 0, 0]], parents: [-1], joints: ['root'] },
  }, contactModel: { cloth: [{
    rest: [-50, -50, 1.25, 50, -50, 1.25, -0.125, 0, 1.25],
    index: [0, 1, 2], bone: Array(12).fill(0), weight: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
  }] } } as unknown as Doll;
  expect(meeting(striker, target, 0, 1)).toBe(-0.25);
});
