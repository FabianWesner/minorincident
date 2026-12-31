// The height of the street under the figures: asked for once, and handed to the worker in tiles.
const fine = 10, wide = 32;
/** Metres along a tile. */
const span = wide / fine;
/** A height every ten centimetres, asked for once; straight in between. A cell with four equal corners, as nearly all of a street, answers with one look. */
type Edge = (i: number, j: number) => number;
export function remembered(ask: (x: number, z: number) => number, supplied?: Edge) {
  const side = 1024, own = new Float64Array(side * side).fill(NaN), cell = new Float64Array(side * side).fill(NaN), high = new Float32Array(side * side), even = new Uint8Array(side * side);
  const place = (i: number, j: number) => (i & (side - 1)) * side + (j & (side - 1));
  const at = (i: number, j: number) => {
    const n = place(i, j), key = i * 1e6 + j;
    if (own[n] !== key) { own[n] = key; high[n] = ask(i / fine, j / fine); cell[n] = NaN; }
    return high[n];
  };
  // Straight risers between two flat treads. A slope has an intermediate
  // height, so it keeps the ordinary interpolation. Sign records the axis.
  const edge: Edge = supplied ?? ((i, j) => {
    const a = at(i, j), b = at(i + 1, j + 1), height = Math.abs(a - b);
    if (height < 0.09 || height > 0.22) return 0;
    const c = at(i + 1, j), d = at(i, j + 1);
    const across = c === b && d === a;
    if (!across && !(c === a && d === b)) return 0;
    let lo = 0, hi = 1;
    for (let k = 0; k < 6; k++) {
      const t = (lo + hi) / 2;
      const y = Math.fround(ask((i + (across ? t : 0.5)) / fine, (j + (across ? 0.5 : t)) / fine));
      if (y === a) lo = t;
      else if (y === b) hi = t;
      else return 0;
    }
    return (across ? 1 : -1) * (lo + hi) / 2;
  });
  const land = (x: number, z: number) => {
    const i = Math.floor(x * fine), j = Math.floor(z * fine), n = place(i, j), key = i * 1e6 + j;
    if (cell[n] !== key) {
      const a = at(i, j);
      even[n] = +(a === at(i, j + 1) && a === at(i + 1, j) && a === at(i + 1, j + 1));
      cell[n] = key;
    }
    if (even[n]) return high[n];
    const u = x * fine - i, v = z * fine - j;
    const line = edge(i, j);
    if (line) return (line > 0 ? u : v) < Math.abs(line) ? at(i, j) : at(i + 1, j + 1);
    return (at(i, j) * (1 - v) + at(i, j + 1) * v) * (1 - u) + (at(i + 1, j) * (1 - v) + at(i + 1, j + 1) * v) * u;
  };
  return Object.assign(land, { at, edge });
}
export type Tile = { i: number; j: number; high: Float32Array; edges?: number[] };
const key = (i: number, j: number) => i * 1e5 + j;
/** On the page: which tiles the worker has, and those it needs next. */
export class Tiles {
  private readonly sent = new Set<number>();
  private readonly near = new Map<number, number>();
  constructor(private readonly land: ReturnType<typeof remembered>) {}
  /** Everything within a tile's length of somebody, before he moves there. */
  around(id: number, x: number, z: number, out: Tile[]) {
    const i = Math.floor(x / span), j = Math.floor(z / span), k = key(i, j);
    if (this.near.get(id) === k) return;
    this.near.set(id, k);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
      if (this.sent.has(key(a, b))) continue;
      this.sent.add(key(a, b));
      const high = new Float32Array(wide * wide);
      const tile: Tile = { i: a, j: b, high };
      for (let u = 0; u < wide; u++) for (let v = 0; v < wide; v++) high[u * wide + v] = this.land.at(a * wide + u, b * wide + v);
      for (let u = 0; u < wide; u++) for (let v = 0; v < wide; v++) {
        if (u < wide - 1 && v < wide - 1 && high[u * wide + v] === high[(u + 1) * wide + v + 1]) continue;
        const x = a * wide + u, z = b * wide + v;
        const line = this.land.edge(x, z);
        if (line) (tile.edges ??= []).push(key(x, z), line);
      }
      out.push(tile);
    }
  }
}
/** In the worker: the same heights from the tiles. */
export class Land {
  private readonly tiles = new Map<number, Float32Array>();
  /** How often a height was asked for that had not come. */
  missed = 0;
  private bad = false;
  private readonly edges = new Map<number, number>();
  private readonly fresh = () => remembered((x, z) => this.ask(Math.round(x * fine), Math.round(z * fine)), (i, j) => this.edges.get(key(i, j)) ?? 0);
  private known = this.fresh();
  private ask(i: number, j: number) {
    const t = this.tiles.get(key(Math.floor(i / wide), Math.floor(j / wide)));
    if (!t) return this.missed++, (this.bad = true), 0;
    return t[(i & (wide - 1)) * wide + (j & (wide - 1))];
  }
  add(tiles: Tile[]) {
    for (const t of tiles) {
      this.tiles.set(key(t.i, t.j), t.high);
      if (t.edges) for (let k = 0; k < t.edges.length; k += 2) this.edges.set(t.edges[k], t.edges[k + 1]);
    }
    // What was guessed is not remembered.
    if (this.bad && tiles.length) { this.known = this.fresh(); this.bad = false; }
  }
  at = (x: number, z: number) => this.known(x, z);
}
