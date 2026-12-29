// PO 12-16 (cab dashboard): "Why are these not working?" The speedometer needle follows the readout over the 0-100 dial
// and the compass card turns with the heading (north-up world: +X east, -Z north, the minimap's convention).
import { expect, test } from 'vitest';
import { bearing, cardRotation, needleAngle, SpeedNeedle, speedRange } from '../../../src/levels/L9/views/gauges';

test('speed maps linearly onto the dial sweep and stops at both ends', () => {
  expect(needleAngle(0)).toBeCloseTo(0.72 * Math.PI);
  expect(needleAngle(speedRange)).toBeCloseTo(2.28 * Math.PI);
  expect(needleAngle(50)).toBeCloseTo(1.5 * Math.PI); // straight up at half scale
  expect(needleAngle(40) - needleAngle(20)).toBeCloseTo(needleAngle(60) - needleAngle(40));
  expect(needleAngle(-5)).toBe(needleAngle(0));
  expect(needleAngle(140)).toBe(needleAngle(speedRange));
});

test('yaw maps to a compass bearing and the card turns against it', () => {
  expect(bearing(0)).toBeCloseTo(90); // +X is east
  expect(bearing(Math.PI / 2)).toBeCloseTo(0); // -Z is north
  expect(bearing(Math.PI)).toBeCloseTo(270);
  expect(bearing(-Math.PI / 2)).toBeCloseTo(180);
  expect(bearing(2 * Math.PI + 0.1)).toBeCloseTo(bearing(0.1));
  // The lubber line sits at the top: the card label at the top after rotation is the heading.
  for (const yaw of [0, 0.4, Math.PI / 2, 2.5, -1.2]) {
    const north = -Math.PI / 2 + cardRotation(yaw); // N is drawn at the top of an unrotated card
    const atTop = (((-Math.PI / 2 - north) * 180) / Math.PI + 720) % 360;
    expect(atTop).toBeCloseTo(bearing(yaw), 6);
  }
  // A few degrees of steering visibly turn the card.
  expect(Math.abs(cardRotation(0.05) - cardRotation(0))).toBeGreaterThan(0.04);
});

test('the needle settles on the readout within half a second and shivers only with the engine', () => {
  const needle = new SpeedNeedle();
  let value = 0;
  for (let i = 0; i < 30; i++) value = needle.step(40, 1 / 60, i / 60, 0);
  expect(value).toBeGreaterThan(38);
  const still = new SpeedNeedle();
  still.value = 40;
  expect(still.step(40, 1 / 60, 1.234, 0)).toBe(40);
  expect(Math.abs(still.step(40, 1 / 60, 1.234, 1) - 40)).toBeLessThanOrEqual(0.6);
});
