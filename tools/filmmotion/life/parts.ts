// Which parts of each figure hang, swing or wobble. Places are metres in the bind pose; parts are found by material and by
// where their connected pieces lie, so a new export of the same figure needs no change here.
import type { Character } from '../cast';

export type Box = { x?: [number, number]; y?: [number, number]; z?: [number, number] };
/** Connected pieces of a mesh: middle in the box, lowest and highest point in `low` and `high`, at least `min` vertices. */
export type Pick = Box & { /** Names of pieces (vertex attribute `_PIECE`) in files that carry their own list; then nothing else counts. */ pieces?: string[]; material?: RegExp; low?: [number, number]; high?: [number, number]; /** Its point furthest back. */ back?: [number, number]; min?: number; mirror?: boolean };
export type Part =
  /** A chain along something that hangs: sash end, ribbon, cord, lock. */
  | { kind: 'strand'; name: string; parent: string; from: Pick[]; joints: number; look: Look; /** Name of the ring it lies on. */ over?: string;
    /** Its middle line, root to tip, for what does not simply hang down: a tail that rises from its band. The pieces then follow this chain and `parent` alone, whatever the file says. */ path?: number[][] }
  /** A chain of joints the figure already has; `tip` in the bind pose. */
  | { kind: 'own'; name: string; parent: string; joints: string[]; tip: number[]; look: Look }
  /** Chains all round a skirt or a hem, each following the cloth's own weights. */
  | { kind: 'ring'; name: string; parent: string; from: Pick[]; levels: number[]; columns: number; look: Look; hits: string[]; /** Pieces that ride on it as one stiff thing, a bag: all of them follow the place where the first one lies. */ stiff?: string[] }
  /** Hair in groups that point the same way; `whorl` is where the locks grow from. */
  | { kind: 'locks'; parent: string; from: Pick[]; groups: number; first: number; joints: number; whorl: number[]; look: Look }
  /** One joint that swings all that lies between `root` and `tip`: a sleeve's open end, a hood. */
  | { kind: 'flap'; name: string; parent: string; from: Pick[]; root: number[]; tip: number[]; look: Look }
  /** Soft weight that shifts: belly, cheeks, chest with breath. */
  | { kind: 'blob'; name: string; parent: string; at: number[]; size: number[]; most: number; material?: RegExp; pieces?: string[]; not?: RegExp; look: Look; /** A second carrier: each point keeps its share of either. */ also?: string; /** Up to here (0 to 1 of the size) it carries in full. */ full?: number; sag?: number; side?: number };
/** Names in tune.ts. */
export type Look = 'pony' | 'lock' | 'mop' | 'curls' | 'ribbon' | 'sash' | 'cord' | 'skirt' | 'vest' | 'sleeve' | 'hood' | 'pack' | 'belly' | 'flank' | 'cheek' | 'ribs';

