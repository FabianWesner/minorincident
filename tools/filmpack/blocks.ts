// Pictures in the formats a graphics card reads packed, made from plain pixels while loading: no program and no second set of files is needed, and the
// download stays a small webp. Every function takes RGBA bytes whose width and height are multiples of 4 (or the small copies of such) and gives back the blocks.
//   bc7   16 bytes a block, colour and transparency: one line of 16 steps through each block, 7 to 8 bits a channel, so smooth skin stays smooth
//   bc1    8 bytes a block, colour of light bodies
//   bc5   16 bytes a block, two channels: slopes of a normal map
//   etc2   8 bytes a block, colour on phones (the part of it that is as old as ETC1)

// Everything stands inside one function that uses nothing from outside, so that a worker can be made from its text (pictures.ts).

type Bytes = Uint8Array | Uint8ClampedArray;
export type Kind = 'colour' | 'slopes' | 'surface';
export type Format = 'bc7' | 'bc1' | 'bc5' | 'etc2';
export type Pixels = { data: Uint8ClampedArray; width: number; height: number };
export type Level = { data: Uint8Array; width: number; height: number };
/** `format`: none keeps plain pixels. `edge`: a whole sheet with transparent parts, made this wide. */
export type Order = { image: ImageBitmap; kind: Kind; format?: Format; edge?: number };
/** `small`: about 200 pixels of the colour, plain, for whoever asks what colour a place has. */
export type Made = { levels: Level[]; plain?: Pixels; small?: Pixels };

