// The height of the street under the figures: asked for once, and handed to the worker in tiles.
const fine = 10, wide = 32;
/** Metres along a tile. */
const span = wide / fine;
/** A height every ten centimetres, asked for once; straight in between. A cell with four equal corners, as nearly all of a street, answers with one look. */
export function remembered(ask: (x: number, z: number) => number) {
  const side = 1024, own = new Float64Array(side * side).fill(NaN), cell = new Float64Array(side * side).fill(NaN), high = new Float32Array(side * side), even = new Uint8Array(side * side);
  const place = (i: number, j: number) => (i & (side - 1)) * side + (j & (side - 1));
  const at = (i: number, j: number) => {
    const n = place(i, j), key = i * 1e6 + j;
    if (own[n] !== key) (own[n] = key), (high[n] = ask(i / fine, j / fine)), (cell[n] = NaN);
    return high[n];
  };
  const land = (x: number, z: number) => {
    const i = Math.floor(x * fine), j = Math.floor(z * fine), n = place(i, j), key = i * 1e6 + j;
    if (cell[n] !== key) {
      const a = at(i, j);
      even[n] = +(a === at(i, j + 1) && a === at(i + 1, j) && a === at(i + 1, j + 1));
      cell[n] = key;
    }
    if (even[n]) return high[n];
    const u = x * fine - i, v = z * fine - j;
    return (at(i, j) * (1 - v) + at(i, j + 1) * v) * (1 - u) + (at(i + 1, j) * (1 - v) + at(i + 1, j + 1) * v) * u;
  };
  return Object.assign(land, { at });
}
export type Tile = { i: number; j: number; high: Float32Array };
const key = (i: number, j: number) => i * 1e5 + j;
/** On the page: which tiles the worker has, and those it needs next. */
export class Tiles {
  private readonly sent = new Set<number>();
  private readonly near = new Map<number, number>();
  constructor(private readonly at: (i: number, j: number) => number) {}
  /** Everything within a tile's length of somebody, before he moves there. */
  around(id: number, x: number, z: number, out: Tile[]) {
    const i = Math.floor(x / span), j = Math.floor(z / span), k = key(i, j);
    if (this.near.get(id) === k) return;
    this.near.set(id, k);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
      if (this.sent.has(key(a, b))) continue;
      this.sent.add(key(a, b));
      const high = new Float32Array(wide * wide);
      for (let u = 0; u < wide; u++) for (let v = 0; v < wide; v++) high[u * wide + v] = this.at(a * wide + u, b * wide + v);
      out.push({ i: a, j: b, high });
    }
  }
}
/** In the worker: the same heights from the tiles. */
export class Land {
  private readonly tiles = new Map<number, Float32Array>();
  /** How often a height was asked for that had not come. */
  missed = 0;
  private bad = false;
  private readonly fresh = () => remembered((x, z) => this.ask(Math.round(x * fine), Math.round(z * fine)));
  private known = this.fresh();
  private ask(i: number, j: number) {
    const t = this.tiles.get(key(Math.floor(i / wide), Math.floor(j / wide)));
    if (!t) return this.missed++, (this.bad = true), 0;
    return t[(i & (wide - 1)) * wide + (j & (wide - 1))];
  }
  add(tiles: Tile[]) {
    for (const t of tiles) this.tiles.set(key(t.i, t.j), t.high);
    // What was guessed is not remembered.
    if (this.bad && tiles.length) (this.known = this.fresh()), (this.bad = false);
  }
  at = (x: number, z: number) => this.known(x, z);
}
