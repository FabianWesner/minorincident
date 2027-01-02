import { action } from '../../src/data/actions/catalog';
import { actionTicks } from '../../src/data/actions/schema';
import { comboDefinition, meleeChains } from '../../src/data/meleeCombos';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../src/sim/world/types';
import type { Character } from './cast';
import { calm } from './core/gait';
import { P } from './core/pose';
import { B } from './core/skeleton';
import { World } from './core/world';
import { Fists } from './crowd/street/fists';
import { Hands, type Holder } from './crowd/street/guns';
import { Moves, type Body } from './crowd/street/moves';
import { load, make } from './load';
import { skinned, shotOf, type Shot } from './preview';
import type { Figure } from './core/figure';

type Model = (f: Figure) => NonNullable<Shot['solid']>;
/** Signed clearance along the strike. Rasterize the victim's drawn triangles
 * in front view, then test the leading vertices of the fist, boot or weapon. */
function gap(target: Character, pose: Shot, points: number[][]) {
  const mesh = load(target).glb, scale = 400, rows = 800, cols = 400;
  const depth = new Float32Array(rows * cols).fill(Infinity);
  for (const m of mesh.meshes) {
    const v = skinned(mesh, m, pose), idx = m.index;
    for (let k = 0; k < idx.length; k += 3) {
      const a = 3 * idx[k], b = 3 * idx[k + 1], c = 3 * idx[k + 2];
      const x = v[a] * scale + cols / 2, y = v[a + 1] * scale, u = (v[b] - v[a]) * scale, w = (v[c] - v[a]) * scale;
      const r = (v[b + 1] - v[a + 1]) * scale, s = (v[c + 1] - v[a + 1]) * scale, det = u * s - r * w;
      if (!det) continue;
      for (let j = Math.max(0, Math.ceil(y + Math.min(0, r, s))); j < rows && j <= y + Math.max(0, r, s); j++)
        for (let i = Math.max(0, Math.ceil(x + Math.min(0, u, w))); i < cols && i <= x + Math.max(0, u, w); i++) {
          const m = ((i - x) * s - (j - y) * w) / det, n = ((j - y) * u - (i - x) * r) / det;
          if (m >= 0 && n >= 0 && m + n <= 1) depth[j * cols + i] = Math.min(depth[j * cols + i], v[a + 2] + m * (v[b + 2] - v[a + 2]) + n * (v[c + 2] - v[a + 2]));
        }
    }
  }
  let best = Infinity;
  for (const [x, y, z] of points) {
    const i = Math.round(x * scale + cols / 2), j = Math.round(y * scale);
    if (i >= 0 && i < cols && j >= 0 && j < rows) best = Math.min(best, depth[j * cols + i] - z);
  }
  return best;
}
type DuelOptions = { paired?: boolean; ticks?: number; facing?: number; sweep?: boolean; low?: boolean };
export function duel(target: Character, id: string, combo: number, distance: number, model: Model, frame?: (a: Shot, b: Shot) => void, { paired = false, ticks = paired ? 2 : 1, facing = 0, sweep = false, low = false }: DuelOptions = {}) {
  const w = new World(), hero = 'heroine', f = make(hero, w, calm(0, 0, facing)), r = make(target, w, calm(0, distance, Math.PI));
  if (r.sheet.unharmed || !r.sheet.undead) throw Error(target);
  const def = sweep ? action(id).roundhouse! : comboDefinition(action(id), combo);
  const beat = sweep ? 'sweep' : meleeChains[id]?.[combo] ?? '', activeAt = 35 + actionTicks(def.windup);
  // A victim opposite the starting aim is struck halfway through the sweep.
  const strike = activeAt + (sweep ? Math.ceil(actionTicks(def.active) / 2) - 1 : 0);
  const body = (figure: Figure): Body => ({ figure, get contactModel() {
    return { cloth: load(figure === f ? hero : target).glb.meshes.map(m => ({ rest: m.position, index: m.index, bone: m.joint, weight: m.weight })),
      edge: figure.weapon ? model(figure).flatMap(t => t.at) : undefined };
  }, shown: { life: {} }, keep() {}, hold(name) { figure.wield(name === 'none' ? undefined : name); } } as Holder as Body);
  const her = { id: 1, transform: { x: 0, z: 0, yaw: facing - Math.PI / 2 }, survivor: {}, weapons: {}, health: { current: 100 } } as EntitySnapshot;
  const him = { id: 2, transform: { x: 0, z: distance, yaw: Math.PI / 2 }, infected: { state: 'idle', special: low ? 'grab' : undefined }, health: { current: 100 } } as EntitySnapshot;
  const game = { tick: 0, entities: new Map([[1, her], [2, him]]), systems: { combat: { runner: { loadout: { state: {}, current: () => ({ id }) } } } } };
  const moves = new Moves(game, w, () => 2), a = Moves.one(her, hero, body(f)), b = Moves.one(him, target, body(r));
  a.hands = new Hands(a.d, game as unknown as SimWorld);
  moves.all.set(1, a); moves.all.set(2, b);
  let miss = Infinity, pain = 0, speed = 0;
  for (let t = 0, span = 1; t <= activeAt + 15; t += span) {
    // Put the hit first in its picture and measure the last pose shown.
    span = t >= 34 && (strike - t) % ticks === 0 ? ticks : 1;
    game.tick = t + span - 1;
    if (t <= 35 && game.tick >= 35) {
      her.transform.yaw = sweep ? Math.PI / 2 : -Math.PI / 2;
      her.survivor!.attack = { actionId: id, combo, ...(sweep ? { style: 'roundhouse' as const } : {}), started: 35, activeAt, recoveryAt: activeAt + actionTicks(def.active), endsAt: activeAt + actionTicks(def.active + def.recovery) };
    }
    if (t === strike) moves.impact({ targetId: 2, tick: t, beat, amount: def.damage, knockback: def.knockback, direction: { x: 0, z: 1 } });
    moves.step(span, [5, 6, 4], 1250, t);
    if (t === strike || frame && [35, activeAt + 5, activeAt + 15].includes(t)) {
      const shot = shotOf(f.skin, beat + ' ' + (t - strike), { solid: model(f) }), victim = shotOf(r.skin, '');
      frame?.(shot, victim);
      if (t !== strike) continue;
      const points = shot.solid!.flatMap(tri => tri.at), glb = load(hero).glb;
      if (!f.weapon) {
        const part = beat.includes('kick') ? B.foot[1] : beat === 'knee' ? B.leg[1] : B.hand[beat === 'jab' || beat === 'spinning-backfist' ? 0 : 1];
        for (const m of glb.meshes) {
          const v = skinned(glb, m, shot);
          for (let k = 0; k < v.length / 3; k++) if (f.s.carrier[m.joint[4 * k]] === part) points.push(Array.from(v.slice(3 * k, 3 * k + 3)));
        }
      }
      miss = gap(target, victim, points);
      pain = r.feel.pain; speed = r.feel.blow[2];
    }
  }
  return { beat, miss, pain, speed };
}

