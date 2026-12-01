import { expect, test } from 'vitest';
import { createHash } from 'node:crypto';
import { dAcos, dAsin, dAtan, dAtan2, dCos, dExp, dHypot, dLog, dPow, dSin, dTan } from '../../src/core/deterministicMath';

// Accuracy against the host libm (itself within about 1 ulp), and a pinned digest of the outputs: the digest must be the
// same on macOS arm64 and Linux x64 (the remote runners), which is the point of the module.
const view = new DataView(new ArrayBuffer(8));
const ordered = (x: number): bigint => {
  view.setFloat64(0, x);
  const i = view.getBigInt64(0);
  return i < 0n ? -(i & 0x7fffffffffffffffn) : i;
};
const ulps = (a: number, b: number): number => Number(ordered(a) > ordered(b) ? ordered(a) - ordered(b) : ordered(b) - ordered(a));

let seed = 7;
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const N = 200_000;
const angles = Array.from({ length: N }, () => (random() - 0.5) * 2000);
const units = Array.from({ length: N }, () => (random() - 0.5) * 2);
const positives = Array.from({ length: N }, () => random() ** 2 * 1000 + 1e-6);

const cases: [string, (i: number) => number, (i: number) => number, number][] = [
  ['sin', i => dSin(angles[i]), i => Math.sin(angles[i]), 2],
  ['cos', i => dCos(angles[i]), i => Math.cos(angles[i]), 2],
  ['tan', i => dTan(angles[i] / 1000), i => Math.tan(angles[i] / 1000), 3],
  ['atan', i => dAtan(angles[i] / 50), i => Math.atan(angles[i] / 50), 2],
  ['atan2', i => dAtan2(angles[i], angles[(i + 1) % N]), i => Math.atan2(angles[i], angles[(i + 1) % N]), 2],
  ['asin', i => dAsin(units[i]), i => Math.asin(units[i]), 3],
  ['acos', i => dAcos(units[i]), i => Math.acos(units[i]), 3],
  ['exp', i => dExp(angles[i] / 3), i => Math.exp(angles[i] / 3), 2],
  ['log', i => dLog(positives[i]), i => Math.log(positives[i]), 2],
  ['pow', i => dPow(positives[i], units[i] * 3), i => Math.pow(positives[i], units[i] * 3), 40],
];

test('deterministic math stays within a few ulp of the host libm', () => {
  for (const [name, ours, host, limit] of cases) {
    let worst = 0;
    for (let i = 0; i < N; i++) worst = Math.max(worst, ulps(ours(i), host(i)));
    if (process.env.MATH_ULPS) console.log(name, worst);
    expect({ name, worst: worst <= limit }).toEqual({ name, worst: true });
  }
  expect(dHypot(3, 4)).toBe(5);
  expect(dPow(-2, 3)).toBe(-8);
  expect(dPow(2, -2)).toBe(0.25);
  expect(dPow(16, 0.25)).toBe(2);
  expect([dSin(0), dCos(0), dAtan2(0, -1), dAcos(-1), dAsin(1), dExp(0), dLog(1)]).toEqual([0, 1, Math.PI, Math.PI, Math.PI / 2, 1, 0]);
  expect([dExp(1000), dExp(-1000), dLog(0), dLog(-1)]).toEqual([Infinity, 0, -Infinity, NaN]);
});

test('deterministic math gives the same bits on every platform (pinned digest)', () => {
  const out = new Float64Array(N * cases.length);
  cases.forEach(([, ours], c) => {
    for (let i = 0; i < N; i++) out[c * N + i] = ours(i);
  });
  expect(createHash('sha256').update(Buffer.from(out.buffer)).digest('hex').slice(0, 16)).toBe('1e44244803512f0d');
});
