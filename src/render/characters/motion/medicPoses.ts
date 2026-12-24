import { Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip } from '../crowdClipNames';
import { ease, pulse } from './pose';
import { layLap, layPanel, sinkSkirt } from './apron';
import { counterContact } from './rescue';
import { lyingAt } from './restLimbs';
import { puppet, type Rig } from './slightAlpha';
import { allFours, figure, halfKneel, stepThrough, turn, type Body } from './turnoutPoses';

/**
 * The paramedic's own rows on top of the turnout and flight passes: she crawls on flat palms with her insteps down. Runs once per loaded bake.
 */
const last = framesPerClip - 1;
/** Rows that still outrun the frame rate, with the width in samples of their easing. */
const eased: Record<string, number> = {
  'civ-startle': 2.2,
  'npc-sign': 1.8,
  shoot: 1.6,
  'npc-glance': 1.5,
  die: 1.6,
  knockdown: 1.6,
  'death-back': 1.6,
};

export function poseMedic(clip: CrowdClip, matrices: Float32Array, names: readonly string[], points: number[][]): void {
  const rig = puppet(clip, matrices),
    body = figure(rig, clip.parts, points);
  const first = (name: string) => names.indexOf(name) * framesPerClip;
  for (const [name, width] of Object.entries(eased)) rig.soften(first(name), width);
  for (const name of names) {
    const fallen = /^(die|knockdown|death-back)$/.test(name),
      hit = /^(hurt|stagger-)/.test(name),
      seat = /^npc-(sit|stand-up)/.test(name);
    const hug = name === 'npc-hug';
    if (!fallen && !hit && !seat && !hug) continue;
    rig.load(first(name));
    const opening = body.shape();
    for (let f = 0; f <= last; f++) {
      const t = f / last;
      rig.load(first(name) + f);
      if (fallen) body.floor(1);
      // The blow runs out into the stance it began in.
      if (hit) {
        body.blend(opening, ease(0.5, 1, t));
        reel(rig, body, t, name === 'hurt' ? 0 : name === 'stagger-left' ? -1 : 1);
      }
      if (hug) embrace(rig, body, t);
      if (seat) sit(rig, name, t);
      rig.store(first(name) + f);
    }
  }
  for (const name of ['shoot', 'ally-swing']) brace(rig, body, first(name), name === 'ally-swing');
  for (let f = 0; f <= last; f++) {
    rig.load(first('crawl') + f);
    crawl(rig, body, f / last);
    rig.store(first('crawl') + f);
  }
}

/** Rosa moves as the paramedic does. Her trousers pile up under the knee and bend with it, so on hands and knees they reach lower
 * than the joints alone tell: she kneels that much higher, and her palms come down to the road. */
export function poseRosa(clip: CrowdClip, matrices: Float32Array, names: readonly string[], points: number[][]): void {
  poseMedic(clip, matrices, names, points);
  const rig = puppet(clip, matrices),
    start = names.indexOf('crawl') * framesPerClip;
  for (let f = 0; f <= last; f++) {
    rig.load(start + f);
    const feet = ['footL', 'footR'].map(name => ({ at: rig.at(name), facing: rig.facing(name) })),
      hands = ['handL', 'handR'].map(name => ({ at: rig.at(name), facing: rig.facing(name) }));
    const hip = rig.nodes.get('hip')!;
    hip.position.y += kneeRise;
    // Her chest comes down with the palms, her gaze stays level.
    hip.quaternion.premultiply(turn(0, 0, -chestDip));
    rig.nodes.get('head')!.quaternion.multiply(turn(0, 0, chestDip));
    hip.updateMatrixWorld(true);
    for (const [i, leg] of rig.legs.entries()) leg.solve(feet[i].at.add(new Vector3(0, kneeRise, 0)), new Vector3(0.6, -1, i ? 0.2 : -0.2), feet[i].facing, 1, true);
    for (const [i, arm] of rig.arms.entries()) arm.solve(hands[i].at.sub(new Vector3(0, palmDrop, 0)), new Vector3(-0.8, 0.3, i ? 1 : -1), hands[i].facing, 1, true);
    rig.store(start + f);
  }
}
const kneeRise = 0.018,
  palmDrop = 0.04,
  chestDip = 0.12;

