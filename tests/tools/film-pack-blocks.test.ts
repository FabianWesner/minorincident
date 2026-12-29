import { expect, test } from 'vitest';
import { bc1, bc5, bc7, etc2, smaller } from '../../tools/filmpack/blocks';

const W = 64, H = 48;
/** Skin that gets darker, a sharp edge between two cloths, a flat corner and slow slopes: what a figure's pictures are made of. */
const picture = Uint8Array.from({ length: W * H * 4 }, (_, i) => {
  const p = i >> 2, x = p % W, y = Math.floor(p / W), c = i & 3;
  if (c === 3) return 255;
  if (x < 20) return [230 - y, 170 - y, 140 - y][c];
  if (x < 40) return (x + y) % 23 < 11 ? [168, 51, 61][c] : [42, 74, 72][c];
  return y < 20 ? [255, 180, 0][c] : [128 + 60 * Math.sin(x / 9), 128 + 60 * Math.cos(y / 7), 90][c];
});
/** The same with transparent tips, as hair has them: transparency and colour change in different places, so one line through a block fits less well. */
const tips = picture.map((v, i) => ((i & 3) === 3 && (i >> 2) % W >= 40 ? 6 * ((i >> 2) % W) - 220 : v));
const bits = (b: Uint8Array, at: number, n: number) => Array.from({ length: n }, (_, k) => ((b[(at + k) >> 3] >> ((at + k) & 7)) & 1) << k).reduce((a, v) => a + v, 0);
/** What a graphics card makes of a block of each kind: colour of pixel i. */
const cards = {
  bc7(b: Uint8Array, i: number) {
    expect(bits(b, 0, 7)).toBe(64);
    const weights = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64], w = weights[i ? bits(b, 65 + 3 + (i - 1) * 4, 4) : bits(b, 65, 3)];
    return [0, 1, 2, 3].map(k => ((64 - w) * (bits(b, 7 + k * 14, 7) * 2 + bits(b, 63, 1)) + w * (bits(b, 14 + k * 14, 7) * 2 + bits(b, 64, 1)) + 32) >> 6);
  },
  bc1(b: Uint8Array, i: number) {
    const ends = [b[0] | (b[1] << 8), b[2] | (b[3] << 8)], [s, e] = ends.map(v => [((v >> 11) * 255) / 31, (((v >> 5) & 63) * 255) / 63, ((v & 31) * 255) / 31]), t = [0, 1, 1 / 3, 2 / 3][bits(b, 32 + i * 2, 2)];
    if (ends[0] <= ends[1]) expect(t).toBe(0); // the card would read three steps and black
    return s.map((v, k) => v + (e[k] - v) * t);
  },
  bc5(b: Uint8Array, i: number) {
    return [0, 1].map(c => {
      const o = b.subarray(c * 8, c * 8 + 8), k = bits(o, 16 + i * 3, 3);
      return k === 0 ? o[0] : k === 1 ? o[1] : o[0] > o[1] ? ((8 - k) * o[0] + (k - 1) * o[1]) / 7 : NaN;
    });
  },
  etc2(b: Uint8Array, i: number) {
    const x = i & 3, y = i >> 2, near = b[3] & 2, s = b[3] & 1 ? y >> 1 : x >> 1, table = (b[3] >> (s ? 2 : 5)) & 7, bit = x * 4 + y, low = ((b[6] << 8) | b[7]) >> bit, high = ((b[4] << 8) | b[5]) >> bit;
    const add = [[2, 8], [5, 17], [9, 29], [13, 42], [18, 60], [24, 80], [33, 106], [47, 183]][table][low & 1] * (high & 1 ? -1 : 1);
    return [0, 1, 2].map(k => {
      const five = (b[k] >> 3) + (s ? ((b[k] & 7) ^ 4) - 4 : 0), four = s ? b[k] & 15 : b[k] >> 4;
      if (near) expect(five >= 0 && five < 32).toBe(true); // outside it would be another kind of block
      return Math.max(0, Math.min(255, (near ? (five << 3) | (five >> 2) : four * 17) + add));
    });
  },
};
function error(kind: keyof typeof cards, data: Uint8Array, bytes: number, channels: number, from: Uint8Array | Uint8ClampedArray = picture, w = W, h = H) {
  let sum = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const n = ((y >> 2) * Math.ceil(w / 4) + (x >> 2)) * bytes, got = cards[kind](data.subarray(n, n + bytes), (y & 3) * 4 + (x & 3));
    for (let c = 0; c < channels; c++) sum += (got[c] - from[(y * w + x) * 4 + c]) ** 2;
  }
  return Math.sqrt(sum / (w * h * channels));
}

test('a card reads back what was packed', () => {
  expect(error('bc7', bc7(picture, W, H), 16, 4)).toBeLessThan(1.5);
  expect(error('bc7', bc7(tips, W, H), 16, 4, tips)).toBeLessThan(2);
  expect(error('bc1', bc1(picture, W, H), 8, 3)).toBeLessThan(6);
  expect(error('bc5', bc5(picture, W, H), 16, 2)).toBeLessThan(3);
  expect(error('etc2', etc2(picture, W, H), 8, 3)).toBeLessThan(12);
});

test('smaller pictures down to one pixel fill whole blocks', () => {
  let p: { data: Uint8Array | Uint8ClampedArray; width: number; height: number } = { data: picture, width: W, height: H };
  while (p.width > 1 || p.height > 1) {
    p = smaller(p.data, p.width, p.height, true);
    const blocks = Math.ceil(p.width / 4) * Math.ceil(p.height / 4);
    expect([bc7(p.data, p.width, p.height).length, bc5(p.data, p.width, p.height).length, etc2(p.data, p.width, p.height).length]).toEqual([blocks * 16, blocks * 16, blocks * 8]);
  }
  expect(error('bc7', bc7(p.data, 1, 1), 16, 4, p.data, 1, 1)).toBeLessThan(1);
});
