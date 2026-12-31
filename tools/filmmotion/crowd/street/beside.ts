// The page's end of the worker (moves.worker.ts): what it is told in each picture, and what comes back one picture later.
import type { Impact } from './contact';
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../../src/sim/world/types';
import type { Character, Entry } from '../../cast';
import type { Skeleton } from '../../core/skeleton';
import type { Mood } from '../../life/moods';
import type { Rest } from '../../core/repose';
import type { Spec } from '../../life/secondary';
import { assaultOf } from './assault';
import { type remembered, type Tile, Tiles } from './ground';
import { size, Words, write } from './letter';

/** What every figure of a kind has in common. */
export type Kind = { holds?: import('../../core/down').Holds; who: Character; motion: Entry['motion']; skeleton: Skeleton; spec: Spec; rich: boolean; /** Points of the box on its back, and of what it has in hand (core/carried.ts). */ load: number[]; thing?: Float32Array };
export type Seen = { sweepSteps?: import('../../core/boxing').EntryStep[]; entry?: import('../../core/boxing').EntryStep; n: number; eye: number[]; scale: number; pictures: number; /** Large ones that move on the page. */ large: number; /** The six sides of the last picture. */ planes: Float64Array; /** Her bodies: their middles, the joints they hang on, their turns. */ her: Float64Array; /** Milliseconds for laying down the dead. */ patience: number; all: boolean };
export type Letter = Seen & { picture: number; cut: boolean; tick: number; bodies: Float64Array; words: string[]; tiles: Tile[]; /** Who has come, as whom, and who has gone (without a name), in order. */ moved: [id: number, who?: Character][]; shots: number[]; impacts: Impact[]; /** Her skin, once (core/surface.ts). */ skin?: Pick<Skeleton, 'rind' | 'height'>; back?: Float64Array<ArrayBuffer> };
export type Block = { picture: number; data: Float64Array<ArrayBuffer>; n: number; ms: number; missed: number; by: Record<string, number>; count: Record<string, number> };
export type Reply = Block | { ready: Character };
/** So many pictures it may be behind before it is told less often. */
const most = 3;
export class Beside {
  private readonly worker = new Worker(new URL('./moves.worker.ts', import.meta.url), { type: 'module' });
  private readonly words = new Words();
  private readonly tiles: Tiles;
  readonly got: Block[] = [];
  private readonly spare: Float64Array<ArrayBuffer>[] = [];
  private readonly waits = new Map<Character, () => void>();
  private bodies = new Float64Array(size * 64);
  private moved: Letter['moved'] = []; private shots: number[] = []; private all = false;
  private due = 0;
  /** Hers, told with the next picture. */
  skin?: Letter['skin'];
  /** The last picture that was told, and the last one that came back. */
  told = 0; done = 0;
  /** What the last one said of itself. */
  last?: Omit<Block, 'data'>;
  private readonly alphas = new Float64Array(8).fill(1);
  /** How far between two ticks the picture was that it has done last: so far those are drawn whom it moves. It may lag one picture or two, they still go evenly. */
  get alpha() { return this.alphas[this.done & 7]; }
  /** Pictures for which it was not done with the one before. */
  late = 0;
  /** It broke: the page moves everybody itself. */
  broken?: string;
  constructor(private readonly world: SimWorld, land: ReturnType<typeof remembered>) {
    this.tiles = new Tiles(land);
    this.worker.onmessage = ({ data: m }: MessageEvent<Reply>) => { if ('ready' in m) this.waits.get(m.ready)?.(); else this.got.push(m); };
    this.worker.onerror = e => { this.broken = e.message || 'it did not start'; for (const go of this.waits.values()) go(); };
  }
  learn(kind: Kind) { return new Promise<void>(go => { this.waits.set(kind.who, go); if (this.broken) go(); else this.worker.postMessage({ kind }); }); }
  come(id: number, who: Character) { this.moved.push([id, who]); }
  leave(id: number) { this.moved.push([id]); }
  impacts: Impact[] = [];
  /** The film has cut (`Moves.faceAnew`). */
  cut = false;
  shot(id: number) { this.shots.push(id); }
  /** What has come back since, in order. */
  *back() {
    for (const m of this.got.splice(0)) {
      yield m;
      this.done = m.picture; this.last = m;
      if (this.spare.length < 4) this.spare.push(m.data);
    }
  }
  /** Tells it this picture. When it is too far behind it is not told, and the next one tells both. */
  tell(seen: Seen, all: Iterable<{ e: EntitySnapshot; mood?: Mood; rest?: Rest }>, alpha: number) {
    if (this.done < this.told) this.late++;
    this.due = Math.min(4, this.due + seen.n); this.all ||= seen.all;
    if (this.told - this.done >= most) return;
    const { world, words, tiles } = this, land: Tile[] = [], sent = new Set<number>(), n = Math.min(2, this.due);
    let at = 0;
    const add = (e: EntitySnapshot | undefined, mood?: Mood, rest?: Rest) => {
      if (!e || sent.has(e.id)) return;
      sent.add(e.id);
      if (at + size > this.bodies.length) { const more = new Float64Array(this.bodies.length * 2); more.set(this.bodies); this.bodies = more; }
      at = write(e, this.bodies, at, words, mood, assaultOf(world, e), rest);
      tiles.around(e.id, e.transform.x, e.transform.z, land);
    };
    // Every figure is made in the middle of the map and then put in its place.
    tiles.around(0, 0, 0, land);
    for (const { e, mood, rest } of all) add(e, mood, rest);
    // And whom they aim at, wherever that stands.
    for (const { e } of all) { const a = e.civilian?.ally; if (a?.targetId) add(world.entities.get(a.targetId)); if (a?.strikeTarget) add(world.entities.get(a.strikeTarget)); }
    this.due -= n;
    this.alphas[(this.told + 1) & 7] = alpha;
    const back = this.spare.pop(), letter: Letter = { ...seen, n, all: this.all, picture: ++this.told, tick: world.tick, bodies: this.bodies.slice(0, at), words: words.news(), tiles: land, moved: this.moved, cut: this.cut, shots: this.shots, impacts: this.impacts, skin: this.skin, back };
    this.skin = undefined;
    this.moved = []; this.cut = false; this.shots = []; this.impacts = []; this.all = false;
    this.worker.postMessage(letter, back ? [back.buffer] : []);
  }
  dispose() { this.worker.terminate(); for (const go of this.waits.values()) go(); }
}