/** The little brother crawls on hands and knees as she does; his other rows stay the shared ones. */
export function poseCrawl(clip: CrowdClip, matrices: Float32Array, names: readonly string[], points: number[][], turnUps = false, hips?: number): void {
  const rig = puppet(clip, matrices),
    body = figure(rig, clip.parts, points),
    start = names.indexOf('crawl') * framesPerClip;
  for (let f = 0; f <= last; f++) {
    rig.load(start + f);
    body.set(allFours(body, f / last, 1));
    body.floor(0);
    // The far tiers have no knees to rest on: `hips` keeps them as high as the near one.
    if (hips) {
      rig.nodes.get('hip')!.position.y += hips - rig.at('hip').y;
      body.refresh();
    }
    // As bracePalms bends them, so his short arms never flip when a strike or a lean leans on them.
    crawl(rig, body, f / last, [-0.6, 1.2, 1], turnUps);
    rig.store(start + f);
  }
  rig.soften(start, 0.8);
}

/** A resident rises infected from where he fell: onto hands and knees, over one shoe, up. */
export function poseInfectedRise(clip: CrowdClip, matrices: Float32Array, names: readonly string[], points: number[][]): void {
  const rig = puppet(clip, matrices),
    body = figure(rig, clip.parts, points),
    row = (name: string) => names.indexOf(name) * framesPerClip;
  const stored = (frame: number) => {
    rig.load(frame);
    return body.shape();
  };
  const standing = stored(row('idle')),
    rise = row('infection-rise'),
    fallen = stored(row('infection-collapse') + last),
    ending = stored(rise + last);
  const knees = allFours(body, 0, 0),
    size = Math.min(1, standing.get('hip')!.p.y / 0.58),
    kneeling = halfKneel(body, standing, size);
  for (let f = 0; f <= last; f++) {
    const t = f / last,
      up = ease(0.4, 0.66, t);
    body.set(fallen);
    body.blend(knees, ease(0.04, 0.38, t));
    body.blend(kneeling, up);
    if (up > 0 && up < 1) stepThrough(rig, up, size);
    body.blend(ending, ease(0.66, 0.98, t));
    body.sway(0.05 * pulse(0.05, 0.3, 0.6, t) * Math.sin(t * 41));
    body.floor(1 - ease(0.05, 0.4, t));
    rig.store(rise + f);
  }
  rig.soften(rise, 0.8);
}

/** The same crawl for a figure in trousers with deep turn-ups: they bear on the road, not the insteps. */
export function poseTrouserCrawl(clip: CrowdClip, matrices: Float32Array, names: readonly string[], points: number[][]): void {
  poseCrawl(clip, matrices, names, points, true);
  liftSoles(clip, matrices, names, soleLifts);
}

function liftSoles(clip: CrowdClip, matrices: Float32Array, names: readonly string[], table: typeof soleLifts): void {
  const rig = puppet(clip, matrices);
  for (const [name, lifts] of Object.entries(table))
    for (let f = 0; f <= last; f++) {
      const row = names.indexOf(name) * framesPerClip + f,
        x = (f / last) * (lifts[0].length - 1),
        i = Math.min(lifts[0].length - 2, Math.floor(x));
      rig.load(row);
      for (const [side, leg] of rig.legs.entries()) {
        const foot = 'foot' + 'LR'[side],
          rise = (lifts[side][i] + (lifts[side][i + 1] - lifts[side][i]) * (x - i)) / 1000;
        if (rise) leg.solve(rig.at(foot).add(new Vector3(0, rise, 0)), new Vector3(1, 0.5, side ? 0.2 : -0.2), rig.facing(foot), 1, true);
      }
      rig.store(row);
    }
}

/**
 * How far her thick soles sink on the way to a seat, left and right, in millimetres at even steps of the clip.
 * Measured on the drawn figure: these rows get their hip height only when they are placed.
 */
const soleLifts: Record<string, readonly [readonly number[], readonly number[]]> = {
  'npc-sit': [
    [28, 28],
    [0, 0],
  ],
  'npc-sit-down': [
    [0, 0, 0, 3, 8, 16, 27, 44, 61, 50, 28],
    [0, 0, 0, 8, 18, 28, 36, 42, 47, 25, 0],
  ],
  'npc-stand-up': [
    [28, 46, 38, 18, 20, 31, 34, 24, 8, 0, 0],
    [0, 28, 41, 30, 31, 39, 38, 26, 9, 0, 0],
  ],
};

/** The depot clerk crawls like him and has the paramedic's thick soles, which would sink on a seat. */
export function poseClerk(clip: CrowdClip, matrices: Float32Array, names: readonly string[], points: number[][], turnUps = false): void {
  poseCrawl(clip, matrices, names, points, turnUps);
  const rig = puppet(clip, matrices);
  for (const [i, name] of names.entries()) {
    if (!name.startsWith('npc-sit@')) continue;
    for (let f = 0; f <= last; f++) {
      rig.load(i * framesPerClip + f);
      sit(rig, name, f / last);
      rig.store(i * framesPerClip + f);
    }
  }
}

