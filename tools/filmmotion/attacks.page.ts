// The infected's attacks as the page draws them: the game here, the crowd's moves in the worker itself (moves.worker.ts in a thread), its poses back one picture later
// by the tape, her body with its answers to every touch here, as in film.ts. In the picture of each hit hands or face are measured against her skin.
//   node --import tsx tools/filmmotion/attacks.page.ts MODELS FOLDER [archetype=figure,...] [stand,walk,run]
// FOLDER gets one sheet for each kind of attack from the side, and one from behind and above. Fails when more than one hit in four within reach misses her.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import '../../src/debug/scenarios';
import { infectedDef } from '../../src/data/infected';
import { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../src/sim/world/types';
import { enlist, sheetOf } from './cast';
import { B } from './core/skeleton';
import { Figure } from './core/figure';
import { calm } from './core/gait';
import { qmul, qrot } from './core/math';
import { World } from './core/world';
import { Answers } from './crowd/street/answers';
import { assaultOf } from './crowd/street/assault';
import { type Plan, planOf, preyOf } from './crowd/street/attacks';
import { Beside } from './crowd/street/beside';
import { remembered } from './crowd/street/ground';
import { Moves } from './crowd/street/moves';
import { mirror, play, type Player } from './crowd/street/tape';
import { Touches } from './crowd/street/touches';
import { Life } from './life/life';
import { load } from './load';
import { limbs } from './page/limbs';
import { shotOf, type Shot, strip } from './preview';
import { find } from './recipes';
import { faceOf, gap, handOf, meshes, skinOf } from './skins';
import { NodeWorker } from './thread';

(globalThis as { Worker: unknown }).Worker = NodeWorker;
const [models, folder, pairs = 'runner=trial-zombie,brute=brute', asked = 'stand,walk'] = process.argv.slice(2), step = 1 / 60;
const ways: Record<string, (t: number) => { x: number; z: number }> = { stand: () => ({ x: 0, z: 0 }), walk: t => ({ x: 0.4 * Math.cos(t / 90), z: 0.4 * Math.sin(t / 90) }), run: t => ({ x: Math.cos(t / 150), z: Math.sin(t / 150) }) };
const file = (who: string) => join(models, 'sized', (who === 'heroine' ? 'heroine-game' : who) + '.glb'), specs = new Map<string, ConstructorParameters<typeof Life>[2]>();
const known = (who: string) => {
  if (specs.has(who)) return;
  if (!existsSync(file(who))) throw new Error(`${file(who)} is missing`);
  enlist(who, { file: file(who), motion: find(who).motion });
  const raw = readFileSync(file(who));
  specs.set(who, JSON.parse(JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString()).scenes[0].extras.life));
};
/** The page's doll without its meshes: moved here (she), or shown as the worker sends it. */
class Plain implements Player {
  figure!: Figure; shown!: { life: Life }; still = false;
  constructor(private readonly who: string) {}
  reset(world: World, x: number, z: number, yaw: number, seed: number) {
    this.figure = new Figure(load(this.who).s, sheetOf(this.who), world, seed, calm(x, z, yaw));
    this.shown = { life: new Life(this.figure, this.who, specs.get(this.who)!) };
    this.figure.tick(step); this.keep(); this.keep();
  }
  hold() {} jumped() {} empty() {}
  cut(limb: keyof typeof limbs) { this.figure.cut(limbs[limb]); }
  keep(dt = step) { this.shown.life.tick(dt); }
  /** The joints as they came, laid out in the world. */
  played() {
    const { s, skin: { world, place, local, hip } } = this.figure, v = [0, 0, 0];
    for (let j = 0; j < s.joints.length; j++) {
      const up = s.parents[j], q = Array.from(local.subarray(j * 4, j * 4 + 4));
      if (up < 0) { place[j].fill(0); world[j].splice(0, 4, ...q); continue; }
      qmul(world[j], world[up], q);
      if (s.joints[j] === 'hip') { place[j].splice(0, 3, ...hip); continue; }
      qrot(v, world[up], s.bind[j].map((x, k) => x - s.bind[up][k]));
      for (let k = 0; k < 3; k++) place[j][k] = place[up][k] + v[k];
    }
  }
}
known('heroine');
let n = 0, good = 0;
for (const [kind, who] of pairs.split(',').map(p => p.split('='))) for (const way of asked.split(',')) {
  known(who);
  const w = new SimWorld();
  await w.init();
  w.loadScenario('horde-arena', 1);
  const ai = w.requireInfected();
  ai.configureHumanBrain();
  w.requireCombat().damage.god = true;
  const e = w.entities.get(ai.spawn(infectedDef('infected.' + kind).id, { x: 2.2, z: 0.6 }, { state: 'chase' } as never))!, b = e.infected!, me = w.entities.get(1)!;
  if (b.human) Object.assign(b.human, { mode: 'chase', targetId: 1, looking: false, pauseUntil: 0 });
  b.state = 'chase';
  // As the film begins (film.ts).
  const ground = new World(), moves = new Moves<Plain>(w, ground, () => 2), beside = new Beside(w, remembered(() => 0)), her = new Plain('heroine'), him = new Plain(who), hero = load('heroine').s, s = load(who).s;
  moves.mine = o => o.e.id === 1;
  moves.asks = o => assaultOf(w, o);
  beside.skin = { rind: hero.rind, height: hero.height };
  await beside.learn({ who, motion: find(who).motion, skeleton: s, spec: specs.get(who)!, rich: false, load: [] });
  beside.come(1, 'heroine'); moves.enter(me, 'heroine', her);
  beside.come(e.id, who);
  const one = Moves.one(e as EntitySnapshot, who, him);
  him.reset(ground, one.x, one.z, one.yaw + Math.PI / 2, e.id); mirror(him);
  moves.all.set(e.id, one);
  const touches = new Touches(w, id => moves.all.get(id)?.d.figure), answers = new Answers();
  w.events.on('combat.hit', h => { if (h.type === 'combat.hit' && h.targetId === 1 && w.entities.get(h.sourceId)?.infected) answers.add(h); });
  let hit: Plan | undefined, due: { t: number; plan: Plan; far: number } | undefined, held = 0;
  w.events.on('infected.attack', h => { if (h.type === 'infected.attack' && h.sourceId === e.id) { const says = assaultOf(w, e, true); if (says) hit = planOf(e.id, says, [!!him.figure.body.alive[B.hand[0]], !!him.figure.body.alive[B.hand[1]]], him.figure.sheet.heavy); } });
  const film: { t: number; him: Shot; her: Shot }[] = [], seen = new Set<string>(), said: string[] = [];
  let wants: { t: number; kind: string } | undefined;
  const planes = new Float64Array(24), sides = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  sides.forEach((o, i) => planes.set([...o, 1000], i * 4));
  for (let t = 0; t < 900; t++) {
    for (const m of beside.back()) play(m.data.subarray(0, m.n), id => (id === 1 ? undefined : moves.all.get(id)));
    w.setInput({ move: ways[way](t) } as never);
    w.update();
    held = Math.max(held, touches.of(1).length);
    answers.step(her.figure, w.tick, { touches });
    const eye = [me.transform.x, 8, me.transform.z + 8];
    moves.step(1, eye, 1700, t);
    const all = new Float64Array(160), at = preyOf(her.figure);
    all.set(her.figure.body.X); all.set(at.at, 48); all.set(at.turn, 96);
    beside.tell({ entry: moves.entry, n: 1, eye, scale: 1700, pictures: t, large: moves.large, planes, her: all, patience: 2, all: t < 4 }, moves.all.values(), 1);
    // The picture: she as of now, he as the worker had him for the picture before.
    film.push({ t, him: shotOf(him.figure.skin, ''), her: shotOf(her.figure.skin, '') });
    if (film.length > 90) film.shift();
    if (due?.t === t) {
      const { plan, far } = due, { kind } = plan, mine = meshes(him.figure, who), hers = meshes(her.figure, 'heroine'), { glb } = load(who);
      const g = plan.mouth ? [gap(skinOf(mine, glb, faceOf), hers)] : [0, 1].filter(h => plan.hands[h]).map(h => gap(skinOf(mine, glb, handOf(h)), hers)), best = g.reduce((x, y) => (Math.abs(y) < Math.abs(x) ? y : x));
      if (far <= 1.75) { n++; if (best < 0.03 && Math.min(...g) > -0.02) good++; }
      said.push(`${kind} ${g.map(x => (x * 100).toFixed(1)).join('/')}${far > 1.75 ? ` from ${far.toFixed(2)} m` : ''}`);
      if (!seen.has(kind)) wants ??= { t, kind };
      due = undefined;
    }
    if (hit) (due = { t: t + 1, plan: hit, far: Math.hypot(e.transform.x - me.transform.x, e.transform.z - me.transform.z) }), (hit = undefined);
    if (wants && t === wants.t + 24) {
      const { kind, t: when } = wants, pick = film.filter(f => [-30, -20, -12, -6, -2, 0, 4, 10, 16, 24].includes(f.t - when));
      seen.add(kind); wants = undefined;
      for (const f of pick) f.her.label = f.him.label = `${kind} ${f.t > when ? '+' : ''}${f.t - when}`;
      const yaw = me.transform.yaw + Math.PI / 2;
      for (const [name, azimuth, elevation] of [['side', yaw + Math.PI / 2, 0.12], ['behind', yaw + Math.PI * 0.85, 0.5]] as const)
        strip(join(folder, `page-${who}-${kind}-${way}-${name}.jpg`), [{ glb: load('heroine').glb, shots: pick.map(f => f.her) }, { glb: load(who).glb, shots: pick.map(f => f.him) }], ground, { azimuth, elevation, tall: 2.1, w: 300, h: 340, columns: 5 });
    }
    // The worker answers before the next picture, as it does in a fluent game.
    while (!beside.broken && (beside as unknown as { got: unknown[] }).got.length === 0) await new Promise(go => setImmediate(go));
    if (beside.broken) throw new Error('the worker broke: ' + beside.broken);
  }
  console.warn(`${kind} ${who} ${way}: ${said.length} hits, ${beside.late} pictures late, touches on her ${held}; ${said.join(', ')}`);
  touches.dispose(); beside.dispose(); w.dispose();
}
console.warn(`${good} of ${n} hits within reach touch her skin in the page's picture`);
process.exit(good < 0.75 * n || !n ? 1 : 0);
