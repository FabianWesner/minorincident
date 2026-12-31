// Shared CPU street fixture for situations and acting sheets.
import { existsSync, readFileSync } from 'node:fs';
import type { EntitySnapshot, GameEvent } from '../../../src/sim/world/types';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { RoutineProps } from '../../../src/render/npc/RoutineProps';
import { EventBus } from '../../../src/core/EventBus';
import { enlist, sheetOf } from '../cast';
import { Figure } from '../core/figure';
import { calm } from '../core/gait';
import { qrot } from '../core/math';
import { World } from '../core/world';
import { load } from '../load';
import { find } from '../recipes';
import { Moods } from '../crowd/street/moods';
import { Rests } from '../crowd/street/rest';
import { type Body, Moves } from '../crowd/street/moves';
import { Life } from './life';
import { poseOf } from './portrait';
import type { Spec } from './secondary';
import { mouth } from './teeth';
import { pixar } from '../../filmlab/root';

const dt = 1 / 60, up = Math.PI / 2;
type Case = { foes?: (t: number) => [x: number, z: number][]; act?: (o: Scene, t: number, tick: number) => void; };
// The file the game gets, not the older one of the page.
export function register(w: string) { const file = `${pixar}/figures/${w}/${w}`; if (existsSync(file + '.glb')) enlist(w, { file: file + '.glb', motion: JSON.parse(readFileSync(file + '.json', 'utf8')).motion }); }
const models = new Map<string, { spec: Spec; rich: boolean; mouth: ReturnType<typeof mouth> }>();
export function model(name: string) {
  let m = models.get(name);
  if (!m) {
    const { file } = find(name), raw = readFileSync(file), j = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString()), life = j.scenes[0].extras?.life;
    models.set(name, (m = { spec: life ? JSON.parse(life) : { figure: '', joints: 0, chains: [], blobs: [], solids: [], links: [] }, rich: raw.includes('"bare"'), mouth: mouth(file) }));
  }
  return m;
}
export class Double implements Body {
  figure!: Figure; shown!: { life: Life }; still = false;
  constructor(private readonly who: string) {}
  reset(world: World, x: number, z: number, yaw: number, seed: number) {
    const { spec, rich } = model(this.who);
    this.figure = new Figure(load(this.who).s, sheetOf(this.who), world, seed, calm(x, z, yaw));
    this.shown = { life: new Life(this.figure, this.who, spec) };
    this.shown.life.face.rich = rich;
  }
  hold() {} cut() {} jumped() {}
  keep(d = dt) { this.shown.life.tick(d); }
}
/** One figure in the middle, looking along z, and the infected about it, who are only places. */
export class Scene {
  readonly list = new Map<number, EntitySnapshot>();
  readonly me: EntitySnapshot; readonly body: Double;
  readonly world = { tick: 0, events: new EventBus<GameEvent>(), entities: { get: (id: number) => this.list.get(id), iterate: () => this.list.values() }, systems: {} } as unknown as SimWorld & { tick: number };
  readonly moves = new Moves<Double>(this.world, new World(), () => 2);
  readonly moods = new Moods(this.world, this.moves.all);
  readonly props = { stagedPoses: new Map(), stagedMotions: new Map(), idleClips: new Map(), conversationParticipants: new Set(), preferred: new Map() } as unknown as RoutineProps;
  readonly rests = new Rests(this.world, this.moves.all, () => 0, () => this.props);
  constructor(readonly name: string, readonly bare = false) {
    const ill = !!sheetOf(name).undead, id = name === 'heroine' ? 1 : 40;
    if (id !== 1) this.add(1, 'player', ill ? 0 : 30, ill ? 6 : 30, { survivor: {} });
    this.me = this.add(id, ill ? 'infected' : 'civilian', 0, 0, name === 'heroine' ? { survivor: {} } : ill ? { infected: { state: 'wander', attackId: 0 } } : { civilian: { state: 'calm' } });
    this.moves.enter(this.me, name, (this.body = new Double(name)));
  }
  /** Puts somebody on a bench of this height that looks along +Z; `at`: how far along it. */
  seat(e: EntitySnapshot, at: number, lift = 0.08) {
    const c = e.civilian!;
    Object.assign(e.transform, { x: at, z: 0.5, yaw: -up });
    Object.assign(c, { scheduleStep: 0, activityUntil: 1e6, activityStarted: 0, schedule: [{ activity: 'sit', anchor: '', target: { x: at, z: 0.5 }, ticks: 1, seat: { x: at, z: 0 }, facing: { x: at, z: 3 }, seatLift: lift }] });
  }
  add(id: number, faction: string, x: number, z: number, more: object) {
    const e = { id, faction, archetype: '', transform: { x, y: 0.7, z, yaw: -up }, health: { current: 100, max: 100 }, combat: {}, ...more } as unknown as EntitySnapshot;
    this.list.set(id, e);
    return e;
  }
  tick(c: Case, scale = 4500) {
    const t = ++this.world.tick * dt;
    if (c.foes) for (const [k, [x, z]] of c.foes(t).entries()) { const { transform: at } = this.list.get(100 + k) ?? this.add(100 + k, 'infected', x, z, { infected: { state: 'chase' } }); at.x = x; at.z = z; }
    c.act?.(this, t, this.world.tick);
    if (!this.bare) { this.moods.step(); this.rests.step(); }
    this.moves.step(1, [0, 12, 9], scale, 9);
  }
  /** Where the eyes look against where the nearest enemy's head is, degrees. */
  off() {
    const { figure: f, shown: { life } } = this.body, p = poseOf(f, life), J = (s: string) => f.s.joints.indexOf(s), e = p.place[J('eyeL')], d = qrot([0, 0, 0], p.turn[J('eyeL')], [0, 0, 1]) as number[], w = life.mood?.watch;
    if (!w) return 0;
    const to = w.map((v, k) => v - e[k]);
    return (Math.acos(Math.min(1, to.reduce((s, v, k) => s + v * d[k], 0) / Math.hypot(...to))) * 180) / Math.PI;
  }
}