/** The depot clerk also has an apron to lay over her lap. */
export function poseDepotClerk(clip: CrowdClip, matrices: Float32Array, names: readonly string[], points: number[][]): void {
  poseClerk(clip, matrices, names, points);
  layLap(clip, matrices, names);
}

/** Seated, her hands lie on her thighs; waiting, she holds her sturdy arms a little out, elbows bent. */
function restHands(clip: CrowdClip, matrices: Float32Array, names: readonly string[]): void {
  const rig = puppet(clip, matrices);
  for (const [i, name] of names.entries()) {
    const seat = /^npc-sit/.test(name) || name === 'npc-stand-up',
      waiting = name === 'idle' || name === 'npc-look-around';
    if (!seat && !waiting) continue;
    for (let f = 0; f <= last; f++) {
      const t = f / last,
        share = name === 'npc-sit-down' ? ease(0.55, 1, t) : name === 'npc-stand-up' ? 1 - ease(0, 0.45, t) : 1;
      if (!share) continue;
      rig.load(i * framesPerClip + f);
      for (const [j, arm] of rig.arms.entries()) {
        const side = 'LR'[j],
          k = j ? 1 : -1;
        if (seat) {
          const hip = rig.at('leg' + side),
            goal = rig.at('shin' + side).sub(hip).multiplyScalar(0.62).add(hip).add(new Vector3(-0.03, 0.165, 0.035 * k));
          arm.solve(goal, new Vector3(-0.8, -0.1, k), palmDown(k, -0.25), share, true);
        } else {
          const hand = rig.at('hand' + side);
          arm.solve(hand.add(new Vector3(0.03, 0.055, 0.045 * k)), new Vector3(-0.7, 0, k), rig.facing('hand' + side), 1, true);
        }
      }
      rig.store(i * framesPerClip + f);
    }
  }
}

/** Mrs Alvarez has the turn-ups and soles of the woman with the round glasses, and an apron that lies over her lap. */
export function poseGardener(clip: CrowdClip, matrices: Float32Array, names: readonly string[], points: number[][]): void {
  poseTrouserCrawl(clip, matrices, names, points);
  restHands(clip, matrices, names);
  layPanel(clip, matrices);
}

/** Face down, no lower leg stays up in the air: the knees open as far as the road lets them. */
function stretchShins(clip: CrowdClip, matrices: Float32Array, names: readonly string[], points: number[][]): void {
  const rig = puppet(clip, matrices),
    { lowest, refresh } = figure(rig, clip.parts, points),
    shins = ['shinL', 'shinR'].map(name => rig.nodes.get(name)!);
  rig.load(names.indexOf('idle') * framesPerClip);
  const straight = shins.map(shin => shin.quaternion.clone());
  for (const name of ['death-crumple', 'infection-collapse', 'infection-rise']) {
    const first = names.indexOf(name) * framesPerClip;
    for (let frame = first; frame <= first + last; frame++) {
      const rising = name === 'infection-rise' ? ease(0, 0.2, (frame - first) / last) : 0,
        lying = lyingAt({ ...clip, matrices }, frame) * (1 - rising);
      if (!lying) continue;
      rig.load(frame);
      shins.forEach((shin, i) => {
        const bent = shin.quaternion.clone(),
          foot = i ? 'footR' : 'footL',
          floor = Math.min(0, lowest(foot));
        let open = 0;
        for (let step = lying / 2; step > lying / 200; step /= 2) {
          shin.quaternion.slerpQuaternions(bent, straight[i], open + step);
          refresh();
          if (lowest(foot) >= floor) open += step;
        }
        shin.quaternion.slerpQuaternions(bent, straight[i], open);
        refresh();
      });
      rig.store(frame);
    }
  }
}

/** The woman in the cat shirt crawls like him, and her skirt sinks onto her lap. */
export function poseSkirt(clip: CrowdClip, matrices: Float32Array, names: readonly string[], points: number[][]): void {
  poseCrawl(clip, matrices, names, points);
  if (clip.drapedSkirt) stretchShins(clip, matrices, names, points);
  sinkSkirt(clip, matrices);
}

