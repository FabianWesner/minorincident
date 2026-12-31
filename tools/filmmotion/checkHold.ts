// How she carries and swings what has a handle: how near it comes to head and hair, and to trunk and backpack, and whether both hands are on it.
// node --import tsx tools/filmmotion/checkHold.ts [axe,bat] [figure, else she as the game draws her] [--strip FOLDER]
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { action } from '../../src/data/actions/catalog';
import { actionTicks } from '../../src/data/actions/schema';
import { comboDefinition, meleeChains } from '../../src/data/meleeCombos';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../src/sim/world/types';
import { pixar } from '../filmlab/root';
import { her as sized } from '../filmpack/her';
import { enlist, type Character } from './cast';
import { steer } from './cases';
import type { Figure } from './core/figure';
import { calm } from './core/gait';
import { qrot } from './core/math';
import { B } from './core/skeleton';
import { weapons, type Weapon, type WeaponName } from './core/weapons';
import { World } from './core/world';
import { Signs } from './crowd/street/signs';
import { Hands, Striker } from './crowd/street/guns';
import { resize } from './crowd/street/size';
import { load, make } from './load';
import { find } from './recipes';
import { shotOf, skinned, strip, type Shot } from './preview';

/** The game's weapons with a handle. */
export const handled = { axe: 'weapon.fire-axe', bat: 'weapon.bat', 'nail-bat': 'weapon.nail-bat', crowbar: 'weapon.crowbar', katana: 'weapon.katana', shovel: 'weapon.shovel', machete: 'weapon.machete', knife: 'weapon.knife', baton: 'weapon.police-baton' } satisfies Partial<Record<WeaponName, string>>;
export type Handled = keyof typeof handled;
/** Metres: nearest to head and hair, nearest to trunk and backpack (below 0: inside), left palm off the handle, the furthest the weapon's end goes in a tick, seconds within 1 cm of the head. */
export type Held = { scene: string; ground: number; groundAt: number; head: number; trunk: number; legs: number; left: number; jump: number; headAt: number; trunkAt: number;
  /** Of the swings: every moment at which it is within `clear` of head and hair, in ticks, and how near. */
  close: [tick: number, metres: number][] };
/** So far what she strikes with stays from head and hair, metres. */
export const clear = 0.06;
type Scene = { name: string; seconds: number; walks?: number; turns?: boolean; /** Somebody to strike at, so many metres before her. */ foe?: number; blows?: [at: number, combo: number, sweep?: boolean][] };
const dt = 1 / 60;
const own = join(pixar, 'figures/heroine/heroine.glb');
/** Her figure lies outside git: without it nothing here can be measured. */
export const known = existsSync(own);
/** She as the game draws her: taller, with a bigger head, and some weapons in a size of their own (filmpack/her.ts). */
export function inGame(): Character {
  const name = 'heroine-game';
  if (!sized) return 'heroine';
  if (bodies.has(name)) return name;
  const folder = mkdtempSync(join(tmpdir(), 'hold-')), file = join(folder, name + '.glb'), raw = readFileSync(own);
  try {
    writeFileSync(file, resize(raw[0] === 0x1f ? gunzipSync(raw) : raw, sized.times, sized.broad));
    enlist(name, { file, motion: { ...find('heroine').motion, weapons: sized.weapons } });
    bodies.set(name, samples(name));
  } finally { rmSync(folder, { recursive: true }); }
  return name;
}

/** Ticks between the end of a blow and the next one: held down, clicked, and as late as the chain still goes on. */
export const pauses = [0, 3, 8, 16, 28, 46];
/** Metres to the skin of whom she strikes: as near as two bodies come, and at the length of the arms with an axe. */
export const foes = [0.85, 1.2];
export function scenesOf(id: string): Scene[] {
  const chain = meleeChains[id] ?? ['blow'];
  return [
    { name: 'rest', seconds: 8 },
    { name: 'walk', seconds: 2.5, walks: 1.4 },
    { name: 'run', seconds: 2.5, walks: 4.2 },
    { name: 'turn', seconds: 2.5, turns: true },
    ...chain.map((beat, combo): Scene => ({ name: beat, seconds: 1.8, blows: [[0, combo]] })),
    { name: 'chain', foe: 0.85, seconds: 1.5 + 0.55 * chain.length, blows: chain.map((_, combo) => [combo * 0.55, combo]) },
    ...pauses.flatMap(gap => [undefined, ...foes].map((foe): Scene => {
      let at = 0;
      const blows = Array.from({ length: 2 * chain.length }, (_, n): [number, number] => {
        const combo = n % chain.length, d = comboDefinition(action(id), combo), begins = at;
        at += (actionTicks(d.windup) + actionTicks(d.active) + actionTicks(d.recovery) + gap) / 60;
        return [begins, combo];
      });
      return { name: `pause ${gap}${foe ? ` foe ${foe}` : ''}`, foe, blows, seconds: at + 1.2 };
    })),
    { name: 'run and strike', seconds: 2, walks: 4.2, blows: [[0.3, 0]] },
    ...(action(id).roundhouse ? [{ name: 'roundhouse', seconds: 2, blows: [[0, 0, true]] } as Scene] : []),
  ];
}

