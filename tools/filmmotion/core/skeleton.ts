// Any figure with the game's joint names becomes the same machine: 16 bodies that are all unturned when the figure stands
// at attention (arms and legs hanging straight down, toes forward). Planner, muscles and limits work in that frame only, so
// one set of motions fits every bind pose and every build.
import { clamp, ease, qbetween, qconj, qrot, unit } from './math';
import { closing, fingerOf, type Finger } from './skinning';
import { outline, type Outline } from './aside';
import { rind } from './surface';

export const bodies = ['hip', 'belly', 'chest', 'head', 'armL', 'foreArmL', 'handL', 'armR', 'foreArmR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR'] as const;
export const B = { hip: 0, belly: 1, chest: 2, head: 3, arm: [4, 7], fore: [5, 8], hand: [6, 9], leg: [10, 13], shin: [11, 14], foot: [12, 15] } as const;
export const parentOf = [-1, 0, 1, 2, 2, 4, 5, 2, 7, 8, 0, 10, 11, 0, 13, 14];
export const N = 16;
/** The joint a body hangs on. */
export const jointOf = ['hip', 'torso', 'chest', 'neck', 'armL', 'foreArmL', 'handL', 'armR', 'foreArmR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR'];
/** Which body carries a joint of the figure. */
const carrier: [RegExp, number][] = [
  [/^(root|hip)$/, 0], [/^(torso|spine)$/, 1], [/^(chest|clavicle[LR]|backpackSocket)$/, 2], [/^(neck|head|eye[LR]|pony\d|jaw)/, 3],
  [/^(arm|elbow)L$/, 4], [/^foreArm(Twist)?L$/, 5], [/^(hand|thumb|index|middle|little|weaponSocket)(Tip)?L$/, 6],
  [/^(arm|elbow)R$/, 7], [/^foreArm(Twist)?R$/, 8], [/^(hand|thumb|index|middle|little|weaponSocket)(Tip)?R$/, 9],
  [/^(leg|knee)L$/, 10], [/^shinL$/, 11], [/^(foot|toe)L$/, 12], [/^(leg|knee)R$/, 13], [/^shinR$/, 14], [/^(foot|toe)R$/, 15],
];
/** Share of the weight and size of each body; people first, a build changes them. */
const share = [0.14, 0.13, 0.2, 0.1, 0.028, 0.018, 0.009, 0.028, 0.018, 0.009, 0.1, 0.046, 0.018, 0.1, 0.046, 0.018];

/** What a joint allows, radians in the standing frame, left side: bend about X (min, max), about Z (min, max), turn about the bone (min, max). */
export const limits: number[][] = [
  [],
  [-0.5, 0.95, -0.45, 0.45, -0.55, 0.55],
  [-0.5, 0.75, -0.45, 0.45, -0.65, 0.65],
  [-1, 0.95, -0.75, 0.75, -1.35, 1.35],
  [-3.05, 1.15, -0.8, 2.7, -1.7, 1.7],
  [-2.6, 0.05, -0.12, 0.12, -0.2, 0.2],
  // Hand: 25 degrees to the sides, 70 towards the palm, 60 back; the forearm rolls 80 each way.
  [-0.44, 0.44, -1.22, 1.05, -1.4, 1.4],
  [], [], [],
  [-2.3, 0.7, -0.5, 1.15, -0.9, 0.9],
  [-0.05, 2.65, -0.1, 0.1, -0.35, 0.35],
  [-0.95, 1.05, -0.5, 0.5, -0.55, 0.55],
  [], [], [],
];
/** An arm that carries or props keeps to what a sleeve bears, too: turned about its bone 85 degrees inwards and 60 outwards. */
export const easy: number[][] = limits.map(l => l.slice());
easy[4][4] = -1.48; easy[4][5] = 1.05;
easy[7] = [-3.05, 1.15, -2.7, 0.8, -1.05, 1.48];
for (const b of [7, 8, 9, 13, 14, 15]) {
  const [a, z, c, d, e, f] = limits[b - 3];
  limits[b] = [a, z, -d, -c, -f, -e];
}

/** A hand on a stick, for now: it can lie across the palm, so that it nearly prolongs the arm. */
export const grasp = [[-0.85, 1.2, -1.4, 1.4, -1.9, 1.9], [-0.85, 1.2, -1.4, 1.4, -1.9, 1.9]];