const seatedMia: (typeof soleLifts)[string] = [
  [16, 16],
  [0, 0],
];
/** Mia's own soles on the way to a seat and off it, measured as above. */
const miaSoles: typeof soleLifts = {
  'npc-sit-down': [
    [0, 0, 0, 8, 9, 4, 0, 0, 0, 0, 0],
    [0, 0, 0, 10, 13, 6, 0, 0, 0, 0, 0],
  ],
  'npc-stand-up': [
    [0, 0, 0, 0, 2, 18, 29, 24, 7, 0, 0],
    [0, 0, 0, 0, 2, 17, 29, 24, 7, 0, 0],
  ],
  ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => ['npc-sit@' + i, seatedMia] as const)),
};

/** Mia also has a skirt, and thick soles that would sink on a seat. */
export function poseMia(clip: CrowdClip, matrices: Float32Array, names: readonly string[], points: number[][]): void {
  poseCrawl(clip, matrices, names, points, false, 0.455);
  liftSoles(clip, matrices, names, miaSoles);
  sinkSkirt(clip, matrices);
}

/** The blow goes through the trunk: hips give way, chest and head follow, both arms swing out. The boots hold. */
function reel(rig: Rig, body: Body, t: number, side: number) {
  const feet = ['footL', 'footR'].map(name => ({ at: rig.at(name), facing: rig.facing(name) }));
  const push = pulse(0, 0.36, 1, t),
    whip = pulse(0.06, 0.48, 1, t);
  const node = (name: string) => rig.nodes.get(name)!;
  node('hip').position.add(new Vector3(-0.045, -0.035, 0.05 * side).multiplyScalar(push));
  node('hip').quaternion.multiply(turn(0.1 * side * push, 0, 0.05 * push));
  node('torso').quaternion.multiply(turn(0.18 * side * push, 0.16 * side * push, (side ? 0.12 : -0.26) * push));
  node('head').quaternion.multiply(turn(0.15 * side * whip, 0, (side ? 0.1 : 0.16) * whip));
  node('armL').quaternion.premultiply(turn(0.45 * push, 0, 0));
  node('armR').quaternion.premultiply(turn(-0.45 * push, 0, 0));
  body.refresh();
  for (const [i, leg] of rig.legs.entries()) leg.solve(feet[i].at, new Vector3(1, 0.1, i ? 0.22 : -0.22), feet[i].facing, 1, true);
}

/** Both arms closed in a ring before her chest, one glove over the other, head laid on a shoulder. */
function embrace(rig: Rig, body: Body, t: number) {
  const squeeze = pulse(0.05, 0.5, 0.95, t);
  const node = (name: string) => rig.nodes.get(name)!;
  node('torso').quaternion.copy(turn(0.05 * squeeze, 0, -0.16 - 0.05 * squeeze));
  node('head').quaternion.copy(turn(0.26 + 0.05 * squeeze, 0.18, 0.02));
  body.refresh();
  for (const [i, arm] of rig.arms.entries()) {
    const k = i ? 1 : -1;
    const goal = new Vector3(0.36 - 0.04 * squeeze + 0.02 * i, 0.98 - 0.09 * i, k * (0.045 - 0.02 * squeeze));
    arm.solve(goal, new Vector3(0.35, -0.25, k), turn(0, k * 1.35, 0).multiply(turn(0, 0, Math.PI / 2)), 1, true);
  }
}

/** Her thick soles would sink into the road by this much on a seat. */
function sit(rig: Rig, name: string, t: number) {
  const weight = name === 'npc-sit-down' ? ease(0, 1, t) : name === 'npc-stand-up' ? 1 - ease(0, 1, t) : 1;
  const rise = (name.startsWith('npc-sit@') ? 0.0145 : 0.0235) * weight;
  for (const [i, leg] of rig.legs.entries()) {
    const foot = 'foot' + 'LR'[i];
    leg.solve(rig.at(foot).add(new Vector3(0, rise, 0)), new Vector3(1, 0.5, i ? 0.2 : -0.2), rig.facing(foot), 1, true);
  }
}

/** Moment, then trunk (hip x, y, pitch, turn; chest and head pitch, lean on the right palm), boots (x, y, z, pitch) and palms (x, y, z). */
type Key = { t: number; trunk: number[]; bootL: number[]; bootR: number[]; palmL: number[]; palmR: number[] };
const parts = ['trunk', 'bootL', 'bootR', 'palmL', 'palmR'] as const;

