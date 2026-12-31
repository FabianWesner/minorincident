import { expect, it } from 'vitest';
import { bareFist } from '../../../tools/filmmotion/core/bareFist';
import { qmul, qrot } from '../../../tools/filmmotion/core/math';
import type { Skinning } from '../../../tools/filmmotion/core/skinning';

it('folds both index fingers back toward the wrist with the thumbs across them', () => {
  for (const side of ['L', 'R']) {
    const joints = ['hand', 'index', 'indexTip', 'thumb'].map(name => name + side);
    const toStand = joints.map(() => [0, 0, 0, 1]);
    const local = new Float64Array(toStand.flat());
    const bind = [[0, 0, 0], [0, -1, 0], [0, -2, 0], [0, -1, 1]];
    const world = toStand.map(q => q.slice()), place = bind.map(point => point.slice());
    const skin = { s: { joints, toStand, bind, parents: [-1, 0, 1, 0] }, local, world, place } as unknown as Skinning;
    bareFist(skin, 0);
    expect([...local]).toEqual(toStand.flat());
    bareFist(skin, 1);
    expect([...local.slice(0, 4)]).toEqual(toStand[0]);
    const base = local.slice(4, 8);
    const tip = qmul([], base, local.slice(8, 12));
    expect(world[2]).toEqual(tip);
    const down = [0, -1, 0];
    const inward = side === 'L' ? -1 : 1;
    expect(qrot([], base, down)[0] * inward).toBeGreaterThan(0.9);
    expect(qrot([], tip, down)[1]).toBeGreaterThan(0.85);
    expect(qrot([], local.slice(12), down)[2]).toBeLessThan(-0.85);
  }
});