export type Skin = { position: ArrayLike<number>; index: ArrayLike<number>; weight: ArrayLike<number> };
export type Skeleton = {
  joints: string[]; parents: number[]; bind: number[][];
  /** Carrier body of every joint, and its turn from the bind pose to attention. */
  carrier: number[];
  toStand: number[][];
  /** Joint of every body, standing at attention, metres. */
  at: number[][];
  /** Joint relative to the joint of the parent body. */
  offset: number[][];
  /** Centre of mass relative to the body's joint. */
  com: number[][];
  mass: number[];
  inertia: number[];
  /** Inertia of everything beyond the joint, about the joint: what a muscle has to move. */
  load: number[];
  /** Outer points of every body relative to its centre, flat triples: what touches ground and walls. */
  points: number[][];
  /** Skin points against the joint, closer together, for what the eye sees. */
  shell: Float64Array[];
  /** The skin of every body all round, for whoever lays a hand on it (surface.ts). */
  rind: Float32Array[];
  /** Left and right hand with every finger: outer skin against the wrist (the first `few` are enough to touch with), what each finger joint carries of it, and its way from the joint before. */
  hands: { skin: number[]; share: number[]; fingers: (Finger & { on: number; way: number[] })[]; few: number }[];
  /** The same hands with skin all over, for the clothes beside them: a palm lies round a thigh with its middle, where no outer point is. */
  palms: { skin: number[]; share: number[]; fingers: (Finger & { on: number; way: number[] })[]; few: number }[];
  /** Limbs: the skin of the upper half in close rings. What stays of a cut limb shows it. */
  upperHalf: number[][];
  /** Rough thickness of every body. */
  radius: number[];
  /** Trousers, skirt and whatever hangs on the belt, for the hands beside them. */
  outline: Outline;
  /** How far a belly stands out past the shoulders and sleeves; 0 for most. */
  girth: number;
  /** Falls over its belly and rocks: that stands out forwards, wide hips alone do not count. */
  rocks: boolean;
  /** The belly against its joint: half its width, how high and how far ahead a hand rests on it. */
  belly: number[];
  /** A foot that lost its shoe, left and right: how the ankle and the foot move against a shoe's, so that the bare sole lies where the shoe's would. */
  bare: ({ move: number[]; turn: number[] } | undefined)[];
  total: number;
  height: number;
  thigh: number; shin: number; ankle: number; upper: number; fore: number;
  /** Hip joint above the pelvis joint (negative: below) and from the middle. */
  hipDrop: number; hipSide: number;
  /** Ankle to ball and to heel along the foot, ball height. */
  ball: number; heel: number; ballHeight: number;
  /** Tip of the shoe and its back edge from the ankle, and how far the middle of the foot is in front of the ankle. */
  tip: number; rear: number; mid: number;
  /** Inner edge of the wider shoe from its ankle. */
  inner: number;
  /** Middle of the grip in the hand, from the wrist. */
  grip: number[][];
};
/** How much of a child a body is, 0 to 1: small, and with short legs for its height. */
export const youth = (height: number, leg: number) => (1 - ease(1.2, 1.35, height)) * (1 - ease(0.34, 0.4, leg / height));
/** `kg`: 0 if nobody knows. Then it is what a body of this height, breadth and belly weighs, and a slim grown-up no less than 41 kg for each metre. */
export function buildSkeleton(joints: string[], parents: number[], bind: number[][], skin: Skin, kg: number): Skeleton {
  const J = (n: string) => joints.indexOf(n), down = [0, -1, 0], own: number[] = [];
  // Joints for hair and cloth (../life) belong to the body of the joint they hang on.
  joints.forEach((n, j) => own.push(carrier.find(([r]) => r.test(n))?.[1] ?? own[parents[j]] ?? 0));
  const turn = Array.from({ length: N }, () => [0, 0, 0, 1]);
  const lie = (b: number, from: string, to: string) => qbetween(turn[b], unit(bind[J(to)].map((v, k) => v - bind[J(from)][k])), down);
  for (const [s, i] of [['L', 0], ['R', 1]] as const) {
    lie(B.arm[i], 'arm' + s, 'foreArm' + s);
    lie(B.fore[i], 'foreArm' + s, 'hand' + s);
    lie(B.hand[i], 'hand' + s, 'middle' + s);
    lie(B.leg[i], 'leg' + s, 'shin' + s);
    lie(B.shin[i], 'shin' + s, 'foot' + s);
  }
  const from = jointOf.map(n => bind[J(n)]), offset = from.map((p, b) => (b ? qrot([0, 0, 0], turn[parentOf[b]], p.map((v, k) => v - from[parentOf[b]][k])) as number[] : [0, 0, 0]));
  const at: number[][] = [];
  const ankle = from[B.foot[0]][1], thigh = Math.hypot(...offset[B.shin[0]]), shin = Math.hypot(...offset[B.foot[0]]);
  at[0] = [0, ankle + thigh + shin - offset[B.leg[0]][1], 0];
  for (let b = 1; b < N; b++) at[b] = offset[b].map((v, k) => v + at[parentOf[b]][k]);
  // Skin at attention, by the body that carries most of it.
  const clouds: number[][][] = Array.from({ length: N }, () => []), worn: number[][][] = Array.from({ length: N }, () => []), v = [0, 0, 0], hanging = joints.map(n => /^(pony|hair|skirt|sash|ribbon|cord)/.test(n));
  const source = new Map<number[], number>();
  const gather = (need: number, only?: number) => {
   for (let i = 0; i < skin.position.length / 3; i++) {
    const sum = new Array(N).fill(0);
    let loose = 0;
    for (let k = 0; k < 4; k++) {
      const j = skin.index[i * 4 + k];
      sum[own[j]] += skin.weight[i * 4 + k];
      if (hanging[j]) loose += skin.weight[i * 4 + k];
    }
    const b = sum.indexOf(Math.max(...sum));
    if (need === 0.4 && (b === B.hip || b === B.belly || b === B.leg[0] || b === B.leg[1])) worn[b].push(qrot([0, 0, 0], turn[b], [0, 1, 2].map(k => skin.position[i * 3 + k] - from[b][k])) as number[]);
    if (sum[b] < need || loose > 0.3 || (only !== undefined && b !== only)) continue;
    for (let k = 0; k < 3; k++) v[k] = skin.position[i * 3 + k] - from[b][k];
    // Skin above the waist goes with hip and belly; what goes with the hip alone up there is worn on a belt, and no part of the body.
    if (b === 0 && v[1] > offset[1][1] && sum[0] > 0.98) continue;
    const p = qrot([0, 0, 0], turn[b], v) as number[];
    clouds[b].push(p); source.set(p, i);
   }
  };
  gather(0.4);
  // Rings around the upper half of the bone, closer than the shell: folds of a sleeve included.
  const upper = clouds.map((c, b) => {
    if (b < 4 || (b - 4) % 3 === 2 || !c.length) return [];
    const long = -offset[b + 1][1] * 0.6, rings: number[] = [];
    for (let n = 0; n < 4; n++) {
      const slice = c.filter(p => (n === 0 || -p[1] > (n / 4) * long) && -p[1] <= ((n + 1) / 4) * long);
      for (let k = 0; slice.length && k < 12; k++) { const x = Math.cos((k * Math.PI) / 6), z = Math.sin((k * Math.PI) / 6); rings.push(...slice.reduce((best, p) => (p[0] * x + p[2] * z > best[0] * x + best[2] * z ? p : best))); }
    }
    return rings;
  });
  clouds.forEach((_, b) => (clouds[b] = []));
  gather(0.6);
  // Shorts share their weight between hip and legs.
  for (let b = 0; b < N; b++) if (clouds[b].length < 60) { clouds[b] = []; gather(0.34, b); }
  const quantile = (list: number[], q: number) => list.sort((a, b) => a - b)[Math.floor(q * (list.length - 1))] ?? 0;
  // How far the trunk stands out past the shoulder joints, more than a sleeve is thick: a belly the arms have to go around.
  const side = Math.abs(at[B.arm[0]][0]), wide = [0, 1].flatMap(b => clouds[b].filter(p => p[1] + from[b][1] > at[0][1] - 0.1 * at[3][1]).map(p => p[0] + from[b][0]));
  // Where one side stands out much further something hangs there, a bag or a holster: that is no belly, and the arms do not stand off for it.
  const far = [1, -1].map(m => quantile(wide.map(x => m * x).filter(x => x > 0), 0.98)), girth = Math.max(0, (Math.abs(far[0] - far[1]) > 0.03 ? Math.min(...far) : quantile(wide.map(Math.abs), 0.98)) - 1.2 * side);
  // Broad hip joints for the length of the legs and a belly: what a body weighs for its height.
  const height = Math.max(...clouds[3].map(p => p[1] + at[3][1]), 1), breadth = offset[10][0] / (thigh + shin);
  const weight = kg || Math.max(height ** 3 * (9.4 + 39 * breadth + 10 * ease(0.015, 0.045, girth / height) * ease(0.19, 0.25, breadth)), 41 * height * (1 - youth(height, thigh + shin + ankle)));
  const com: number[][] = [], points: number[][] = [], shell: Float64Array[] = [], radius: number[] = [], inertia: number[] = [], mass: number[] = [];
  const next: Record<number, number> = { 4: 5, 5: 6, 7: 8, 8: 9, 10: 11, 11: 12, 13: 14, 14: 15 };
  for (let b = 0; b < N; b++) {
    const c = clouds[b].length ? clouds[b] : [[0, 0, 0]], box = [0, 1, 2].map(k => [quantile(c.map(p => p[k]), 0.02), quantile(c.map(p => p[k]), 0.98)]);
    const middle = box.map(([a, z]) => (a + z) / 2);
    if (next[b]) { middle[0] = 0; middle[2] = 0; middle[1] = offset[next[b]][1] * 0.45; }
    // A backpack is light: the weight of the trunk stays in the trunk.
    if (b === B.chest) middle[2] = Math.max(middle[2], -0.02);
    com[b] = middle;
    mass[b] = share[b] * weight;
    const size = box.map(([a, z]) => z - a), mean = Math.hypot(...size);
    radius[b] = [size[0], size[1], size[2]].sort((x, y) => x - y)[next[b] ? 0 : 1] / 2;
    // Same in all directions, a little heavy for thin parts: they then never spin about their own length.
    inertia[b] = mass[b] * Math.max(mean * mean * 0.075, (0.05 * at[0][1]) ** 2);
    const out: number[][] = [];
    const add = (d: number[]) => {
      let best = c[0], reach = -Infinity;
      for (const p of c) {
        const r = p[0] * d[0] + p[1] * d[1] + p[2] * d[2];
        if (r > reach) { reach = r; best = p; }
      }
      if (!out.some(p => Math.hypot(p[0] - best[0], p[1] - best[1], p[2] - best[2]) < 0.018 * at[0][1])) out.push(best);
    };
    if (b === 12 || b === 15) {
      for (const d of [[0, 0.4, 1], [0, 1, 0.5], [-1, 0.2, 0.5], [1, 0.2, 0.5], [0, 0.2, -1]]) add(d);
      for (const x of [-1, 1]) for (const z of [-1, 0.2, 1]) add([x * 0.35, -1, z * 0.5]);
    }
    else if (next[b]) {
      // Limbs: rings at both ends.
      for (const y of [-1, 1]) for (let k = 0; k < 4; k++) add([Math.cos((k * Math.PI) / 2), y * 0.6, Math.sin((k * Math.PI) / 2)]);
    } else {
      for (let k = 0; k < 8; k++) for (const y of b === 6 || b === 9 ? [-0.9, 0.1] : [-0.7, 0.5]) add([Math.cos((k * Math.PI) / 4), y, Math.sin((k * Math.PI) / 4)]);
      // A hand touches with its finger tips too.
      if (b === 6 || b === 9) for (const d of [[0, -1, 0], [0.5, -1, 0], [-0.5, -1, 0], [0, -1, 0.5], [0, -1, -0.5]]) add(d);
      add([0, 1, 0]);
    }
    // For the eye a closer net: what shows below the ground is lifted out when it is drawn.
    const net: number[][] = [];
    for (const y of [-1, -0.45, 0, 0.45, 1]) for (let k = 0; k < (Math.abs(y) === 1 ? 1 : 10); k++) {
      const a = (k * Math.PI) / 5, w = Math.sqrt(1 - y * y), d = [Math.cos(a) * w, y, Math.sin(a) * w];
      // Long parts in slices, or only their ends would count.
      const l = box[1][1] - box[1][0], cut = next[b] ? [0, 0.33, 0.66] : [0];
      for (const from of cut) {
        let best: number[] | undefined, reach = -Infinity;
        for (const p of c) {
          if (cut.length > 1 && (p[1] < box[1][0] + from * l || p[1] > box[1][0] + (from + 0.34) * l)) continue;
          const q = p[0] * d[0] + p[1] * d[1] + p[2] * d[2];
          if (q > reach) { reach = q; best = p; }
        }
        if (best && !net.some(p => Math.hypot(p[0] - best![0], p[1] - best![1], p[2] - best![2]) < 0.012 * at[0][1])) net.push(best);
      }
    }
    shell[b] = Float64Array.from(net.flat());
    // Trunk, head and thighs touch with every point the eye has (nose, ears, hair), or the drawn neck would have to hide the difference.
    points[b] = (b < 4 || b === B.leg[0] || b === B.leg[1] ? net : out).flatMap(p => p.map((x, k) => x - com[b][k]));
  }
  // A closed hand has other outer points than an open one: both count, each moved by its fingers.
  const palms: Skeleton['palms'] = [], hands = B.hand.map(b => {
    const mine = joints.flatMap((n, j) => (own[j] === b && fingerOf(n) ? [j] : [])).sort((x, y) => fingerOf(joints[x])!.tip - fingerOf(joints[y])!.tip);
    const fingers = mine.map(j => ({ ...fingerOf(joints[j])!, on: mine.indexOf(parents[j]), way: qrot([0, 0, 0], turn[b], bind[j].map((x, k) => x - (mine.includes(parents[j]) ? bind[parents[j]] : from[b])[k])) as number[] }));
    const carried = (p: number[]) => {
      const i = source.get(p), out = mine.map(() => 0);
      if (i !== undefined) for (let k = 0; k < 4; k++) { const f = mine.indexOf(skin.index[i * 4 + k]); if (f >= 0) out[f] += skin.weight[i * 4 + k]; }
      return out;
    };
    const all = { skin: clouds[b].flat(), share: clouds[b].flatMap(carried), fingers, few: 0 }, best = new Set<number>();
    let few = 0;
    // First the few that touch, then the closer net for the eye.
    for (const [curl, rows, round] of [[0.35, [-0.9, 0.1], 8], [0.35, [-1, -0.7, -0.3, 0.1, 0.5], 12], [0, [-1, -0.7, -0.3, 0.1, 0.5], 12]] as const) {
      const c = closed(all, curl);
      for (const y of rows) for (let k = 0; k < round; k++) {
        const a = (k * 2 * Math.PI) / round, w = Math.sqrt(1 - y * y), dx = Math.cos(a) * w, dz = Math.sin(a) * w;
        let far = -Infinity, at = -1;
        for (let i = 0; i < c.length; i += 3) { const r = c[i] * dx + c[i + 1] * y + c[i + 2] * dz; if (r > far) { far = r; at = i / 3; } }
        if (at >= 0) best.add(at);
      }
      few ||= best.size;
    }
    // The palm of a giant is wider than what it lies on: no place of it further than 5 cm from one that is looked at.
    const p = all.skin;
    for (let i = 0; i < p.length; i += 3) if (![...best].some(k => (p[k * 3] - p[i]) ** 2 + (p[k * 3 + 1] - p[i + 1]) ** 2 + (p[k * 3 + 2] - p[i + 2]) ** 2 < 0.0025)) best.add(i / 3);
    const n = mine.length, take = (some: Set<number>) => ({ skin: [...some].flatMap(i => p.slice(i * 3, i * 3 + 3)), share: [...some].flatMap(i => all.share.slice(i * n, i * n + n)), fingers, few }), dense = new Set(best), near = (0.11 * (offset[b][1] ** 2 + offset[b][2] ** 2) ** 0.5) ** 2;
    for (let i = 0; i < p.length; i += 3) if (![...dense].some(k => (p[k * 3] - p[i]) ** 2 + (p[k * 3 + 1] - p[i + 1]) ** 2 + (p[k * 3 + 2] - p[i + 2]) ** 2 < near)) dense.add(i / 3);
    palms.push(take(dense));
    return take(best);
  });
  const load = at.map((joint, b) => {
    let sum = 0;
    for (let i = b; i < N; i++) {
      let p = i;
      while (p > b) p = parentOf[p];
      if (p === b) sum += inertia[i] + mass[i] * at[i].reduce((n, x, k) => n + (x + com[i][k] - joint[k]) ** 2, 0);
    }
    return sum;
  });
  const round = clouds[1].map(p => [p[0], p[1], p[2]]), rest = at[2][1] - at[1][1], band = round.filter(p => Math.abs(p[1] - rest * 0.45) < rest * 0.35 && Math.abs(p[0]) < 0.6 * side), belly = [quantile(round.map(p => Math.abs(p[0])), 0.98), rest * 0.45, quantile(band.map(p => p[2]), 0.95)];
  const footZ = from[B.foot[0]][2], toe = bind[J('toeL')], heel = clouds[12].length ? -Math.min(...clouds[12].filter(p => p[1] < -ankle * 0.6).map(p => p[2])) : 0.05;
  const front = clouds[12].length ? Math.max(...clouds[12].filter(p => p[1] < -ankle * 0.6).map(p => p[2])) : ankle * 2;
  const bare = [12, 15].map(b => {
    const zb = toe[2] - footZ, zh = -heel * 0.7, gap = (z: number, d: number) => Math.min(...clouds[b].filter(p => Math.abs(p[2] - z) < d).map(p => p[1])) + ankle, h = gap(zh, heel * 0.4), f = gap(zb, zb * 0.25);
    if (!(Math.max(h, f) > 0.004 && Number.isFinite(h + f))) return undefined;
    const a = -Math.atan2(h - f, zb - zh), sn = Math.sin(a), cs = Math.cos(a), y = f - ankle;
    return { move: [0, -ankle - (y * cs - zb * sn), zb - (y * sn + zb * cs)], turn: [Math.sin(a / 2), 0, 0, Math.cos(a / 2)] };
  });
  const grip = ['L', 'R'].map((s, i) => qrot([0, 0, 0], turn[B.hand[i]], bind[J('weaponSocket' + s)].map((x, k) => x - bind[J('hand' + s)][k])) as number[]);
  const inner = Math.max(0.02, ...clouds[12].map(p => -p[0]), ...clouds[15].map(p => p[0]));
  return {
    inner, girth, rocks: belly[2] - 0.8 * radius[2] > 0.45 * (at[2][1] - at[0][1]), belly, bare, joints, parents, bind, carrier: own, toStand: own.map(b => turn[b].slice()), at, offset, com, mass, inertia, load, points, shell, rind: clouds.map(rind), hands, palms, outline: outline(worn), upperHalf: upper, radius, grip,
    total: mass.reduce((a, b) => a + b, 0), height, thigh, shin, ankle,
    upper: Math.hypot(...offset[5]), fore: Math.hypot(...offset[6]), hipDrop: offset[10][1], hipSide: offset[10][0],
    ball: toe[2] - footZ, heel: clamp(heel, 0.02, 1) * 0.85, tip: front, rear: heel, mid: (toe[2] - footZ - heel) / 2, ballHeight: toe[1],
  };
}
/** Outer skin of a hand closed by `curl`, against the wrist, as Skinning draws it. */
export function closed(hand: Skeleton['hands'][number], curl: number, out: Float64Array = new Float64Array(hand.skin.length)) {
  const { skin, share, fingers } = hand, n = fingers.length, now: number[][] = [], was: number[][] = [], turned = [0, 0, 0];
  const about = (o: number[], angle: number, p: ArrayLike<number>) => { const c = Math.cos(angle), s = Math.sin(angle); o[0] = p[0] * c - p[1] * s; o[1] = p[0] * s + p[1] * c; o[2] = p[2]; return o; };
  const angle = fingers.map(f => closing(f, curl));
  fingers.forEach((f, j) => {
    const base = f.on < 0 ? [0, 0, 0] : now[f.on], before = f.on < 0 ? [0, 0, 0] : was[f.on];
    about(turned, f.on < 0 ? 0 : angle[f.on], f.way);
    now[j] = base.map((x, k) => x + turned[k]); was[j] = before.map((x, k) => x + f.way[k]);
  });
  // Hundreds of points, at worst in every tick: written out, nothing is made anew for a point.
  const cos = angle.map(Math.cos), sin = angle.map(Math.sin);
  for (let i = 0, k = 0; i < skin.length; i += 3, k += n) {
    const x = skin[i], y = skin[i + 1], z = skin[i + 2];
    let rest = 1, ox = 0, oy = 0, oz = 0;
    for (let j = 0; j < n; j++) {
      const w = share[k + j];
      if (!w) continue;
      rest -= w;
      const from = was[j], to = now[j], dx = x - from[0], dy = y - from[1];
      ox += w * (to[0] + (dx * cos[j] - dy * sin[j])); oy += w * (to[1] + (dx * sin[j] + dy * cos[j])); oz += w * (to[2] + (z - from[2]));
    }
    out[i] = ox + rest * x; out[i + 1] = oy + rest * y; out[i + 2] = oz + rest * z;
  }
  return out;
}
export { qconj };