/** Smooth course through all keys: no stop at each of them. */
function course(keys: Key[], t: number): Key {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const [a, b, c, d] = [keys[Math.max(0, i - 1)], keys[i], keys[i + 1], keys[Math.min(keys.length - 1, i + 2)]];
  const h = c.t - b.t,
    u = Math.min(1, Math.max(0, (t - b.t) / h));
  const at = { t } as Key;
  for (const part of parts)
    at[part] = b[part].map((v, k) => {
      const w = c[part][k];
      // No overshoot: a boot that stands on both sides of a key stays where it is.
      const slope = (p: number, q: number, r: number, dp: number, dr: number) => ((q - p) * (r - q) <= 0 ? 0 : (r - p) / (dp + dr));
      const m = i ? slope(a[part][k], v, w, b.t - a.t, h) * h : 0,
        n = i + 2 < keys.length ? slope(v, w, d[part][k], h, d.t - c.t) * h : 0;
      const [u2, u3] = [u * u, u * u * u];
      return (2 * u3 - 3 * u2 + 1) * v + (u3 - 2 * u2 + u) * m + (3 * u2 - 2 * u3) * w + (u3 - u2) * n;
    });
  return at;
}

/** A palm flat on the road; `out` turns the fingers from straight ahead to the outside. */
export function palmDown(k: number, out: number) {
  return turn(0, -k * out, 0)
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -k * 1.5))
    .multiply(turn(0, 0, 1.5));
}

/** Left boot ahead, right boot back, knees soft. The counter blow goes up beside her head and down in front of her. */
function brace(rig: Rig, body: Body, start: number, blow: boolean) {
  rig.load(start);
  const feet = ['footL', 'footR'].map(name => rig.at(name));
  const ways = [
    [0, 0.22, -0.16, 0.04],
    [0.62 * counterContact, -0.06, 0.2, 0.2],
    [0.82 * counterContact, 0.12, 0.24, 0.12],
    [1.06 * counterContact, 0.34, -0.04, -0.06],
    [1.5 * counterContact, 0.2, -0.24, -0.16],
    [1, 0.22, -0.16, 0.04],
  ].map(([t, ...p]) => ({ t, trunk: p, bootL: [], bootR: [], palmL: [], palmR: [] }));
  for (let f = 0; f <= last; f++) {
    const t = f / last;
    rig.load(start + f);
    rig.nodes.get('hip')!.position.y -= 0.045;
    body.refresh();
    for (const [i, leg] of rig.legs.entries())
      leg.solve(
        feet[i].clone().add(new Vector3(i ? -0.045 : 0.045, 0, i ? 0.02 : -0.02)),
        new Vector3(1, 0.1, i ? 0.4 : -0.15),
        turn(0, i ? -0.45 : 0.05, 0),
        1,
        true,
      );
    if (blow) {
      const [x, y, z] = course(ways, t).trunk,
        shoulder = rig.at('armR'),
        chop = pulse(0.7 * counterContact, 1.1 * counterContact, 1, t);
      rig.arms[1].solve(shoulder.add(new Vector3(x, y, z)), new Vector3(-0.4, -0.5, 1), turn(0.2, 0.3, 1.9 - 0.9 * chop), 1, true);
      rig.arms[0].solve(rig.at('armL').add(new Vector3(0.24, -0.12, 0.07)), new Vector3(-0.4, -0.7, -1), turn(-0.5, 0.5, 1.6), 1, true);
    }
    rig.store(start + f);
  }
}

/** Palms pressed flat, shins and insteps along the road. `elbow` is where the right one points. */
function crawl(rig: Rig, body: Body, t: number, elbow = [-0.8, 0.3, 1], turnUps = false) {
  for (const [i, arm] of rig.arms.entries()) {
    const k = i ? 1 : -1,
      hand = 'hand' + 'LR'[i],
      phase = (t + 0.5 * i) % 1,
      lift = phase > 0.6 ? pulse(0.6, 0.8, 1, phase) : 0;
    const goal = rig.at(hand);
    for (let n = 0; n < 3; n++) {
      arm.solve(goal, new Vector3(elbow[0], elbow[1], k * elbow[2]), palmDown(k, 0.12).multiply(turn(0, 0, -0.5 * lift)), 1, true);
      goal.y += 0.006 + 0.07 * lift - body.lowest(hand);
    }
  }
  for (const [i, leg] of rig.legs.entries()) {
    const foot = 'foot' + 'LR'[i],
      phase = (t + 0.5 + 0.5 * i) % 1,
      lift = phase > 0.6 ? pulse(0.6, 0.8, 1, phase) : 0;
    const goal = rig.at(foot);
    for (let n = 0; n < 3; n++) {
      leg.solve(goal, new Vector3(0.6, -1, i ? 0.2 : -0.2), turn(0, 0, -2.95), 1, true);
      goal.y += 0.006 + 0.02 * lift - Math.min(body.lowest(foot), turnUps ? body.lowest('shin' + 'LR'[i]) : Infinity);
    }
  }
}
