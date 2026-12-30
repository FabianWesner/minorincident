// Do the infected's blows and bites reach her? The game itself runs in here, the film's figures move after it as in the street, and in the tick of each hit the
// skin of the hands (or the face) is measured against hers, on the whole meshes: 0 to 3 cm apart, and not through her.
//   node --import tsx tools/filmmotion/attacks.ts MODELS [archetype=figure,...] [stand,walk,run] [strip=FOLDER] [ALL=1]
// Fails when an attack of the game shows no move, or the same one twice running, or when more than one hit in four is farther off or deeper in than that.
// MODELS: figures in the size of the street (filmpack/sized.mts writes them into MODELS/sized). `strip`: pictures of the first attack of each kind, from three sides.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import '../../src/debug/scenarios';
import { infectedDef } from '../../src/data/infected';
import { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../src/sim/world/types';
import { enlist, sheetOf } from './cast';
import { Figure } from './core/figure';
import { calm } from './core/gait';
import { World } from './core/world';
import { assaultOf } from './crowd/street/assault';
import { type Prey, preyOf } from './crowd/street/attacks';
import { type Body, Moves } from './crowd/street/moves';
import { Life } from './life/life';
import { load } from './load';
import { limbs } from './page/limbs';
import { shotOf, type Shot, strip } from './preview';
import { find } from './recipes';
import { faceOf, gap, handOf, meshes, skinOf } from './skins';

const [models, ...more] = process.argv.slice(2), given = (k: string) => more.find(a => a.startsWith(k + '='))?.slice(k.length + 1), ways: Record<string, (t: number) => { x: number; z: number }> = {
  stand: () => ({ x: 0, z: 0 }), walk: t => ({ x: 0.4 * Math.cos(t / 90), z: 0.4 * Math.sin(t / 90) }), run: t => ({ x: Math.cos(t / 150), z: Math.sin(t / 150) }),
};
/** Each body the game has, small to giant; the crawler is anybody who has lost his legs. */
const usual = 'runner=resident-a-infected,runner=trial-zombie,runner=rosa-infected,hazmat=technician-infected,firefighter=firefighter-infected,riot=riot-infected,bloated=bloated,brute=brute,crawler=resident-a-infected,alpha=trial-alpha';
const pairs = (more.find(a => /^[a-z-]+=[a-z-]+(,|$)/.test(a) && !a.startsWith('strip=')) ?? usual).split(',').map(p => p.split('=')), asked = more.find(a => /^(stand|walk|run)(,|$)/.test(a))?.split(',') ?? Object.keys(ways), pictures = given('strip');
const file = (who: string) => join(models, 'sized', (who === 'heroine' ? 'heroine-game' : who) + '.glb');
for (const who of new Set(['heroine', ...pairs.map(p => p[1])])) { const at = file(who); if (!existsSync(at)) throw new Error(`${at} is missing`); enlist(who, { file: at, motion: find(who).motion }); }
const lives = (who: string) => { const raw = readFileSync(file(who)); return JSON.parse(JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString()).scenes[0].extras.life); };

