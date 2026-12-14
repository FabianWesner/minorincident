/** Scripted runs of the headless game: the level's QA bot or a TypeScript policy, as fast as the CPU allows. */
import type { LevelId } from '../../src/sim/level/level';
import type { BotPolicy } from '../../src/debug/bot/registry';
import type { Controls } from './controls';
import type { Observation } from './observation';
import type { HeadlessGame } from './session';

/** What a policy returns per decision: controls held for `ticks` (default `decisionTicks`), optionally stopping early. */
export type Decision = Controls | { controls?: Controls; ticks?: number; until?: string[] };
/** A policy module: `export default (obs, game) => Decision`, optional `decisionTicks` (default 6 = 0.1 s). */
export interface PolicyModule {
  default: (observation: Observation, game: HeadlessGame) => Decision | Promise<Decision>;
  decisionTicks?: number;
}
export interface RunSummary {
  level: LevelId;
  mode: string;
  completed: boolean;
  phase: string | null;
  objective: string | null;
  ticks: number;
  simSeconds: number;
  wallSeconds: number;
  loadSeconds: number;
  ticksPerSecond: number;
  realtime: number;
  deaths: number;
  kills: number;
  damage: number;
  retries?: number;
  objectives?: { id: string; t: number }[];
}
/** Default budget per level in game seconds (the native acceptance runs use 600–1800 s). */
const defaultMaxSeconds = 1800;

const isWrapped = (d: Decision): d is { controls?: Controls; ticks?: number; until?: string[] } =>
  'controls' in d || 'ticks' in d || 'until' in d;

export async function runPolicy(
  game: HeadlessGame,
  level: LevelId,
  load: () => Promise<Observation>,
  policy: PolicyModule | 'bot',
  options: { maxSeconds?: number; botPolicy?: BotPolicy; verbose?: boolean } = {},
): Promise<RunSummary> {
  const started = performance.now();
  await load();
  const loadSeconds = (performance.now() - started) / 1000;
  const ticks0 = game.ticks,
    sim0 = game.simMs,
    budget = (options.maxSeconds ?? defaultMaxSeconds) * 60;
  const objectives: { id: string; t: number }[] = [];
  let retries = 0,
    o: Observation;
  const collect = (obs: Observation) => {
    for (const e of obs.events)
      if (e.e === 'objective.completed') objectives.push({ id: String(e.id), t: Math.round((e.t / 60) * 10) / 10 });
    if (options.verbose)
      console.error(
        JSON.stringify({ tick: obs.tick, phase: obs.phase, objective: obs.objective?.step, hp: obs.player?.hp, events: obs.events.length }),
      );
  };
  if (policy === 'bot') {
    // Chunks of 10 s so a verbose run can follow progress; the bot itself keeps its state across chunks.
    do {
      o = game.bot(Math.min(600, budget - (game.ticks - ticks0)), options.botPolicy ?? 'complete');
      collect(o);
    } while (!o.done && game.ticks - ticks0 < budget);
  } else {
    const decisionTicks = policy.decisionTicks ?? 6;
    o = game.observe();
    while (!o.done && game.ticks - ticks0 < budget) {
      if (o.phase === 'retry') {
        retries++;
        o = game.retry();
        collect(o);
        continue;
      }
      const decision = await policy.default(o, game);
      const { controls, ticks, until } = isWrapped(decision) ? decision : { controls: decision, ticks: undefined, until: undefined };
      o = game.step(controls, Math.max(1, Math.min(ticks ?? decisionTicks, budget - (game.ticks - ticks0))), until ?? []);
      collect(o);
    }
  }
  const ticks = game.ticks - ticks0,
    wall = (game.simMs - sim0) / 1000;
  return {
    level,
    mode: policy === 'bot' ? `bot:${options.botPolicy ?? 'complete'}` : 'policy',
    completed: o.done === 'complete',
    phase: o.phase,
    objective: o.objective?.step ?? null,
    ticks,
    simSeconds: Math.round((ticks / 60) * 10) / 10,
    wallSeconds: Math.round(wall * 100) / 100,
    loadSeconds: Math.round(loadSeconds * 100) / 100,
    ticksPerSecond: wall > 0 ? Math.round(ticks / wall) : 0,
    realtime: wall > 0 ? Math.round((ticks / 60 / wall) * 10) / 10 : 0,
    deaths: o.stats.deaths,
    kills: o.stats.kills,
    damage: o.stats.damage,
    ...(retries ? { retries } : {}),
    objectives,
  };
}