/** Switching during recovery must not leave the old weapon in her hands
 * when the game retains the last attack for the next combo. */
function changeHands(say: (ok: boolean, text: string) => void) {
  const f = make('heroine'), fists = new Fists();
  const attack = { actionId: 'weapon.bat', combo: 0, started: 0, activeAt: 5, recoveryAt: 9, endsAt: 20 };
  const her = { id: 1, health: { current: 100 }, transform: { x: 0, z: 0 }, weapons: {}, survivor: { attack } } as EntitySnapshot;
  const game = {
    tick: 0, entities: { get: () => her, iterate: () => [] },
    systems: { combat: { runner: { loadout: { state: {}, current: () => ({ id: 'weapon.fists' }) } } } },
  } as unknown as SimWorld;
  const hands = new Hands({ figure: f, hold: name => f.wield(name === 'none' ? undefined : name) }, game);
  const height = () => ['handL', 'handR'].map(n => f.skin.place[f.s.joints.indexOf(n)][1] - f.skin.hip[1]);
  for (let t = 0; t <= 235; t++) {
    game.tick = t;
    f.guard = fists.step(game);
    hands.step(her, t);
    f.tick(1 / 60);
    if (t === 5) say(!!f.weapon && !!f.actor.name, 'bat stays in hand through the swing');
    if (t === 20) say(!f.weapon, 'empty rack after bat recovery');
    if (t === 48) say(height().every(y => y > 0.21), 'hands raised after bat, metres above hip ' + height().join(' '));
    if (t === 235) say(!f.guard && height().every(y => y < 0.18), 'guard down after danger, metres above hip ' + height().join(' '));
  }
}

function sweepStep(say: (ok: boolean, text: string) => void) {
  const f = make('heroine'), foot = P.leg[0], i = calm(0, 0);
  f.wield('bat');
  f.actor.start('forehand', 0.3, [0, 1, 0.7]);
  f.actor.orbit = f.actor.opponent = true;
  f.actor.t = 0.3;
  const first = f.plan.slice(), next = f.plan.slice();
  f.actor.approach(first, i);
  f.actor.target = [1.9, 1, 0];
  f.actor.approach(next, i);
  const slip = Math.hypot(first[foot] - next[foot], first[foot + 2] - next[foot + 2]);
  say(slip < 0.001 && next[P.hip] > first[P.hip], 'sweep reaches a second victim over a planted foot, slip cm ' + slip * 100);
}

export async function checkMelee(targets: Character[], say: (ok: boolean, text: string) => void) {
  changeHands(say);
  sweepStep(say);
  const { armoury } = await import('./armory');
  if (!targets.length) throw Error('melee needs an infected opponent');
  for (const target of targets) for (const id of ['weapon.fists', 'weapon.kick', 'weapon.bat', 'weapon.fire-axe']) {
    if (id === 'weapon.fists') {
      const { miss } = duel(target, id, 0, 1.15, armoury.drawn, undefined, { paired: true, facing: 2.67 });
      say(miss >= 0 && miss <= 0.03, target + ' jab after turning, gap ' + (miss * 100).toFixed(1) + ' cm');
    }
    if (action(id).roundhouse) {
      const { miss } = duel(target, id, 0, 1.4, armoury.drawn, undefined, { paired: true, facing: Math.PI, sweep: true });
      say(miss >= 0 && miss <= 0.03, target + ' ' + id + ' halfway through sweep, gap ' + (miss * 100).toFixed(1) + ' cm');
    }
    for (let combo = 0; combo < meleeChains[id].length; combo++) {
      const def = comboDefinition(action(id), combo);
      for (const d of [0.65, 1, def.range]) for (const paired of [false, true]) {
        const { beat, miss, pain, speed } = duel(target, id, combo, d, armoury.drawn, undefined, { paired });
        say(miss >= 0 && miss <= 0.03 && pain > 0 && speed > 0, target + ' ' + id + ' ' + beat + ' ' + d + (paired ? ' m paired, gap ' : ' m, gap ') + (miss * 100).toFixed(1) + ' cm, pain ' + pain.toFixed(2));
      }
    }
  }
}
