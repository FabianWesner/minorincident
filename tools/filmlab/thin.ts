// Fewer triangles for a figure seen from close by, for the street (Crowd.shorten) and for the check of a build (tools/filmfig/kit/light_check.py):
// both draw the same body only as long as the limits and the way stand here alone.
// @ts-expect-error It comes without types.
import { MeshoptSimplifier as simplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import limits from './fewer.json' with { type: 'json' };

/** `off`: metres a corner may lie beside the new surface. `slope`: how far that may lean another way (1: 60 degrees). `even`: no long triangles, which show as creases on flat cloth. `raised`: the limit in metres for the thin raised parts of cloth. */
export type Limit = [off: number, slope: number, even?: boolean, raised?: number];
/** By the name of the material. */
export const nearby = limits as unknown as Record<string, Limit>;

/** Corners, normals, joints and weights, triangles; `face`: how the shapes of the face move each corner, so many numbers each; `cloth`: whether a corner is cloth. */
export type Body = { P: Float32Array; N: ArrayLike<number>; J?: ArrayLike<number>; W?: ArrayLike<number>; F: Uint32Array; face?: { by: Float32Array; wide: number }; cloth?: (i: number) => boolean };

/**
 * The thin raised parts of cloth: button strips, hems, cuffs, edges of pockets. Such a corner has another of the same piece within `reach`
 * metres that looks another way. They stand out 2 to 3 mm; with the limit of a flat leg their tops fell in and the dark sides showed as a zigzag.
 */
export function raised({ P, N, F, cloth }: Body, reach = 0.011, lean = 0.75) {
  const n = P.length / 3, hold = new Uint8Array(n), up = Int32Array.from({ length: n }, (_, i) => i), spot = new Map<string, number>(), cells = new Map<string, number[]>();
  const root = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const cell = (i: number) => [0, 1, 2].map(k => Math.floor(P[i * 3 + k] / reach));
  for (let i = 0; i < n; i++) {
    if (cloth && !cloth(i)) continue;
    // Corners at one place belong together, also across a seam of the picture.
    const at = [0, 1, 2].map(k => Math.round(P[i * 3 + k] * 1e5)).join(), other = spot.get(at), c = cell(i).join();
    if (other === undefined) spot.set(at, i); else up[root(i)] = root(other);
    if (cells.has(c)) cells.get(c)!.push(i); else cells.set(c, [i]);
  }
  for (let t = 0; t < F.length; t += 3) { up[root(F[t])] = root(F[t + 1]); up[root(F[t + 1])] = root(F[t + 2]); }
  const turns = (i: number) => {
    const [x, y, z] = cell(i);
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const j of cells.get(`${x + a},${y + b},${z + c}`) ?? []) {
      let same = 0, far = 0;
      for (let k = 0; k < 3; k++) { same += N[i * 3 + k] * N[j * 3 + k]; far += (P[i * 3 + k] - P[j * 3 + k]) ** 2; }
      // Straight against each other are the two sides of one cloth.
      if (same < lean && same > -0.8 && far < reach * reach && root(i) === root(j)) return true;
    }
    return false;
  };
  for (const list of cells.values()) for (const i of list) hold[i] = +turns(i);
  return hold;
}

/** The triangles that are left. */
export async function thin(body: Body, [off, slope, even = false, fine = 0]: Limit) {
  await simplifier.ready;
  const { P, N, J, W, F, face } = body, n = P.length / 3, own = 3 + (face?.wide ?? 0), wide = own + 3, more = new Float32Array(n * wide);
  for (let i = 0; i < n; i++) {
    // Each bone pulls its own way: corners that follow different bones are far apart, or skin comes through the cloth where a knee bends.
    if (J && W) for (let b = 0; b < 4; b++) for (let k = 0; k < 3; k++) more[i * wide + own + k] += W[i * 4 + b] * Math.sin((J[i * 4 + b] + 1) * [12.9898, 78.233, 37.719][k]);
    for (let k = 0; k < 3; k++) more[i * wide + k] = N[i * 3 + k];
    if (face) for (let k = 0; k < face.wide; k++) more[i * wide + 3 + k] = face.by[i * face.wide + k];
  }
  // Its measure is the size of the whole.
  const size = simplifier.getScale(P, 3);
  const run = (index: Uint32Array, limit: number, hold: Uint8Array | null) => simplifier.simplifyWithAttributes(index, P, 3, more, wide, Array.from({ length: wide }, (_, k) => (k < 3 ? limit / slope : k < own ? 1 : 0.04) / size), hold as never, 0, limit / size, even ? ['RegularizeLight'] : [])[0] as Uint32Array;
  // First everything within the tight limit, then the large surfaces alone.
  return fine ? run(run(Uint32Array.from(F), fine, null), off, raised(body)) : run(Uint32Array.from(F), off, null);
}