export function encoder() {
  /** Bytes of all blocks of a picture. */
  const room = (w: number, h: number, size: number) => new Uint8Array(Math.ceil(w / 4) * Math.ceil(h / 4) * size);
  /** Reads the 16 pixels of a block, four channels each; beyond the edge the last row and column repeat. */
  function block(from: Bytes, w: number, h: number, x: number, y: number, to: Float32Array) {
    for (let i = 0; i < 16; i++) {
      const at = (Math.min(y + (i >> 2), h - 1) * w + Math.min(x + (i & 3), w - 1)) * 4;
      for (let k = 0; k < 4; k++) to[i * 4 + k] = from[at + k];
    }
  }
  const mean = new Float32Array(4), spread = new Float32Array(16), way = new Float32Array(4), next = new Float32Array(4);
  /** The longest way through the colours of a block, from `a` to `b`. */
  function line(p: Float32Array, a: Float32Array, b: Float32Array) {
    mean.fill(0);
    spread.fill(0);
    for (let i = 0; i < 64; i++) mean[i & 3] += p[i] / 16;
    for (let i = 0; i < 64; i += 4)
      for (let j = 0; j < 4; j++) {
        const d = p[i + j] - mean[j];
        for (let k = j; k < 4; k++) spread[j * 4 + k] += d * (p[i + k] - mean[k]);
      }
    let widest = 0;
    for (let j = 0; j < 4; j++) {
      for (let k = 0; k < j; k++) spread[j * 4 + k] = spread[k * 4 + j];
      if (spread[j * 5] > spread[widest * 5]) widest = j;
    }
    for (let k = 0; k < 4; k++) way[k] = spread[widest * 4 + k];
    for (let pass = 0; pass < 5; pass++) {
      let long = 0;
      for (let j = 0; j < 4; j++) {
        next[j] = spread[j * 4] * way[0] + spread[j * 4 + 1] * way[1] + spread[j * 4 + 2] * way[2] + spread[j * 4 + 3] * way[3];
        long += next[j] * next[j];
      }
      long = Math.sqrt(long) || 1;
      for (let k = 0; k < 4; k++) way[k] = next[k] / long;
    }
    let low = Infinity, high = -Infinity;
    for (let i = 0; i < 64; i += 4) {
      let t = 0;
      for (let k = 0; k < 4; k++) t += (p[i + k] - mean[k]) * way[k];
      low = Math.min(low, t);
      high = Math.max(high, t);
    }
    for (let k = 0; k < 4; k++) {
      a[k] = mean[k] + way[k] * low;
      b[k] = mean[k] + way[k] * high;
    }
  }
  /** Better ends for the steps that the pixels have chosen (0 to 1 between the ends); false if all chose the same. */
  function pull(p: Float32Array, steps: Float32Array, a: Float32Array, b: Float32Array) {
    let ss = 0, st = 0, tt = 0;
    for (const t of steps) {
      ss += (1 - t) * (1 - t);
      st += (1 - t) * t;
      tt += t * t;
    }
    const det = ss * tt - st * st;
    if (det < 1e-6) return false;
    for (let k = 0; k < 4; k++) {
      let u = 0, v = 0;
      for (let i = 0; i < 16; i++) {
        u += (1 - steps[i]) * p[i * 4 + k];
        v += steps[i] * p[i * 4 + k];
      }
      a[k] = Math.max(0, Math.min(255, (u * tt - v * st) / det));
      b[k] = Math.max(0, Math.min(255, (v * ss - u * st) / det));
    }
    return true;
  }

  const steps16 = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64];
  /** The step nearest to a place between 0 and 64. */
  const nearest = Uint8Array.from({ length: 65 }, (_, v) => steps16.reduce((best, s, k) => (Math.abs(s - v) < Math.abs(steps16[best] - v) ? k : best), 0));
  /** An end in seven bits a channel and one that all its channels share: [r, g, b, a, shared]. */
  function round(c: Float32Array, to: Int32Array) {
    let least = Infinity;
    for (let bit = 0; bit < 2; bit++) {
      let error = 0;
      for (let k = 0; k < 4; k++) error += (Math.max(0, Math.min(127, Math.round((c[k] - bit) / 2))) * 2 + bit - c[k]) ** 2;
      if (error >= least) continue;
      least = error;
      for (let k = 0; k < 4; k++) to[k] = Math.max(0, Math.min(127, Math.round((c[k] - bit) / 2)));
      to[4] = bit;
    }
  }
  function bc7(from: Bytes, w: number, h: number) {
    const out = room(w, h, 16), p = new Float32Array(64), a = new Float32Array(4), b = new Float32Array(4), steps = new Float32Array(16), s = new Int32Array(5), e = new Int32Array(5);
    let start = new Int32Array(5), end = new Int32Array(5), pick = new Uint8Array(16), best = new Uint8Array(16);
    const low = new Int32Array(4), high = new Int32Array(4), delta = new Int32Array(4);
    /** Chooses the step of each pixel; returns the error. */
    const fit = () => {
      let error = 0, long = 0;
      for (let k = 0; k < 4; k++) {
        low[k] = s[k] * 2 + s[4];
        high[k] = e[k] * 2 + e[4];
        delta[k] = high[k] - low[k];
        long += delta[k] ** 2;
      }
      for (let i = 0; i < 16; i++) {
        let t = 0;
        if (long) for (let k = 0; k < 4; k++) t += ((p[i * 4 + k] - low[k]) * delta[k]) / long;
        pick[i] = nearest[Math.max(0, Math.min(64, Math.round(t * 64)))];
        steps[i] = steps16[pick[i]] / 64;
        for (let k = 0; k < 4; k++) error += (low[k] * (1 - steps[i]) + high[k] * steps[i] - p[i * 4 + k]) ** 2;
      }
      return error;
    };
    for (let y = 0, n = 0; y < h; y += 4)
      for (let x = 0; x < w; x += 4, n += 16) {
        block(from, w, h, x, y, p);
        // A flat block has zero covariance. Both ends are the pixel and all indices are zero.
        let same = 4;
        while (same < 64 && p[same] === p[same & 3]) same++;
        if (same === 64) {
          round(p, start);
          end.set(start);
          best.fill(0);
        } else {
          line(p, a, b);
          let least = Infinity;
          for (let pass = 0; pass < 3; pass++) {
            round(a, s);
            round(b, e);
            const error = fit();
            if (error >= least) break;
            least = error;
            start.set(s);
            end.set(e);
            [best, pick] = [pick, best];
            if (error < 8 || !pull(p, steps, a, b)) break;
          }
          // The first pixel has one bit less, so it must lie in the lower half: else the ends change places.
          if (best[0] > 7) {
            [start, end] = [end, start];
            for (let i = 0; i < 16; i++) best[i] = 15 - best[i];
          }
        }
        // Mode 6. Write whole fields instead of branching on each of the 128 bits.
        let bits = 64, used = 7, at = n;
        for (let k = 0; k < 4; k++) {
          bits |= (start[k] | (end[k] << 7)) << used;
          used += 14;
          while (used >= 8) {
            out[at++] = bits;
            bits >>>= 8;
            used -= 8;
          }
        }
        out[n + 7] = bits | (start[4] << 7);
        out[n + 8] = end[4] | (best[0] << 1) | (best[1] << 4);
        for (let i = 2; i < 16; i += 2) out[n + 8 + i / 2] = best[i] | (best[i + 1] << 4);
      }
    return out;
  }

  const short = (c: Float32Array) => (Math.round((c[0] * 31) / 255) << 11) | (Math.round((c[1] * 63) / 255) << 5) | Math.round((c[2] * 31) / 255);
  const wide = (v: number) => [((v >> 11) * 255) / 31, (((v >> 5) & 63) * 255) / 63, ((v & 31) * 255) / 31];
  /** Two ends of 16 bits and four steps. */
  function bc1(from: Bytes, w: number, h: number) {
    const out = room(w, h, 8), p = new Float32Array(64), a = new Float32Array(4), b = new Float32Array(4), steps = new Float32Array(16);
    for (let y = 0, n = 0; y < h; y += 4)
      for (let x = 0; x < w; x += 4, n += 8) {
        block(from, w, h, x, y, p);
        line(p, a, b);
        let least = Infinity;
        for (let pass = 0; pass < 3; pass++) {
          // The larger number first, else the card reads three steps and black.
          const high = Math.max(short(a), short(b)), low = Math.min(short(a), short(b)), s = wide(high), d = wide(low).map((v, k) => v - s[k]), long = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
          let error = 0, bits = 0;
          for (let i = 15; i >= 0; i--) {
            const o = i * 4, t = long ? Math.max(0, Math.min(3, Math.round((((p[o] - s[0]) * d[0] + (p[o + 1] - s[1]) * d[1] + (p[o + 2] - s[2]) * d[2]) / long) * 3))) : 0;
            steps[i] = t / 3;
            for (let k = 0; k < 3; k++) error += (s[k] + d[k] * steps[i] - p[o + k]) ** 2;
            bits = (bits << 2) | [0, 2, 3, 1][t];
          }
          if (error >= least) break;
          least = error;
          out.set([high & 255, high >> 8, low & 255, low >> 8, bits & 255, (bits >> 8) & 255, (bits >> 16) & 255, bits >>> 24], n);
          if (!pull(p, steps, a, b)) break;
        }
      }
    return out;
  }

  /** Red and green, each as 8 steps between the lowest and highest value of the block. */
  function bc5(from: Bytes, w: number, h: number) {
    const out = room(w, h, 16), v = new Uint8Array(16);
    for (let y = 0, n = 0; y < h; y += 4)
      for (let x = 0; x < w; x += 4)
        for (let c = 0; c < 2; c++, n += 8) {
          let low = 255, high = 0;
          for (let i = 0; i < 16; i++) {
            v[i] = from[(Math.min(y + (i >> 2), h - 1) * w + Math.min(x + (i & 3), w - 1)) * 4 + c];
            low = Math.min(low, v[i]);
            high = Math.max(high, v[i]);
          }
          out[n] = high;
          out[n + 1] = low;
          if (high === low) continue;
          for (let i = 0, at = (n + 2) * 8; i < 16; i++) {
            const t = Math.round(((high - v[i]) * 7) / (high - low)), code = t === 0 ? 0 : t === 7 ? 1 : t + 1;
            for (let k = 0; k < 3; k++, at++) if ((code >> k) & 1) out[at >> 3] |= 1 << (at & 7);
          }
        }
    return out;
  }

  const shades = [[2, 8], [5, 17], [9, 29], [13, 42], [18, 60], [24, 80], [33, 106], [47, 183]];
  const limit = (x: number) => (x < 0 ? 0 : x > 255 ? 255 : x);
  /** The best table of shades for one half of a block round the colour `base`, and the shade of each pixel as two rows of bits. */
  function shade(p: Float32Array, inside: (i: number) => boolean, base: number[]) {
    let best = { error: Infinity, table: 0, high: 0, low: 0 };
    for (let table = 0; table < 8 && best.error > 0; table++) {
      let error = 0, high = 0, low = 0;
      for (let i = 0; i < 16 && error < best.error; i++) {
        if (!inside(i)) continue;
        let least = Infinity, pick = 0;
        for (let k = 0; k < 4; k++) {
          const add = (k & 2 ? -1 : 1) * shades[table][k & 1], d = (limit(base[0] + add) - p[i * 4]) ** 2 + (limit(base[1] + add) - p[i * 4 + 1]) ** 2 + (limit(base[2] + add) - p[i * 4 + 2]) ** 2;
          if (d < least) {
            least = d;
            pick = k;
          }
        }
        error += least;
        // Pixels are counted down the columns.
        const bit = (i & 3) * 4 + (i >> 2);
        high |= (pick >> 1) << bit;
        low |= (pick & 1) << bit;
      }
      if (error < best.error) best = { error, table, high, low };
    }
    return best;
  }
  /** Two halves a block, side by side or above each other, each one colour that is made lighter or darker. */
  function etc2(from: Bytes, w: number, h: number) {
    const out = room(w, h, 8), p = new Float32Array(64);
    for (let y = 0, n = 0; y < h; y += 4)
      for (let x = 0; x < w; x += 4, n += 8) {
        block(from, w, h, x, y, p);
        let least = Infinity;
        for (let flip = 0; flip < 2; flip++) {
          const half = (i: number) => (flip ? i >> 3 : (i & 3) >> 1), middle = [[0, 0, 0], [0, 0, 0]];
          for (let i = 0; i < 16; i++) for (let k = 0; k < 3; k++) middle[half(i)][k] += p[i * 4 + k] / 8;
          // Close to each other the halves get five bits a channel, else four.
          const five = middle.map(m => m.map(c => Math.round((c * 31) / 255))), step = five[1].map((c, k) => c - five[0][k]), near = step.every(s => s >= -4 && s <= 3);
          const code = near ? five : middle.map(m => m.map(c => Math.round((c * 15) / 255))), base = code.map(m => m.map(c => (near ? (c << 3) | (c >> 2) : c * 17)));
          const [one, two] = [0, 1].map(s => shade(p, i => half(i) === s, base[s]));
          if (one.error + two.error >= least) continue;
          least = one.error + two.error;
          for (let k = 0; k < 3; k++) out[n + k] = near ? (code[0][k] << 3) | (step[k] & 7) : (code[0][k] << 4) | code[1][k];
          const high = one.high | two.high, low = one.low | two.low;
          out.set([(one.table << 5) | (two.table << 2) | (near ? 2 : 0) | flip, high >> 8, high & 255, low >> 8, low & 255], n + 3);
        }
      }
    return out;
  }

  const light = Float32Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  const dark = Uint8Array.from({ length: 4097 }, (_, k) => Math.round((k / 4096 <= 0.0031308 ? (k / 4096) * 12.92 : 1.055 * (k / 4096) ** (1 / 2.4) - 0.055) * 255));
  /** The next smaller picture. Colours are averaged as light, everything else as numbers. */
  function smaller(from: Bytes, w: number, h: number, colour: boolean) {
    const width = Math.max(1, w >> 1), height = Math.max(1, h >> 1), data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const right = Math.min(x * 2 + 1, w - 1), y0 = Math.min(y * 2, h - 1) * w, y1 = Math.min(y * 2 + 1, h - 1) * w, o = (y * width + x) * 4;
        for (let k = 0; k < 4; k++) {
          const a = from[(y0 + x * 2) * 4 + k], b = from[(y0 + right) * 4 + k], c = from[(y1 + x * 2) * 4 + k], d = from[(y1 + right) * 4 + k];
          // Dark colours need more steps than a table of 4096 has; there the plain mean is as good.
          data[o + k] = colour && k < 3 && a + b + c + d > 80 ? dark[Math.round((light[a] + light[b] + light[c] + light[d]) * 1024)] : (a + b + c + d + 2) >> 2;
        }
      }
    return { data, width, height };
  }
  /** Pixels of a picture with transparent parts. A canvas forgets the colour there, and solid strands of hair read it. */
  function clear(image: ImageBitmap, edge: number, colour: boolean): Pixels {
    const { width, height } = image, gl = new OffscreenCanvas(1, 1).getContext('webgl2')!, data = new Uint8Array(width * height * 4);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D), 0);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    let p: Pixels = { data: new Uint8ClampedArray(data.buffer), width, height };
    while (p.width > edge) p = smaller(p.data, p.width, p.height, colour);
    return p;
  }
  /** Pixels of a picture. `pack.ts` lays the channels of numbers below each other in one grey picture, because webp stores colour at half the size. */
  function pixels(image: ImageBitmap, kind: Kind): Pixels {
    const n = { colour: 1, slopes: 2, surface: 3 }[kind], width = image.width, height = image.height / n, g = new OffscreenCanvas(width, image.height).getContext('2d', { willReadFrequently: true })!;
    g.drawImage(image, 0, 0);
    const { data } = g.getImageData(0, 0, width, image.height);
    if (n === 1) return { data, width, height };
    const out = new Uint8ClampedArray(width * height * 4).fill(255);
    for (let c = 0; c < n; c++) for (let i = 0; i < width * height; i++) out[i * 4 + c] = data[(c * width * height + i) * 4];
    return { data: out, width, height };
  }
  const formats = { bc7, bc1, bc5, etc2 };
  /** From the picture in a file to what the graphics card gets. */
  function make({ image, kind, format, edge }: Order): Made {
    const first = edge ? clear(image, edge, kind === 'colour') : pixels(image, kind), levels: Level[] = [];
    let small: Pixels | undefined;
    for (let p = first; ; p = smaller(p.data, p.width, p.height, kind === 'colour')) {
      if (format) levels.push({ data: formats[format](p.data, p.width, p.height), width: p.width, height: p.height });
      if (kind === 'colour' && p.width >= 192) small = p;
      if (p.width === 1 && p.height === 1) break;
    }
    image.close();
    return { levels, plain: format ? undefined : first, small };
  }
  return { ...formats, smaller, make };
}
export const { bc7, bc1, bc5, etc2, smaller, make } = encoder();
