/**
 * L7 escort measurement (lane g-l7-escort): plays L7 with its QA bot through the headless game and counts the evacuees
 * (the L7 roster, not the soldier escort) who board the bus, die or turn, plus soldier deaths and the tail distance.
 * One JSON line per run on stdout; run seeds in parallel with xargs:
 *
 *   npx tsx tools/qa/acceptance/levels/L7/escortRuns.ts --seeds 1,2 --saves default,progressed
 */
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { HeadlessGame } from '../../../../headless/session';
import { runPolicy } from '../../../../headless/run';
import { defaultSave, progressedSave } from '../../../../headless/qa/probe';
import { l7DepartureOf, l7EncountersOf } from '../../../../../src/levels/L7/services';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import { dist } from '../../../../../src/core/maths';
import { observeAttackStarts } from '../../../threat/attackStarts';

/** Route bands by courier x (east to west): opening street, two streets, the junction leg, the corridor and bus. */
const bands = [
  { name: 's1', fromX: 190 },
  { name: 's2', fromX: 140 },
  { name: 's3', fromX: 90 },
  { name: 'junction', fromX: 0 },
  { name: 'corridor', fromX: -Infinity },
] as const;
const bandOf = (x: number) => bands.find(b => x > b.fromX)!.name;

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
  /** Evacuee losses by cause: the biter/killer's kind (alpha, regular, turned evacuee, soldier, courier, other). */
  causes: Record<string, number>;
  /** Each loss: game second, place, distance to the courier, cause. */
  losses: { t: number; x: number; z: number; courierM: number; cause: string }[];
  /** Attack starts aimed at the courier per route band, and per minute the courier spent in that band (armed). */
  threat: Record<string, { attacks: number; seconds: number; perMin: number }>;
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
  lastHit: Map<number, number>;
  causes: Record<string, number>;
  counted: Set<number>;
  losses: EscortRun['losses'];
  threat: Record<string, { attacks: number; ticks: number }>;
}

function causeOf(world: SimWorld, sourceId: number | undefined, roster: Set<number>, soldiers: Set<number>): string {
  if (sourceId === undefined) return 'unknown';
  if (sourceId === 1) return 'courier';
  if (roster.has(sourceId)) return 'turned-evacuee';
  if (soldiers.has(sourceId)) return 'soldier';
  const e = world.entities.get(sourceId);
  if (!e) return 'gone';
  if (e.archetype === 'infected.alpha') return 'alpha';
  if (e.faction === 'infected') return e.civilian ? 'turned-civilian' : 'regular';
  return e.archetype;
}

function observe(world: SimWorld, t: Tally): void {
  const band = (name: string) => (t.threat[name] ??= { attacks: 0, ticks: 0 });
  observeAttackStarts(world, (_source, target) => {
    if (target === 1 && l7EncountersOf(world)?.state.started) band(bandOf(world.entities.get(1)!.transform.x)).attacks++;
  });
  world.events.on('combat.hit', e => {
    if (e.type === 'combat.hit' && !e.blocked) t.lastHit.set(e.targetId, e.sourceId);
  });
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
    const ids = new Set(roster.map(r => r.id));
    for (const r of roster) {
      if (r.status === 'following' || t.counted.has(r.id)) continue;
      t.counted.add(r.id);
      const e = world.entities.get(r.id);
      const cause = causeOf(world, e?.infection?.biteSourceId ?? t.lastHit.get(r.id), ids, t.soldiers);
      t.causes[cause] = (t.causes[cause] ?? 0) + 1;
      if (e)
        t.losses.push({
          t: Math.round(world.tick / 6) / 10,
          x: Math.round(e.transform.x),
          z: Math.round(e.transform.z),
          courierM: Math.round(dist(e.transform, world.entities.get(1)!.transform)),
          cause,
        });
    }
    const p = world.entities.get(1)!.transform;
    let tail = 0;
    for (const r of roster) {
      const e = world.entities.get(r.id);
      if (r.status !== 'following' || !e || e.hidden || boarded.has(r.id)) continue;
      tail = Math.max(tail, dist(e.transform, p));
    }
    if (enc.state.started) band(bandOf(p.x)).ticks += 30;
    if (enc.state.started && tail > 25) t.tailFarTicks += 30;
    t.maxTail = Math.max(t.maxTail, tail);
    for (const e of world.entities.iterate()) if (e.civilian?.ally?.role === 'soldier' && e.faction !== 'infected') t.soldiers.add(e.id);
    for (const id of t.soldiers) {
      const e = world.entities.get(id);
      if (e && (e.health.current <= 0 || e.faction === 'infected')) t.soldiersDown.add(id);
    }
    t.soldiersLost = t.soldiersDown.size;
  });
}

export async function escortRun(seed: number, saveKind: 'default' | 'progressed', maxSeconds = 600): Promise<EscortRun> {
  const game = new HeadlessGame();
  const t: Tally = {
    evacuees: 0,
    boarded: 0,
    dead: 0,
    turned: 0,
    soldiers: new Set(),
    soldiersDown: new Set(),
    lastHit: new Map(),
    causes: {},
    counted: new Set(),
    losses: [],
    threat: {},
    soldiersLost: 0,
    tailFarTicks: 0,
    maxTail: 0,
  };
  const save = saveKind === 'progressed' ? progressedSave('L7', seed) : defaultSave('L7', seed);
  const load = async () => {
    const o = await game.load({ level: 'L7', seed, save });
    // A retry restores the checkpoint: the roster restarts there, so the tally does too.
    t.soldiers.clear();
    t.soldiersDown.clear();
    t.tailFarTicks = 0;
    t.lastHit.clear();
    t.counted.clear();
    t.causes = {};
    t.losses = [];
    t.threat = {};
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
    causes: t.causes,
    losses: t.losses,
    threat: Object.fromEntries(
      Object.entries(t.threat).map(([k, v]) => [
        k,
        {
          attacks: v.attacks,
          seconds: Math.round(v.ticks / 6) / 10,
          perMin: v.ticks ? Math.round((v.attacks / (v.ticks / 3600)) * 10) / 10 : 0,
        },
      ]),
    ),
  };
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      seeds: { type: 'string', default: '1' },
      saves: { type: 'string', default: 'default' },
      'max-seconds': { type: 'string', default: '600' },
    },
  });
  for (const seed of values.seeds!.split(',').map(Number))
    for (const save of values.saves!.split(',') as ('default' | 'progressed')[])
      console.log(JSON.stringify(await escortRun(seed, save, Number(values['max-seconds']))));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