/** Points of the figure at rest that stand for a part, and which way out is. */
function part(who: Character, wanted: number[], some: number, only: (joint: string) => boolean = () => true) {
  const { glb, s } = load(who);
  return glb.meshes.map(m => {
    const pick: number[] = [];
    for (let i = 0; i < m.position.length / 3; i += some) {
      let j = 0;
      for (let n = 1; n < 4; n++) if (m.weight[i * 4 + n] > m.weight[i * 4 + j]) j = n;
      if (wanted.includes(s.carrier[m.joint[i * 4 + j]]) && only(glb.joints[m.joint[i * 4 + j]])) pick.push(i);
    }
    const all = <A extends ArrayLike<number>>(a: A, n: number) => pick.flatMap(i => Array.from({ length: n }, (_, k) => a[i * n + k]));
    return { ...m, position: Float32Array.from(all(m.position, 3)), joint: all(m.joint, 4), weight: all(m.weight, 4) } as unknown as typeof m;
  }).filter(m => m.position.length);
}

/** Joints of loose hair. */
const lock = /^hair\d/;
function samples(who: Character) {
  return {
    head: part(who, [B.head], 4),
    // The locks that hang and swing lie before the blade, not before the handle that moves them.
    skull: part(who, [B.head], 4, j => !lock.test(j)),
    locks: part(who, [B.head], 4, j => lock.test(j)),
    trunk: part(who, [0, B.belly, B.chest], 4),
    legs: part(who, [B.leg[0], B.shin[0], B.leg[1], B.shin[1]], 8),
  };
}
const bodies = new Map<Character, ReturnType<typeof samples>>();
type Ground = 'flat' | 'slope' | 'stairs';
export const quietScenes = ['rest', 'walk', 'run', 'turn'];

// checkStreet's kerb and check.ts's stairs. Allow for the moving second before frame zero.
function start(who: Character, ground: Ground, speed: number) {
  const world = new World(), approach = speed ? speed + 0.6 : 0;
  if (ground === 'stairs') {
    for (let i = 0; i < 4; i++) world.add({ x: 4.2 + i * 0.32, y: 0.08 * (i + 1), z: -0.5, hx: 1.6, hy: 0.08 * (i + 1), hz: 1.1, yaw: 0 });
    return make(who, world, calm(2.72 - approach, -0.5, Math.PI / 2));
  }
  if (ground === 'slope') {
    world.flat = false;
    world.land = (_, z) => 0.13 * Math.min(1, Math.max(0, 0.5 - z * 10));
    return make(who, world, calm(0, approach, Math.PI));
  }
  return make(who, world);
}

