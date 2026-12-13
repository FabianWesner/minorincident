/**
 * L7 escort measurement (lane g-l7-escort): plays L7 with its QA bot through the headless game and counts the evacuees
 * (the L7 roster, not the soldier escort) who board the bus, die or turn, plus soldier deaths and the tail distance.
 * One JSON line per run on stdout; run seeds in parallel with xargs:
 *
 *   npx tsx tools/headless/qa/l7-escort.ts --seeds 1,2 --saves default,progressed
 */
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { HeadlessGame } from '../session';
import { runPolicy } from '../run';
import { defaultSave, progressedSave } from './probe';
import { l7DepartureOf, l7EncountersOf } from '../../../src/levels/L7/services';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { dist } from '../../../src/core/maths';

export interface EscortRun {
  seed: number;
  save: string;
  completed: boolean;
  simSeconds: number;
  courierDeaths: number;
  evacuees: number;
  boarded: number;
  dead: number;
  turned: number;
  soldiersLost: number;
  /** Seconds with a following evacuee more than 25 m from the courier (escape running, before boarding). */
  tailFarSeconds: number;
  maxTailM: number;
}

interface Tally {
  evacuees: number;
  boarded: number;
  dead: number;
  turned: number;
  soldiers: Set<number>;
  soldiersDown: Set<number>;
  soldiersLost: number;
  tailFarTicks: number;
  maxTail: number;
}

function observe(world: SimWorld, t: Tally): void {
  world.events.on('sim.tick', event => {
    if (event.tick % 30 !== 0) return;
    const enc = l7EncountersOf(world);
    if (!enc) return;
    const roster = enc.state.roster;
    const boarded = new Set(l7DepartureOf(world)?.boarded ?? []);
    t.evacuees = roster.length;
    t.boarded = roster.filter(r => boarded.has(r.id) && r.status === 'following').length;
    t.dead = roster.filter(r => r.status === 'dead').length;
    t.turned = roster.filter(r => r.status === 'turned').length;
    const p = world.entities.get(1)!.transform;
    let tail = 0;
    for (const r of roster) {
      const e = world.entities.get(r.id);
      if (r.status !== 'following' || !e || e.hidden || boarded.has(r.id)) continue;
      tail = Math.max(tail, dist(e.transform, p));
    }
    if (enc.state.started && tail > 25) t.tailFarTicks += 30;
    t.maxTail = Math.max(t.maxTail, tail);
    for (const e of world.entities.iterate())
      if (e.civilian?.ally?.role === 'soldier' && e.faction !== 'infected') t.soldiers.add(e.id);
    for (const id of t.soldiers) {
      const e = world.entities.get(id);
      if (e && (e.health.current <= 0 || e.faction === 'infected')) t.soldiersDown.add(id);
    }
    t.soldiersLost = t.soldiersDown.size;
  });
}

export async function escortRun(seed: number, saveKind: 'default' | 'progressed', maxSeconds = 600): Promise<EscortRun> {
  const game = new HeadlessGame();
  const t: Tally = { evacuees: 0, boarded: 0, dead: 0, turned: 0, soldiers: new Set(), soldiersDown: new Set(), soldiersLost: 0, tailFarTicks: 0, maxTail: 0 };
  const save = saveKind === 'progressed' ? progressedSave('L7', seed) : defaultSave('L7', seed);
  const load = async () => {
    const o = await game.load({ level: 'L7', seed, save });
    // A retry restores the checkpoint: the roster restarts there, so the tally does too.
    t.soldiers.clear();
    t.soldiersDown.clear();
    t.tailFarTicks = 0;
    t.maxTail = 0;
    observe(game.world!, t);
    return o;
  };
  const s = await runPolicy(game, 'L7', load, 'bot', { maxSeconds });
  game.dispose();
  return {
    seed,
    save: saveKind,
    completed: s.completed,
    simSeconds: s.simSeconds,
    courierDeaths: s.deaths,
    evacuees: t.evacuees,
    boarded: t.boarded,
    dead: t.dead,
    turned: t.turned,
    soldiersLost: t.soldiersLost,
    tailFarSeconds: Math.round(t.tailFarTicks / 6) / 10,
    maxTailM: Math.round(t.maxTail),
  };
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { seeds: { type: 'string', default: '1' }, saves: { type: 'string', default: 'default' }, 'max-seconds': { type: 'string', default: '600' } },
  });
  for (const seed of values.seeds!.split(',').map(Number))
    for (const save of values.saves!.split(',') as ('default' | 'progressed')[])
      console.log(JSON.stringify(await escortRun(seed, save, Number(values['max-seconds']))));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
