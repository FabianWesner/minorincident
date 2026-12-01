/*
 * Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.
 * Developed at SunPro, a Sun Microsystems, Inc. business.
 * Permission to use, copy, modify, and distribute this software is freely
 * granted, provided that this notice is preserved.
 * Polynomials adapted from openlibm src/s_atan.c, src/e_atan2.c, src/k_sin.c, src/k_cos.c, src/e_exp.c and src/e_log.c.
 */
/**
 * Platform-identical transcendental math for everything that feeds the simulation (sim, levels, core, data, content,
 * physics setup, bots). V8 hands Math.sin/cos/tan/atan/atan2/asin/acos/exp/log/pow (and `**` with exponents other than
 * 2) to the host libm, so macOS arm64 and Linux x64 return different last bits and the fingerprints diverge. These
 * functions use only +, -, *, /, sqrt and exact bit manipulation, which IEEE-754 rounds identically on every host.
 * ESLint (`determinism/no-host-math`) bans the host functions in those folders.
 *
 * Accuracy (measured against the host libm over 2e5 random arguments per function, tests/engine/deterministic-math.test.ts):
 *   dSin, dCos      <= 1 ulp for |a| <= 1e3 (two-part Cody-Waite reduction; |a| > 1e6 is reduced with % first)
 *   dAtan, dAtan2   <= 1 ulp
 *   dTan            <= 2 ulp (dSin / dCos)
 *   dAsin, dAcos    <= 2 ulp (dAtan2 with sqrt((1 - v)(1 + v)))
 *   dExp, dLog      <= 1 ulp (fdlibm)
 *   dPow            integer exponents: repeated squaring (exact for small integers); 0.5: sqrt; otherwise
 *                   dExp(y * dLog(x)), relative error about |y ln x| * 2^-53 plus 2 ulp (26 ulp at |y ln x| = 21)
 *   dHypot, dHypot3 sqrt of the sum of squares (correctly rounded operations; no overflow guard, simulation scale)
 */
const atanHi = [0.4636476090008061, 0.7853981633974483, 0.982793723247329, 1.5707963267948966];
const atanLo = [2.2698777452961687e-17, 3.061616997868383e-17, 1.3903311031230998e-17, 6.123233995736766e-17];
const atanCoefficients = [
  0.3333333333333293, -0.19999999999876483, 0.14285714272503466, -0.11111110405462356, 0.09090887133436507, -0.0769187620504483,
  0.06661073137387531, -0.058335701337905735, 0.049768779946159324, -0.036531572744216916, 0.016285820115365782,
];
function atanPositive(value: number): number {
  let x = value,
    id = -1;
  if (x >= 7.378697629483821e19) return atanHi[3] + atanLo[3];
  if (x >= 0.4375) {
    if (x < 1.1875) {
      if (x < 0.6875) {
        id = 0;
        x = (2 * x - 1) / (2 + x);
      } else {
        id = 1;
        x = (x - 1) / (x + 1);
      }
    } else if (x < 2.4375) {
      id = 2;
      x = (x - 1.5) / (1 + 1.5 * x);
    } else {
      id = 3;
      x = -1 / x;
    }
  }
  const a = atanCoefficients,
    z = x * x,
    w = z * z;
  const s1 = z * (a[0] + w * (a[2] + w * (a[4] + w * (a[6] + w * (a[8] + w * a[10])))));
  const s2 = w * (a[1] + w * (a[3] + w * (a[5] + w * (a[7] + w * a[9]))));
  return id < 0 ? x - x * (s1 + s2) : atanHi[id] - (x * (s1 + s2) - atanLo[id] - x);
}
export function dAtan(x: number): number {
  if (Number.isNaN(x) || x === 0) return x;
  return x < 0 ? -atanPositive(-x) : atanPositive(x);
}
export function dAtan2(y: number, x: number): number {
  if (Number.isNaN(x) || Number.isNaN(y)) return NaN;
  if (y === 0) return x < 0 || Object.is(x, -0) ? (Object.is(y, -0) ? -Math.PI : Math.PI) : y;
  if (x === 0) return y < 0 ? -Math.PI / 2 : Math.PI / 2;
  const ax = Math.abs(x),
    ay = Math.abs(y);
  const z = atanPositive(ax === Infinity && ay === Infinity ? 1 : ay / ax);
  if (x > 0) return y < 0 ? -z : z;
  return y < 0 ? z - 1.2246467991473532e-16 - Math.PI : Math.PI - (z - 1.2246467991473532e-16);
}

