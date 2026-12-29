// Full bodies on the graphics card only for figures near the camera. Everybody else is drawn with a light body anyway, but the
// pictures and shapes of the full one would lie there all the same. In the memory of the program all stay ready, so that one comes back within a few pictures.
import type { BufferGeometry, CompressedTexture, Mesh, Texture, WebGPURenderer } from 'three/webgpu';
import type { Crowd } from '../filmlab/crowd';
import type { Doll } from '../filmmotion/page/doll';
import { pictures, type Stock } from '../filmmotion/page/stock';

type Level = { data: Uint8Array; width: number; height: number };
type Kind = { stock: Stock; pictures: { t: CompressedTexture; all: Level[] }[]; here: boolean; /** Its largest figure, in pixels, and in which picture somebody last asked. */ want: number; seen: number };
/** Pixels of a picture that stay on the card always: whatever draws a full body unasked is blurred for a moment, never black. */
const small = 128;

export class Near {
  private readonly kinds = new Map<string, Kind>();
  private picture = 0;
  /** The rehearsal has put the shapes of all on the card. */
  private littered = false;
  /** Who is on the way, and how many of its pictures lie on the card already. */
  private next?: { k: Kind; n: number };
  /** In the last picture: who came or was on the way, for measurements. */
  came = '';
  /** `most`: how many kinds are here at once, besides those that always are. `renderer`: takes the pictures of who comes one by one. */
  constructor(private readonly crowd: Crowd, public most = 10, private readonly renderer?: WebGPURenderer) {}

  /** Call it before the first picture with these stocks. Who has no light body always stays. */
  add(all: Map<string, Stock>) {
    const users = new Map<Texture, number>();
    for (const s of all.values()) for (const t of pictures(s.model.meshes)) users.set(t, (users.get(t) ?? 0) + 1);
    for (const [who, stock] of all) {
      if (!stock.light) continue;
      // The hair picture is everybody's.
      const own = [...pictures(stock.model.meshes)].filter(t => users.get(t) === 1 && (t as CompressedTexture).isCompressedTexture) as CompressedTexture[];
      const k: Kind = { stock, pictures: own.map(t => ({ t, all: t.mipmaps as Level[] })), here: true, want: 0, seen: 0 };
      this.kinds.set(who, k);
    }
    // When the cast fits, keep the full bodies that the rehearsal is about to draw.
    // Evicting them here would rebuild every buffer and binding on the first zoom.
    if (this.kinds.size > this.most) {
      for (const k of this.kinds.values()) this.leave(k, []);
    }
  }
  /** Before each picture, after the last one is drawn. `everybody`: a rehearsal, in which all are drawn at every size. */
  step(dolls: Iterable<Doll>, everybody = false) {
    this.picture++;
    this.came = '';
    const list = [...dolls];
    for (const k of this.kinds.values()) k.want = 0;
    for (const d of list) {
      const k = this.kinds.get(d.who);
      if (k && d.asked > k.want) k.want = d.asked;
    }
    if (everybody) this.littered = true;
    else {
      if (this.littered) for (const k of this.kinds.values()) if (!k.here) this.leave(k, list);
      this.littered = false;
      // It begins to come a little before it is needed.
      const lead = this.crowd.whole * 0.75, all = [...this.kinds.values()], here = all.filter(k => k.here).sort((a, b) => a.want - b.want || a.seen - b.seen);
      for (const k of all) if (k.want > lead) k.seen = this.picture;
      if (this.next) this.come(this.next.k);
      const [first] = this.next || this.came ? [] : all.filter(k => !k.here && k.want > lead).sort((a, b) => b.want - a.want);
      // One at a time. Where all places are taken it has to be clearly larger than who leaves, or two would change places for ever.
      if (first && (here.length < this.most || first.want > (here[0]?.want ?? Infinity) * 1.25)) {
        if (here.length >= this.most) this.leave(here[0], list);
        this.come(first);
      }
      // After the rehearsal, or with fewer places than before.
      const over = here.filter(k => k.here);
      for (const k of over.slice(0, Math.max(0, over.length + +!!this.came - this.most))) this.leave(k, list);
    }
    for (const d of list) d.full = everybody || (this.kinds.get(d.who)?.here ?? true);
  }
  private come(k: Kind) {
    // One of its large pictures at a time: all three at once are felt. Until the last one is there it is drawn with its light body.
    const on = (this.next ??= { k, n: 0 }), p = k.pictures[on.n++];
    if (p) {
      this.set(p.t, p.all);
      this.renderer?.initTexture(p.t);
    }
    if (on.n >= k.pictures.length) (k.here = true), (this.next = undefined);
    this.came = [...this.kinds].find(([, x]) => x === k)![0];
  }
  private leave(k: Kind, dolls: Doll[]) {
    for (const { t, all } of k.pictures) this.set(t, all.slice(Math.max(0, all.findIndex(l => l.width <= small))));
    k.here = false;
    // With WebGL2 the shapes stay (`Crowd.rest`).
    if ((this.renderer?.backend as { isWebGLBackend?: boolean } | undefined)?.isWebGLBackend) return;
    const shapes = new Set<BufferGeometry>(k.stock.model.meshes.map(m => (m as Mesh).geometry));
    // Those who lost a limb have shapes of their own.
    for (const d of dolls) if (this.kinds.get(d.who) === k) for (const m of d.model.meshes) shapes.add((m as Mesh).geometry);
    for (const g of shapes) this.crowd.rest(g);
  }
  private set(t: CompressedTexture, levels: Level[]) {
    t.dispose();
    t.mipmaps = levels as never;
    // The colours that cut.ts asks for stay with it.
    Object.assign(t.image as object, { width: levels[0].width, height: levels[0].height });
    t.needsUpdate = true;
  }
  /** Who is here, for measurements. */
  get here() { return [...this.kinds].filter(([, k]) => k.here).map(([who]) => who); }
}