/** All scenes but the pauses between swings, or those named in `only`. */
export async function carries(name: Handled, who: Character, frame?: (f: Figure, scene: string, t: number) => void, only?: string[], ground: Ground = 'flat', ticks = 1) {
  const { armoury } = await import('./armory');
  const id = handled[name], along = (weapons[name] as Weapon).reversed ? -1 : 1, def = action(id), w: Weapon = weapons[name], { glb } = load(who), out: Held[] = [];
  if (!bodies.has(who)) bodies.set(who, samples(who));
  const { head, skull, locks, trunk, legs } = bodies.get(who)!;
  // A block of neighbouring skin vertices can only improve the scene minimum
  // if the tool comes within that distance of its bounding box.
  const near = (at: number[][], meshes: typeof head, shot: Shot, best: number) => {
    let least = best * best;
    for (const m of meshes) {
      const p = skinned(glb, m, shot);
      for (let first = 0; first < p.length; first += 192) {
        const last = Math.min(first + 192, p.length);
        let x = Infinity, y = Infinity, z = Infinity, X = -Infinity, Y = -Infinity, Z = -Infinity;
        for (let i = first; i < last; i += 3) {
          x = Math.min(x, p[i]); X = Math.max(X, p[i]);
          y = Math.min(y, p[i + 1]); Y = Math.max(Y, p[i + 1]);
          z = Math.min(z, p[i + 2]); Z = Math.max(Z, p[i + 2]);
        }
        for (const a of at) {
          const dx = Math.max(0, x - a[0], a[0] - X), dy = Math.max(0, y - a[1], a[1] - Y), dz = Math.max(0, z - a[2], a[2] - Z);
          if (dx * dx + dy * dy + dz * dz >= least) continue;
          for (let i = first; i < last; i += 3) {
            const d = (p[i] - a[0]) ** 2 + (p[i + 1] - a[1]) ** 2 + (p[i + 2] - a[2]) ** 2;
            if (d < least) least = d;
          }
        }
      }
    }
    return Math.sqrt(least);
  };
  for (const scene of scenesOf(id)) {
    if (only ? !only.includes(scene.name) : scene.name.startsWith('pause')) continue;
    const quiet = quietScenes.includes(scene.name);
    if (!quiet && ground !== 'flat') continue;
    const f = start(who, ground, scene.walks ?? 0), { s } = f, her = { id: 1, health: { current: 100 }, transform: { x: 0, z: 0, yaw: 0 }, weapons: {}, survivor: {} } as unknown as EntitySnapshot;
    const game = { tick: 0, entities: { get: () => her, iterate: () => [] }, systems: { combat: { runner: { loadout: { state: {}, current: () => ({ id }) }, running: {}, gunReady: { ticks: 0, until: 0 } } } } } as unknown as SimWorld;
    const hands = new Hands({ figure: f, hold: n => f.wield(n === 'none' ? undefined : n) }, game), lead = 120;
    const held: Held = { scene: scene.name, ground: Infinity, groundAt: 0, head: 9, trunk: 9, legs: 9, left: 0, jump: 0, headAt: 0, trunkAt: 0, close: [] };
    // Each combo beat starts a fresh 0.8 s allowance for releasing the handle.
    // On a deep belly (grip.ts: belly[2] > 0.5 * reach) the free hand waits in front
    // so it does not cross the belly, catching smoothly by 1.15 s.
    const grace = s.belly[2] > (s.upper + s.fore) * 0.5 ? 1.15 : 0.8;
    let began = -Infinity;
    let was: number[] | undefined;
    for (let k = -lead; k <= scene.seconds * 60; k += ticks) {
      const now = (game as { tick: number }).tick = k + lead;
      for (const [at, combo, sweep] of scene.blows ?? []) if (k >= Math.round(at * 60) && k - ticks < Math.round(at * 60)) {
        began = k;
        const d = sweep ? def.roundhouse! : comboDefinition(def, combo), activeAt = now + actionTicks(d.windup), recoveryAt = activeAt + actionTicks(d.active);
        her.survivor!.attack = { actionId: id, combo, ...(sweep ? { style: 'roundhouse' as const } : {}), started: now, activeAt, recoveryAt, endsAt: recoveryAt + actionTicks(d.recovery) };
      }
      const speed = k > -lead / 2 ? (scene.walks ?? 0) : 0, yaw = ground === 'stairs' ? Math.PI / 2 : ground === 'slope' ? Math.PI : 0;
      steer(f, ticks * dt, ground === 'stairs' ? speed : 0, ground === 'stairs' ? 0 : ground === 'slope' ? -speed : speed,
        yaw + (scene.turns && k >= 0 && !(Math.floor(k / 45) % 2) ? Math.PI : 0));
      hands.step(her, now, scene.foe && her.survivor!.attack && now < her.survivor!.attack.endsAt ? [f.intent.x, f.skin.hip[1] + 0.25, f.intent.z + scene.foe] : undefined);
      f.tick(ticks * dt);
      if (k < 0) continue;
      const end = f.onWeapon([w.hit[0] * along, w.hit[1], 0]).map((x, c) => x - f.skin.hip[c]);
      if (was) held.jump = Math.max(held.jump, Math.hypot(...end.map((x, c) => x - was![c])));
      was = end;
      if (w.kind === 'two' && (!f.actor.name || (k - began) * dt >= grace)) {
        const palm = qrot([0, 0, 0], f.drawn.subarray(B.hand[0] * 4, B.hand[0] * 4 + 4), s.grip[0]).map((x, c) => x + f.skin.place[s.joints.indexOf('handL')][c]), on = f.onWeapon([w.second! * along, 0, 0]);
        held.left = Math.max(held.left, Math.hypot(...on.map((x, c) => x - palm[c])));
      }
      frame?.(f, scene.name, k * dt);
      const points = quiet || !(k % 2) || scene.name.startsWith('pause') ? armoury.points(f) : [];
      if (quiet) for (const [x, y, z] of points) {
        const gap = y - f.world.top(x, z);
        if (gap < held.ground) { held.ground = gap; held.groundAt = k * dt; }
      }
      const paused = scene.name.startsWith('pause');
      if ((k % 2 && !paused) || ground !== 'flat') continue;
      // The model's corners, and points along the handle between them.
      const shot = { turn: f.skin.world, place: f.skin.place, label: '' }, from = w.back ?? (w.second ?? 0) - 0.12, handle = Array.from({ length: 40 }, (_, i) => f.onWeapon([(from + ((w.hit[0] - from) * i) / 39) * along, 0, 0])).filter((_, i) => i > 6);
      points.push(...handle);
      const h = near(points, head, shot, held.head), t = near(points, trunk, shot, held.trunk), l = near(points, legs, shot, held.legs);
      if (h < held.head) { held.head = h; held.headAt = k * dt; }
      if (paused) {
        const fist = f.onWeapon([0, 0, 0]), blade = points.filter(p => Math.hypot(...p.map((x, c) => x - fist[c])) > 0.6 * w.hit[0] * w.scale * f.sheet.tool);
        const least = Math.min(near(points, skull, shot, clear), near(blade, locks, shot, clear));
        if (least < clear) held.close.push([k, least]);
      }
      if (t < held.trunk) { held.trunk = t; held.trunkAt = k * dt; }
      held.legs = Math.min(held.legs, l);
    }
    out.push(held);
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const a = process.argv.slice(2), at = a.indexOf('--strip'), folder = at < 0 ? undefined : a.splice(at, 2)[1], who = a[1] ?? inGame(), { armoury } = await import('./armory');
  for (const name of (a[0]?.split(',') ?? Object.keys(handled)) as Handled[]) {
    const shots: Shot[] = [], moments: Record<string, number[]> = { rest: [0.5, 5], walk: [0.5, 0.8], run: [0.5, 0.7], turn: [0.2, 1], chain: [], 'run and strike': [0.2, 0.6, 1.2], roundhouse: [0.3, 0.6, 1.2] };
    const all = await carries(name, who, folder ? (f, scene, t) => { if ((moments[scene] ?? [0.06, 0.1, 0.2, 0.35, 0.5, 0.7]).some(x => Math.abs(x - t) < dt / 2)) shots.push(shotOf(f.skin, `${scene} ${t.toFixed(2)}`, { solid: armoury.drawn(f) })); } : undefined);
    for (const h of all) console.log(`${who} ${name.padEnd(8)} ${h.scene.padEnd(15)} head and hair ${(h.head * 100).toFixed(1)} cm (${h.headAt.toFixed(2)} s), trunk and pack ${(h.trunk * 100).toFixed(1)} cm (${h.trunkAt.toFixed(2)} s), legs ${(h.legs * 100).toFixed(1)} cm, left palm off ${(h.left * 100).toFixed(1)} cm, end moves ${(h.jump * 100).toFixed(0)} cm a tick${Number.isFinite(h.ground) ? `, ground ${(h.ground * 100).toFixed(2)} cm` : ''}`);
    for (const [side, azimuth] of folder ? [['right', -0.9], ['left', 0.9]] as const : []) strip(`${folder}/hold-${name}-${who}-${side}.jpg`, [{ glb: load(who).glb, shots }], new World(), { azimuth, elevation: 0.6, tall: 2.1, w: 200, h: 240, columns: 9 });
  }
}

/** In a doorway one hand calls people in while the other holds the tool.
 * Vertical separation of the drawn silhouettes bounds their distance from
 * below for every frontal azimuth, including the whole -30 to +30 arc. */
export async function guardClearance(who: Character, name: Handled) {
  const { armoury } = await import('./armory');
  const f = make(who), { glb } = load(who);
  if (!bodies.has(who)) bodies.set(who, samples(who));
  const { head } = bodies.get(who)!;
  const e = { civilian: { state: 'calm', story: { clip: 'npc-wave-in' }, ally: { role: 'civilian' } } } as unknown as EntitySnapshot;
  const holder = { figure: f, hold: (n: WeaponName | 'none') => f.wield(n === 'none' ? undefined : n) };
  const signs = new Signs(), stick = new Striker(holder, name);
  let gap = Infinity;
  for (let k = 0; k < 150; k++) {
    signs.step(holder, e, k, name, 9);
    stick.step(e, k);
    f.tick(dt);
    if (k < 30) continue;
    let chin = Infinity, top = -Infinity;
    for (const mesh of head) {
      const p = skinned(glb, mesh, { turn: f.skin.world, place: f.skin.place, label: '' });
      for (let i = 1; i < p.length; i += 3) chin = Math.min(chin, p[i]);
    }
    for (const p of armoury.points(f)) top = Math.max(top, p[1]);
    gap = Math.min(gap, chin - top);
  }
  return gap;
}