const sineCoefficients = [
  -0.16666666666666632, 0.00833333333332249, -0.0001984126982985795, 2.7557313707070068e-6, -2.5050760253406863e-8, 1.58969099521155e-10,
];
const cosineCoefficients = [
  0.0416666666666666, -0.001388888888887411, 2.480158728947673e-5, -2.7557314351390663e-7, 2.087572321298175e-9, -1.1359647557788195e-11,
];
function sineKernel(x: number, y: number): number {
  const a = sineCoefficients,
    z = x * x,
    w = z * z;
  const r = a[1] + z * (a[2] + z * a[3]) + z * w * (a[4] + z * a[5]),
    v = z * x;
  return y === 0 ? x + v * (a[0] + z * r) : x - (z * (0.5 * y - v * r) - y - v * a[0]);
}
function cosineKernel(x: number, y: number): number {
  const a = cosineCoefficients,
    z = x * x,
    w = z * z;
  const r = z * (a[0] + z * (a[1] + z * a[2])) + w * w * (a[3] + z * (a[4] + z * a[5]));
  const half = 0.5 * z,
    result = 1 - half;
  return result + (1 - result - half + (z * r - x * y));
}
/** Simulation angles use split pi/2 reduction and the openlibm k_sin/k_cos polynomials. */
function trig(angle: number, cosine: boolean): number {
  if (!Number.isFinite(angle)) return NaN;
  if (angle === 0) return cosine ? 1 : angle;
  // Simulation angles are bounded; reduce extreme external inputs before the split subtraction.
  if (Math.abs(angle) > 1e6) angle %= 2 * Math.PI;
  const n = Math.round(angle * 0.6366197723675814);
  const r = angle - n * 1.5707963267341256,
    tail = n * 6.077100506506192e-11;
  const x = r - tail,
    y = r - x - tail;
  const quadrant = (((n + (cosine ? 1 : 0)) % 4) + 4) % 4;
  return quadrant === 0 ? sineKernel(x, y) : quadrant === 1 ? cosineKernel(x, y) : quadrant === 2 ? -sineKernel(x, y) : -cosineKernel(x, y);
}
export function dSin(angle: number): number {
  return trig(angle, false);
}
export function dCos(angle: number): number {
  return trig(angle, true);
}
export function dTan(angle: number): number {
  return trig(angle, false) / trig(angle, true);
}
export function dAsin(v: number): number {
  if (!(Math.abs(v) <= 1)) return NaN;
  return dAtan2(v, Math.sqrt((1 - v) * (1 + v)));
}
export function dAcos(v: number): number {
  if (!(Math.abs(v) <= 1)) return NaN;
  return dAtan2(Math.sqrt((1 - v) * (1 + v)), v);
}

export function dHypot(x: number, z: number): number {
  return Math.sqrt(x * x + z * z);
}
export function dHypot3(x: number, y: number, z: number): number {
  return Math.sqrt(x * x + y * y + z * z);
}

// Exact access to the IEEE-754 words (both supported hosts are little-endian; DataView makes the order explicit).
const bits = new DataView(new ArrayBuffer(8));
const highWord = (x: number): number => (bits.setFloat64(0, x), bits.getInt32(0));
const withHighWord = (x: number, high: number): number => (bits.setFloat64(0, x), bits.setInt32(0, high), bits.getFloat64(0));
/** 2^k for -1022 <= k <= 1023, exact. */
const twoTo = (k: number): number => (bits.setInt32(0, (k + 1023) << 20), bits.setInt32(4, 0), bits.getFloat64(0));

const ln2Hi = 6.9314718036912382e-1,
  ln2Lo = 1.9082149292705877e-10,
  invLn2 = 1.4426950408889634;