/** Half the width of the head (nine tenths of its skin lie within) when the places below were taken: a head made larger or smaller takes its parts along. */
export const face: Record<Character, number> = { heroine: 0.0973, resident: 0.1306, zombie: 0.1509, alpha: 0.1553 };
/** What a new figure's file says about itself (scene extras `figure`, tools/filmfig/figures/SCHEMA.md 4 and 6): metres, game axes. */
export type Told = { name: string; pieces: string[]; moving?: { kind: Part['kind']; look: Look; name: string; parent: string; on?: string[]; more?: Record<string, unknown> }[]; solids?: [name: string, joint: string, to: string | number[], on?: string[], share?: number][] };
/** Its moving parts in the form of the table below. A field that is missing stops the build with a sentence. */
export function told(f: Told): Part[] {
  return (f.moving ?? []).map(m => {
    const { more = {} } = m, need = (k: string) => { if (more[k] === undefined) throw Error(`${f.name}: moving part ${m.name} (${m.kind}) needs "${k}"`); return more[k] as never; }, from: Pick[] = [{ pieces: m.on ?? [] }], all = { name: m.name, parent: m.parent, look: m.look };
    for (const p of m.on ?? []) if (!f.pieces.includes(p)) throw Error(`${f.name}: moving part ${m.name} hangs on "${p}", which is no piece`);
    if (!m.on?.length && m.kind !== 'own' && m.kind !== 'blob') throw Error(`${f.name}: moving part ${m.name} (${m.kind}) names no piece`);
    switch (m.kind) {
      case 'strand': return { ...all, kind: m.kind, from, joints: (more.joints as number) ?? 2, over: more.over as string | undefined };
      case 'own': return { ...all, kind: m.kind, joints: need('joints'), tip: need('tip') };
      case 'ring': return { ...all, kind: m.kind, from, levels: need('levels'), columns: (more.columns as number) ?? 8, hits: (more.hits as string[]) ?? ['legL', 'legR', 'shinL', 'shinR'], stiff: more.stiff as string[] | undefined };
      case 'locks': return { ...all, kind: m.kind, from, groups: (more.groups as number) ?? 6, first: (more.first as number) ?? 1, joints: (more.joints as number) ?? 1, whorl: need('whorl') };
      case 'flap': return { ...all, kind: m.kind, from, root: need('root'), tip: need('tip') };
      case 'blob': return { ...all, kind: m.kind, at: need('at'), size: need('size'), most: (more.most as number) ?? 0.8, pieces: m.on?.length ? m.on : undefined, material: m.look === 'cheek' ? /^skin/ : undefined, not: m.look === 'cheek' ? undefined : /^(arm|foreArm|hand|head|neck|leg|shin|backpack)/ };
      default: throw Error(`${f.name}: moving part ${m.name} is of no known kind "${String(m.kind)}"`);
    }
  });
}
/** Bodies every figure has, measured on what lies outside there. Only those that something can touch go into the file. */
export const standard: [name: string, joint: string, to: string][] = [['head', 'head', ''], ['neck', 'neck', 'head'], ['chest', 'chest', 'neck'], ['belly', 'torso', 'chest'], ...['L', 'R'].flatMap(s => [['arm' + s, 'arm' + s, 'foreArm' + s], ['leg' + s, 'leg' + s, 'shin' + s], ['shin' + s, 'shin' + s, 'foot' + s]] as [string, string, string][])];
const both = (f: (side: 'L' | 'R', s: number) => Part): Part[] => [f('L', 1), f('R', -1)];
const span = (s: number, a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-b, -a]);
export const parts: Record<Character, Part[]> = {
  heroine: [
    // The new hair of 27 December came without weights for the file's own pony1..3, which lie inside the older, smaller tail.
    { kind: 'strand', name: 'pony', parent: 'head', from: [{ material: /^hair/, back: [-0.5, -0.18] }, { material: /^hair/, back: [-0.5, -0.155], low: [0.9, 1.17] }], joints: 4, path: [[-0.03, 1.35, -0.1], [-0.07, 1.375, -0.18], [-0.09, 1.28, -0.25], [-0.09, 1.17, -0.25], [-0.1, 1.06, -0.27]], look: 'pony' },
    ...both((side, s) => ({ kind: 'strand', name: `hair${s > 0 ? 1 : 2}`, parent: 'head', from: [{ material: /^hair/, x: span(s, 0.075, 0.16), z: [0, 0.12], low: [1.0, 1.15] }], joints: 2, look: 'lock' })),
    { kind: 'strand', name: 'ribbon', parent: 'torso', from: [{ material: /^cloth/, x: [-0.12, -0.05], y: [0.7, 0.76], z: [0.05, 0.12], min: 40 }], joints: 2, look: 'ribbon' },
    { kind: 'own', name: 'pack', parent: 'chest', joints: ['backpackSocket'], tip: [0, 0.76, -0.13], look: 'pack' },
    { kind: 'blob', name: 'ribs', parent: 'spine', at: [0, 0.91, 0.085], size: [0.12, 0.13, 0.12], most: 0.8, material: /./, not: /^(arm|foreArm|hand|head|neck|leg|backpack)/, look: 'ribs' },
  ],
  zombie: [
    { kind: 'strand', name: 'sashA', parent: 'hip', from: [{ material: /^cloth$/, x: [-0.02, 0.05], z: [0.09, 0.25], low: [0.3, 0.4], high: [0.7, 0.8] }], joints: 3, look: 'sash' },
    { kind: 'strand', name: 'sashB', parent: 'hip', from: [{ material: /^cloth$/, x: [0.05, 0.15], z: [0.09, 0.25], low: [0.5, 0.62], high: [0.7, 0.85] }], joints: 2, look: 'sash' },
    { kind: 'strand', name: 'sashC', parent: 'hip', from: [{ material: /^cloth$/, x: [-0.12, -0.03], z: [0.09, 0.25], low: [0.4, 0.5], high: [0.7, 0.85] }], joints: 3, look: 'sash' },
    { kind: 'ring', name: 'skirt', parent: 'hip', from: [{ material: /^cloth$/, x: [-0.05, 0.05], low: [0.18, 0.3], high: [0.7, 0.85], min: 300 }], levels: [0.75, 0.56, 0.38, 0.21], columns: 8, look: 'skirt', hits: ['legL', 'legR', 'shinL', 'shinR'] },
    ...both((side, s) => ({ kind: 'flap', name: `foreArmSleeve${side}`, parent: `foreArm${side}`, from: [{ material: /^cloth$/, x: span(s, 0.25, 0.45), y: [0.65, 0.95], min: 150 }], root: [0.326 * s, 0.887, -0.106], tip: [0.392 * s, 0.735, -0.1], look: 'sleeve' })),
    { kind: 'locks', parent: 'head', from: [{ material: /^hair/ }], groups: 8, first: 1, joints: 2, whorl: [0, 1.56, 0.02], look: 'mop' },
    ...both((side, s) => ({ kind: 'blob', name: `headCheek${side}`, parent: 'head', at: [0.085 * s, 1.245, 0.17], size: [0.06, 0.07, 0.08], most: 0.75, material: /^skin/, look: 'cheek' })),
    { kind: 'blob', name: 'ribs', parent: 'spine', at: [0, 0.95, 0.07], size: [0.17, 0.15, 0.16], most: 0.8, material: /./, not: /^(arm|foreArm|hand|head|neck|leg)/, look: 'ribs' },
  ],
  alpha: [
    { kind: 'ring', name: 'vest', parent: 'torso', from: [{ material: /^cloth/, x: [-0.08, 0.08], y: [1.1, 1.8], low: [1.0, 1.4], min: 130 }], levels: [1.46, 1.1], columns: 8, look: 'vest', hits: ['legL', 'legR'] },
    { kind: 'blob', name: 'belly', parent: 'torso', at: [0, 1.4, 0.3], size: [0.36, 0.34, 0.34], most: 0.9, material: /./, not: /^(arm|foreArm|hand|head|neck|leg|shin)/, look: 'belly' },
    ...both((side, s) => ({ kind: 'blob', name: `headCheek${side}`, parent: 'head', at: [0.12 * s, 2.045, 0.27], size: [0.085, 0.085, 0.12], most: 0.8, material: /^skin/, look: 'cheek' })),
    { kind: 'locks', parent: 'head', from: [{ material: /^hair/, y: [2.17, 2.6] }], groups: 6, first: 1, joints: 1, whorl: [0, 2.38, 0.1], look: 'curls' },
    { kind: 'blob', name: 'ribs', parent: 'spine', at: [0, 1.72, 0.22], size: [0.36, 0.26, 0.3], most: 0.75, material: /./, not: /^(arm|foreArm|hand|head|neck|leg)/, look: 'ribs' },
  ],
  resident: [
    ...both((side, s) => ({ kind: 'strand', name: `cord${side}`, parent: 'chest', from: [{ material: /^cloth/, x: span(s, 0.036, 0.07), z: [0.08, 0.16], low: [0.8, 0.9], high: [0.85, 1.05] }], joints: 2, look: 'cord' })),
    { kind: 'flap', name: 'hood', parent: 'chest', from: [{ material: /^cloth/, x: [-0.02, 0.02], low: [0.93, 0.97], high: [1.12, 1.2], min: 200 }], root: [0, 1.1, -0.05], tip: [0, 0.99, -0.19], look: 'hood' },
    { kind: 'locks', parent: 'head', from: [{ material: /^hair/, z: [-0.3, 0.02], low: [1.1, 1.33] }], groups: 4, first: 1, joints: 1, whorl: [0, 1.45, -0.02], look: 'curls' },
    { kind: 'blob', name: 'ribs', parent: 'spine', at: [0, 0.93, 0.1], size: [0.15, 0.14, 0.14], most: 0.8, material: /./, not: /^(arm|foreArm|hand|head|neck|leg)/, look: 'ribs' },
  ],
};
/** Bodies that hair and cloth cannot enter: joint, where the bone ends, and the materials that show its thickness. */
export const solids: Record<Character, [name: string, joint: string, to: string | number[], material: RegExp][]> = {
  heroine: [['head', 'head', [0, 1.29, 0], /^(skin|hair$)/], ['neck', 'neck', 'head', /^skin/], ['chest', 'chest', 'neck', /^cloth/], ['belly', 'torso', 'chest', /^cloth/], ['pack', 'backpackSocket', [0, 0.78, -0.12], /^cloth/], ['legL', 'legL', 'shinL', /^(denim|skin)/], ['legR', 'legR', 'shinR', /^(denim|skin)/], ['armL', 'armL', 'foreArmL', /^skin/], ['armR', 'armR', 'foreArmR', /^skin/]],
  zombie: [['head', 'head', [0, 1.45, 0.04], /^skin/], ['neck', 'neck', 'head', /^skin/], ['chest', 'chest', 'neck', /^cloth/], ['belly', 'torso', 'chest', /^cloth/], ['legL', 'legL', 'shinL', /^skin/], ['legR', 'legR', 'shinR', /^skin/], ['shinL', 'shinL', 'footL', /^skin/], ['shinR', 'shinR', 'footR', /^skin/]],
  alpha: [['head', 'head', [0, 2.3, 0.18], /^skin/], ['legL', 'legL', 'shinL', /^cloth/], ['legR', 'legR', 'shinR', /^cloth/]],
  resident: [['chest', 'chest', 'neck', /^cloth/], ['belly', 'torso', 'chest', /^cloth/], ['head', 'head', [0, 1.35, 0.01], /^skin/]],
};