/** As the worker's double (moves.worker.ts), without a tape. */
class Plain implements Body {
  figure!: Figure; shown!: { life: Life }; still = false;
  constructor(private readonly who: string) {}
  reset(world: World, x: number, z: number, yaw: number, seed: number) {
    this.figure = new Figure(load(this.who).s, sheetOf(this.who), world, seed, calm(x, z, yaw));
    this.shown = { life: new Life(this.figure, this.who, lives(this.who)) };
    this.figure.tick(1 / 60); this.keep(); this.keep();
  }
  hold() {} jumped() {}
  cut(limb: keyof typeof limbs) { this.figure.cut(limbs[limb]); }
  keep(dt = 1 / 60) { this.shown.life.tick(dt); }
}
let bad = 0;
const total = { n: 0, good: 0 }, shown = new Set<string>(), q = (a: number[], p: number) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))] * 100 : NaN).toFixed(1);
for (const [kind, who] of pairs) {
  const def = infectedDef('infected.' + kind);
  for (const way of asked) {
    const gaps: number[] = [], deep: number[] = [], off: number[] = [], back: number[] = [], far: string[] = [], moves: Record<string, number> = {};
    let hits = 0, silent = 0, same = 0, head = 9;
    const slid = [0, 0];
    for (let turn = 0; turn < (process.env.TURNS ? +process.env.TURNS : 4); turn++) {
      const w = new SimWorld();
      await w.init();
      w.loadScenario('horde-arena', 1);
      const ai = w.requireInfected();
      ai.configureHumanBrain();
      w.requireCombat().damage.god = true;
      const a = turn * 1.7 + 0.4, e = w.entities.get(ai.spawn(def.id, { x: 2.2 * Math.cos(a), z: 2.2 * Math.sin(a) }, { state: 'chase', ...(kind === 'alpha' ? { alphaType: 'brute' } : {}) } as never))!, b = e.infected!, me = w.entities.get(1)!;
      if (b.human) Object.assign(b.human, { mode: 'chase', targetId: 1, looking: false, pauseUntil: 0 });
      b.state = 'chase';
      const ground = new World(), street = new Moves<Plain>(w, ground, () => 2), her = new Plain('heroine'), him = new Plain(who);
      street.asks = o => assaultOf(w, o);
      street.enter(me, 'heroine', her); const one = street.enter(e, who, him);
      if (kind === 'crawler') { him.figure.sheet.prone || (him.cut('shinL'), him.cut('shinR')); him.figure.crawl(); }
      let hit = '', last = '';
      // As the worker knows her: her skin in the last picture, and on by as much as it moved since the one before.
      const others = street.prey;
      let was: number[] | undefined, hers: Prey | undefined;
      street.prey = id => (id === 1 ? hers : others(id));
      const film: { t: number; him: Shot; her: Shot }[] = [];
      w.events.on('infected.attack', s => { if (s.type === 'infected.attack' && s.sourceId === e.id && s.targetId === 1 && !s.special.startsWith('alpha.')) hit = one.blow?.plan.kind ?? 'nothing'; });
      let wants: { at: number; name: string } | undefined, planted: number[][] = [];
      for (let t = 0; t < 700; t++) {
        w.setInput({ move: ways[way](t) } as never);
        w.update();
        const now = preyOf(her.figure), at = Array.from(now.at);
        hers = { ...now, at: at.map((x, k) => (was ? 2 * x - was[k] : x)) }; was = at;
        street.step(1, [e.transform.x, 8, e.transform.z + 8], 1700, t + 9);
        if (process.env.TRACE && one.blow && !one.blow.landed && hits < +process.env.TRACE) console.warn(w.tick, one.blow.why().slice(0, 330));
        const { skin } = him.figure, d = Math.hypot(e.transform.x - me.transform.x, e.transform.z - me.transform.z);
        off.push(Math.hypot(skin.hip[0] - e.transform.x, skin.hip[2] - e.transform.z));
        // A foot that stands does not go anywhere.
        const feet = him.figure.gait.feet.map((o, k) => (o.swing || him.figure.mode !== 'up' ? [] : skin.place[him.figure.s.joints.indexOf(k ? 'footR' : 'footL')].slice()));
        feet.forEach((p, k) => { const o = planted[k], n = +!one.blow; if (p.length && o?.length) slid[n] = Math.max(slid[n], Math.hypot(p[0] - o[0], p[2] - o[2])); });
        planted = feet;
        if (pictures) { film.push({ t, him: shotOf(skin, `${t}`), her: shotOf(her.figure.skin, '') }); if (film.length > 90) film.shift(); }
        if (hit) {
          hits++;
          const name = hit; hit = '';
          moves[name] = (moves[name] ?? 0) + 1;
          if (name === last) same++;
          last = name;
          const plan = one.blow?.plan, mine = meshes(him.figure, who), hers = meshes(her.figure, 'heroine'), { glb } = load(who);
          if (!plan) { silent++; continue; }
          const g = plan.mouth ? [gap(skinOf(mine, glb, faceOf), hers)] : [0, 1].filter(h => plan.hands[h]).map(h => gap(skinOf(mine, glb, handOf(h)), hers));
          if (process.env.WHY) console.warn(one.blow!.why());
          // His head is no ram: while the hands strike it stays out of her.
          if (!plan.mouth) head = Math.min(head, gap(skinOf(mine, glb, faceOf, 4), hers));
          const best = g.reduce((x, y) => (Math.abs(y) < Math.abs(x) ? y : x)), worst = Math.min(...g), reach = d <= 1.75;
          (reach ? gaps : back).push(best);
          deep.push(worst);
          const good = best < 0.03 && worst > -0.02;
          if (reach) { total.n++; if (good) total.good++; }
          if ((!good && reach) || process.env.ALL) far.push(`${name} ${g.map(x => (x * 100).toFixed(1)).join('/')} from ${d.toFixed(2)} off ${(off.at(-1)! * 100).toFixed(0)}`);
          if (pictures && hits > +(kind === 'crawler') && !shown.has(`${who} ${name} ${way}`)) wants = { at: t + 24, name };
        }
        if (wants && t === wants.at && pictures) {
          const { name, at } = wants, pick = film.filter(f => [-32, -20, -12, -6, -2, 0, 4, 10, 16, 24].includes(f.t - at + 24));
          shown.add(`${who} ${name} ${way}`);
          for (const f of pick) f.him.label = `${name} ${f.t - at + 24 > 0 ? '+' : ''}${f.t - at + 24}`;
          const mid = [0, 0.85, 0], yaw = me.transform.yaw + Math.PI / 2;
          for (const [side, azimuth, elevation] of [['front', yaw, 0.12], ['side', yaw + Math.PI / 2, 0.12], ['behind', yaw + Math.PI, 0.5]] as const)
            strip(join(pictures, `${who}-${name}-${way}-${side}.jpg`), [{ glb: load('heroine').glb, shots: pick.map((f, i) => ({ ...f.her, label: pick[i].him.label })) }, { glb: load(who).glb, shots: pick.map(f => f.him) }], ground, { azimuth, elevation, tall: 2, w: 300, h: 330, columns: 5, centre: mid });
          wants = undefined;
        }
      }
      w.dispose();
    }
    const middle = [...off].sort((x, y) => x - y);
    if (silent || same || middle.some(Number.isNaN)) bad++;
    console.warn(`${kind} ${who} ${way}: ${hits} hits, ${silent} without a blow, same twice ${same}; gap cm middle ${q(gaps, 0.5)} 90% ${q(gaps, 0.9)} most ${q(gaps, 1)}, deepest ${q(deep, 0)}${back.length ? `; ${back.length} from over 1.75 m: ${q(back, 0.5)}` : ''}; head ${(Math.min(head, 0) * 100).toFixed(1)}; off its place up to ${(middle.at(-1)! * 100).toFixed(0)}, foot ${(slid[0] * 100).toFixed(1)} cm a tick (${(slid[1] * 100).toFixed(1)} without a blow); ${JSON.stringify(moves)}`);
    for (const f of far.slice(0, process.env.ALL ? 99 : 5)) console.warn('   ', f);
  }
}
console.warn(`${total.good} of ${total.n} hits within reach touch her skin (up to 3 cm off, up to 2 cm in)`);
process.exit(bad || total.good < 0.75 * total.n ? 1 : 0);