const expP = [1.6666666666666602e-1, -2.7777777777015593e-3, 6.613756321437934e-5, -1.6533902205465252e-6, 4.1381367970572385e-8];
export function dExp(value: number): number {
  if (Number.isNaN(value)) return NaN;
  if (value > 709.782712893384) return Infinity;
  if (value < -745.1332191019411) return 0;
  let x = value,
    hi = 0,
    lo = 0,
    k = 0;
  const ax = Math.abs(x);
  if (ax > 0.5 * ln2Hi) {
    if (ax < 1.5 * ln2Hi) {
      k = x < 0 ? -1 : 1;
      hi = x - k * ln2Hi;
      lo = k * ln2Lo;
    } else {
      k = Math.trunc(invLn2 * x + (x < 0 ? -0.5 : 0.5));
      hi = x - k * ln2Hi;
      lo = k * ln2Lo;
    }
    x = hi - lo;
  } else if (ax < 3.725290298461914e-9) return 1 + x;
  const t = x * x;
  const c = x - t * (expP[0] + t * (expP[1] + t * (expP[2] + t * (expP[3] + t * expP[4]))));
  if (k === 0) return 1 - ((x * c) / (c - 2) - x);
  const y = 1 - (lo - (x * c) / (2 - c) - hi);
  if (k > 1023) return y * twoTo(1023) * twoTo(k - 1023);
  if (k < -1021) return y * twoTo(k + 1000) * twoTo(-1000);
  return y * twoTo(k);
}

const lg = [
  6.666666666666735e-1, 3.999999999940942e-1, 2.857142874366239e-1, 2.2222198432149784e-1, 1.818357216161805e-1, 1.5313837699209373e-1,
  1.4798198605116586e-1,
];
export function dLog(value: number): number {
  let x = value,
    hx = highWord(x),
    k = 0;
  if (Number.isNaN(x) || x < 0) return NaN;
  if (x === 0) return -Infinity;
  if (x === Infinity) return Infinity;
  if (hx < 0x00100000) {
    k -= 54;
    x *= 1.8014398509481984e16;
    hx = highWord(x);
  }
  k += (hx >> 20) - 1023;
  hx &= 0x000fffff;
  const i = (hx + 0x95f64) & 0x100000;
  x = withHighWord(x, hx | (i ^ 0x3ff00000));
  k += i >> 20;
  const f = x - 1;
  if ((0x000fffff & (2 + hx)) < 3) {
    if (f === 0) return k === 0 ? 0 : k * ln2Hi + k * ln2Lo;
    const r = f * f * (0.5 - 0.3333333333333333 * f);
    return k === 0 ? f - r : k * ln2Hi - (r - k * ln2Lo - f);
  }
  const s = f / (2 + f),
    z = s * s,
    w = z * z;
  const t1 = w * (lg[1] + w * (lg[3] + w * lg[5])),
    t2 = z * (lg[0] + w * (lg[2] + w * (lg[4] + w * lg[6])));
  const r = t2 + t1;
  if (((hx - 0x6147a) | (0x6b851 - hx)) > 0) {
    const hfsq = 0.5 * f * f;
    return k === 0 ? f - (hfsq - s * (hfsq + r)) : k * ln2Hi - (hfsq - (s * (hfsq + r) + k * ln2Lo) - f);
  }
  return k === 0 ? f - s * (f - r) : k * ln2Hi - (s * (f - r) - k * ln2Lo - f);
}

/** x^y. Integer exponents multiply (negative bases allowed); other exponents need x >= 0. */
export function dPow(x: number, y: number): number {
  if (Number.isNaN(x) || Number.isNaN(y)) return y === 0 ? 1 : NaN;
  if (Number.isInteger(y) && Math.abs(y) <= 64) {
    let result = 1,
      base = x,
      e = Math.abs(y);
    while (e > 0) {
      if (e & 1) result *= base;
      base *= base;
      e >>= 1;
    }
    return y < 0 ? 1 / result : result;
  }
  if (y === 0.5 && x >= 0) return Math.sqrt(x);
  if (x === 1) return 1;
  if (x === 0) return y > 0 ? 0 : Infinity;
  if (x < 0) return NaN;
  return dExp(y * dLog(x));
}

/** Signed shortest turn from `from` to `to`, in (-pi, pi]. */
export function dAngleDelta(from: number, to: number): number {
  const delta = (to - from) % (2 * Math.PI);
  return delta > Math.PI ? delta - 2 * Math.PI : delta < -Math.PI ? delta + 2 * Math.PI : delta;
}
