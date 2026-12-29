import { expect, test } from 'vitest';
import { parcelGrip } from '../../src/levels/L1/views/parcelGrip';

const courier = { x: 0, y: 0.7, z: 0, yaw: 0 };
test.each([true, false])('both hands stay on opposite sides across the transfer, giving %s', giving => {
  for (const [x, z] of [[0, -1], [1, 0], [-1, 0], [0.6, 0.8]]) {
    const partner = { ...courier, x, z };
    for (const age of [-6, 0, 6]) {
      const { box, bracedWrists } = parcelGrip(courier, partner, undefined, age, giving)!;
      expect(box.grip).toBe(1);
      expect(bracedWrists.weight).toBe(1);
      for (const [sign, hand] of [[-1, bracedWrists.L], [1, bracedWrists.R]] as const) {
        const offset = hand.clone().sub(box.centre);
        expect(sign * (offset.x * z - offset.z * x)).toBeGreaterThan(0.158);
        expect(Math.abs(offset.y)).toBeLessThan(0.1175);
      }
    }
    expect(parcelGrip(courier, partner, undefined, -30, giving)).toBeUndefined();
    expect(parcelGrip(courier, partner, undefined, 40, giving)).toBeUndefined();
  }
});
