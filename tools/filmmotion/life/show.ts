// Puts the life into a figure in the page: shifts of joints and weights of face shapes, between two ticks.
import type { Bone, Mesh } from 'three/webgpu';
import type { Figure as Model } from '../../filmlab/figure';
import type { Character } from '../cast';
import type { Figure } from '../core/figure';
import { shapes, type Expression } from './face';
import { Life } from './life';
import type { Spec } from './secondary';

export const alive = (who: Character) => `/file/Users/wesner/Workspace/mi-pixar/life/${who}.glb`;
/** A figure without life/rig.ts still has a face, breath and fingers; only its hair and cloth stay stiff. */
export const life = (m: Model): Spec => (m.model.userData.life ? JSON.parse(m.model.userData.life as string) : { figure: '', joints: 0, chains: [], blobs: [], solids: [], links: [] }) as Spec;
export const richFace = (model: Model) => (model.meshes as Mesh[]).some(m => m.morphTargetDictionary?.bare !== undefined);
/** The face for a crowd: `shapes`, then these. */
const more = ['wide', 'blinkMidL', 'blinkMidR'];
export const faceOrder = [...shapes, ...more];
export class Shown {
  /** Acts an expression: happy, curious, determined, angry, effort, pain, scared, surprised, sad, relieved, roar, tired. */
  express(name?: Expression, strength = 1, seconds = 1.6) { this.life.face.express(name, strength, seconds); }
  readonly life: Life;
  /** What hangs and swings on it. */
  readonly spec: Spec;
  private readonly now: Float64Array; private readonly was: Float64Array;
  private readonly rest: number[][];
  private readonly faces: { w: number[]; at: number[]; /** Lids half way round the eye, left and right, where a model has them. */ mid: number[]; /** Eyes torn open; without it a blink below 0 has to do. */ wide: number }[] = [];
  private readonly n: number;
  /** Pupils: small in fright and pain, a little wider when it is happy or curious. */
  private readonly pupils: { size: { value: number }; rest: number }[] = [];
  private beat = 1e-7;
  private readonly balls: (Bone | undefined)[];
  constructor(private readonly model: Model, private readonly bones: Bone[], f: Figure, who: string) {
    this.life = new Life(f, who, (this.spec = life(model)));
    this.balls = ['eyeL', 'eyeR'].map(n => bones[f.s.joints.indexOf(n)]);
    this.n = this.life.parts.moved.length * 3;
    this.now = new Float64Array(this.n + shapes.length); this.was = this.now.slice();
    this.rest = Array.from(this.life.parts.moved, j => ((bones[j].userData.home ??= bones[j].position.toArray()) as number[]));
    for (const m of model.meshes as Mesh[]) if (m.morphTargetInfluences) this.faces.push({ w: m.morphTargetInfluences, at: shapes.map(n => m.morphTargetDictionary?.[n] ?? -1), mid: ['blinkMidL', 'blinkMidR'].map(n => m.morphTargetDictionary?.[n] ?? -1), wide: m.morphTargetDictionary?.wide ?? -1 });
    this.life.face.rich = richFace(model);
    for (const m of model.meshes as Mesh[]) {
      const data = (m.material as { userData?: { pupilSize?: { value: number }; pupilRest?: number } }).userData, size = data?.pupilSize;
      // The material outlives this figure and still holds the size of its last expression: the size at rest is read only once.
      if (data && size && !this.pupils.some(p => p.size === size)) this.pupils.push({ size, rest: (data.pupilRest ??= size.value) });
    }
  }
  /** `played`: hair, cloth and face have been moved by another already. */
  tick(dt: number, played = false) {
    if (!played) this.life.tick(dt);
    const { now, was, n, life } = this, { move, moved } = life.parts, { weight } = life.face;
    was.set(now);
    for (let i = 0; i < moved.length; i++) for (let k = 0; k < 3; k++) now[i * 3 + k] = move[moved[i] * 3 + k];
    now.set(weight, n);
  }
  get pupil() { return this.pupils[0] ? this.pupils[0].rest * this.life.face.pupil : 0.42; }
  /** Shift of a joint and weights of the face between two ticks, for a crowd: nothing of three is touched. */
  shifts(t: number, out: Float64Array) {
    const { now, was, life } = this, { moved } = life.parts;
    for (let i = 0; i < moved.length; i++) for (let k = 0; k < 3; k++) out[moved[i] * 3 + k] = was[i * 3 + k] + (now[i * 3 + k] - was[i * 3 + k]) * t;
  }
  /** In the order of `faceOrder`; gives back how large the eyeballs are, left and right. */
  weigh(t: number, w: Float32Array, balls: number[]) {
    const { now, was, n, life } = this, at = shapes.length, l = (w: number) => (w < 0 ? 0 : w > 1 ? 1 : w);
    for (let i = 0; i < at; i++) w[i] = was[n + i] + (now[n + i] - was[n + i]) * t;
    w[at] = l(-1.5 * (w[0] + w[1]));
    for (let i = 0; i < 2; i++) {
      const b = l(w[i]);
      balls[i] = 1 - 0.14 * life.face.gone * b;
      w[at + 1 + i] = 4 * b * (1 - b);
      w[i] = Math.max(0, w[i]);
    }
  }
  show(t: number) {
    const { now, was, n, life } = this, { moved } = life.parts;
    for (let i = 0; i < moved.length; i++) {
      const h = this.rest[i], a = i * 3;
      this.bones[moved[i]].position.set(h[0] + was[a] + (now[a] - was[a]) * t, h[1] + was[a + 1] + (now[a + 1] - was[a + 1]) * t, h[2] + was[a + 2] + (now[a + 2] - was[a + 2]) * t);
    }
    for (const p of this.pupils) p.size.value = p.rest * life.face.pupil;
    // Behind the shut lids of the dead the eyeballs shrink: in some faces their lower edge came through the cheek.
    for (let i = 0; i < 2; i++) this.balls[i]?.scale.setScalar(1 - 0.14 * life.face.gone * Math.max(0, Math.min(1, was[n + i] + (now[n + i] - was[n + i]) * t)));
    // three r186 skips weights that look unchanged and uploads others one change late: a flicker in the seventh digit keeps them fresh.
    this.beat = -this.beat;
    for (const { w, at, mid, wide } of this.faces) {
      for (let i = 0; i < at.length; i++) if (at[i] >= 0) w[at[i]] = (was[n + i] + (now[n + i] - was[n + i]) * t) + this.beat;
      // The lids come from the face, not from this mesh: brows and lashes may know `wide` and no blink.
      const left = was[n] + (now[n] - was[n]) * t, right = was[n + 1] + (now[n + 1] - was[n + 1]) * t;
      if (wide >= 0) w[wide] = Math.min(1, Math.max(0, -1.5 * (left + right))) + this.beat;
      for (let i = 0; i < 2; i++) {
        const lid = i ? right : left;
        if (wide >= 0 && at[i] >= 0) w[at[i]] = Math.max(0, lid) + this.beat;
        // A lid goes round the eye, not straight through it.
        if (mid[i] >= 0) { const b = Math.max(0, Math.min(1, lid)); w[mid[i]] = 4 * b * (1 - b) + this.beat; }
      }
    }
  }
}
