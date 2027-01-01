// Behind her: whoever stands between the lens and her, or fills much of the picture, fades out. Drawing only, the game knows nothing of it.
import { type PerspectiveCamera, Quaternion, Vector3 } from 'three/webgpu';
import { clamp, ease, mix } from '../../core/math';
import { B } from '../../core/skeleton';
import type { Doll } from '../../page/doll';

/** Somebody who stands there: the middle of his hips, how tall he is, how far his chest goes out from its middle (a brute), where his
 * neck is when he does not stand upright, and whether he is about to hit her. */
export type Stander = { id: number; x: number; y: number; z: number; height: number; chest?: number; neck?: Vector3; threat: boolean };
type Box = { left: number; right: number; low: number; high: number; depth: number };
/** `away`: 0 stays, 1 is seen through (beside her and partly before her), 2 goes. */
type Seen = { away: number; shown: number; time: number };

/** Goes from here on, as a share of her that he covers or of the picture that he takes; comes back below the second number. */
const hers = [0.3, 0.15], picture = [0.16, 0.1];
/** Metres that he is nearer to the lens than she is, to go and to come back. */
const nearer = [0.35, 0.2];
/** Right beside her and before a part of her: half of him stays, attacker or not. So much of her, and so much nearer, and when he is whole again. */
const beside = { half: 0.56, hers: [0.15, 0.05], nearer: [0.12, 0.04] };
/** Seconds to go, to come back, and for somebody who draws back his arm to be seen again. */
const goes = 0.2, comes = 0.35, warns = 0.08;
/** So much of him stays while he is about to hit her: less, the more of the picture he takes from `small` to `large`, or she would not see past him. */
const warning = { most: 0.78, least: 0.36, small: 0.2, large: 0.45 };
/** Half as broad as this share of his height, with arms and hair. */
const broad = 0.17, bulky = 1.6;
/** The head with its hair: half as broad, and from the neck down and up, as shares of his height. */
const head = 0.19, under = 0.05, over = 0.33;
const overlap = (a: number, b: number, c: number, d: number) => Math.max(0, Math.min(b, d) - Math.max(a, c));

const necks = new WeakMap<object, number>();

export class LensVeil {
  private readonly neck = new Vector3();
  private readonly turn = new Quaternion();
  private readonly all = new Map<number, Seen>();
  private her?: Box;
  private camera?: PerspectiveCamera;
  private time = 0;

  /** Once for each picture, `time` in seconds of the game. Without her nobody goes: other views, films. */
  begin(camera: PerspectiveCamera, time: number, her?: Omit<Stander, 'id' | 'threat'>) {
    this.camera = camera;
    if (time < this.time || time - this.time > 1) this.all.clear();
    this.time = time;
    this.her = her && this.box(her);
    if (!this.her) return void this.all.clear();
    for (const [id, o] of this.all) if (time - o.time > 0.5) this.all.delete(id);
  }

  /** The same for a figure. `hip`: where it is in this picture. */
  figure(id: number, d: Doll, [x, y, z]: ArrayLike<number> & Iterable<number>, threat = false): number {
    if (!this.her) return 1;
    const { s } = d.figure, { height } = d.model;
    if (!necks.has(s)) necks.set(s, s.joints.indexOf('neck'));
    d.joint(necks.get(s)!, this.neck, this.turn);
    // Not drawn before: its joints are nowhere yet.
    const neck = Math.hypot(this.neck.x - x, this.neck.y - y, this.neck.z - z) < height ? this.neck : undefined;
    return this.of({ id, x, y, z, height, chest: s.radius[B.chest], neck, threat });
  }
  /** How much of somebody is drawn, 0 to 1. */
  of(who: Stander): number {
    const { her, all, time } = this;
    if (!her) return 1;
    const old = all.get(who.id), { away, size, over } = this.covers(who, her, old?.away ?? 0);
    const to = !away ? 1 : away === 1 ? beside.half : who.threat ? Math.min(over ? beside.half : 1, mix(warning.most, warning.least, ease(warning.small, warning.large, size))) : 0;
    // Who was not in the picture before has nothing to fade from.
    if (!old) { all.set(who.id, { away, shown: to, time }); return to; }
    const dt = time - old.time, step = dt / (to < old.shown ? goes : who.threat ? warns : comes);
    old.shown += clamp(to - old.shown, -step, step);
    old.away = away; old.time = time;
    return old.shown;
  }

  /** Whether he has to go, how much of the picture he takes, 0 to 1, and whether he is before her. */
  private covers(who: Stander, her: Box, was: number): { away: number; size: number; over: boolean } {
    const k = was === 2 ? 1 : 0, n = was ? 1 : 0, box = this.box(who), near = box ? her.depth - box.depth : 0;
    if (!box || near < beside.nearer[n]) return { away: 0, size: 0, over: false };
    const over = overlap(box.left, box.right, her.left, her.right) * overlap(box.low, box.high, her.low, her.high);
    const size = (overlap(box.left, box.right, -1, 1) * overlap(box.low, box.high, -1, 1)) / 4;
    const share = over / ((her.right - her.left) * (her.high - her.low)), before = share > beside.hers[n];
    return { away: near >= nearer[k] && (share > hers[k] || size > picture[k]) ? 2 : before ? 1 : 0, size, over: before };
  }
  /** Where he is in the picture, from his feet to his hair; nothing: behind the lens. */
  private box({ x, y, z, height, chest = 0, neck }: Omit<Stander, 'id' | 'threat'>): Box | undefined {
    const body = this.patch(x, y, z, Math.max(broad * height, bulky * chest), height / 2, height / 2);
    const top = neck && this.patch(neck.x, neck.y, neck.z, head * height, under * height, over * height);
    if (!body || !top) return body ?? top;
    return { left: Math.min(body.left, top.left), right: Math.max(body.right, top.right), low: Math.min(body.low, top.low), high: Math.max(body.high, top.high), depth: Math.min(body.depth, top.depth) };
  }
  /** A part of him, -1 to 1 across and up. */
  private patch(x: number, y: number, z: number, half: number, below: number, above: number): Box | undefined {
    const m = this.camera!.matrixWorldInverse.elements, p = this.camera!.projectionMatrix.elements;
    const depth = -(m[2] * x + m[6] * y + m[10] * z + m[14]);
    if (depth < -half) return;
    // Right at the lens he is as large as it gets.
    const d = Math.max(0.2, depth - half * 0.5), side = m[0] * x + m[4] * y + m[8] * z + m[12], up = m[1] * x + m[5] * y + m[9] * z + m[13];
    return { left: ((side - half) * p[0]) / d, right: ((side + half) * p[0]) / d, low: ((up - below) * p[5]) / d, high: ((up + above) * p[5]) / d, depth };
  }
}
