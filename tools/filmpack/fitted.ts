// What `fit.ts` has laid into the file of a figure besides its shapes.
import { Vector3 } from 'three/webgpu';
import type { Ball } from '../filmlab/prepare';
import type { Skeleton } from '../filmmotion/core/skeleton';

export type Fitted = { height: number; lowest: number; eyes: Ball[]; lids: (Vector3 | undefined)[]; /** Only for a whole body. */ skeleton?: Skeleton; kg: number; /** The code that measured its joints (`markOf`). */ mark: string };
/** What measures the joints of a figure: with other code the joints in the file are out of date, and the game measures them itself. */
export const measures = ['aside', 'joints', 'math', 'pose', 'skeleton', 'skinning', 'surface'];
/** One word for the text of these files, in the order of `measures`. */
export const markOf = (texts: string[]) => {
  let h = 2166136261;
  for (const t of texts) for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16);
};
/** The mark of the running code; without it no joints of a file are trusted. */
export const running = { mark: '' };
/** Rows of numbers keep their kind, and each number is exact: long ones as text, short ones, of which the skin has 30,000, as their bytes. */
const pressed = (_: string, x: unknown) =>
  x instanceof Float64Array ? { Float64Array: [...x] } : x instanceof Float32Array ? { Float32Array: btoa(Array.from(new Uint8Array(x.buffer, x.byteOffset, x.byteLength), b => String.fromCharCode(b)).join('')) } : x;
const back = (_: string, x: unknown) => {
  const o = x as { Float64Array?: number[]; Float32Array?: string } | null;
  if (Array.isArray(o?.Float64Array)) return new Float64Array(o.Float64Array);
  return typeof o?.Float32Array === 'string' ? new Float32Array(Uint8Array.from(atob(o.Float32Array), c => c.charCodeAt(0)).buffer) : x;
};
type Scene = { extras?: Record<string, unknown> };
export function tell(j: object, f: Fitted) {
  const { scenes = [], scene = 0 } = j as { scenes?: Scene[]; scene?: number };
  (scenes[scene].extras ??= {}).fitted = JSON.stringify(f, pressed);
}
/** Of a model as the loader gives it. */
export function fittedOf({ userData }: { userData: Record<string, unknown> }): Fitted | undefined {
  if (!userData.fitted) return;
  const f = JSON.parse(userData.fitted as string, back) as Fitted, point = (v: { x: number; y: number; z: number }) => new Vector3(v.x, v.y, v.z);
  delete userData.fitted;
  if (f.skeleton) f.skeleton.bare = f.skeleton.bare.map(b => b ?? undefined);
  return { ...f, eyes: f.eyes.map(b => ({ ...b, centre: point(b.centre) })), lids: f.lids.map(l => (l ? point(l) : undefined)) };
}
