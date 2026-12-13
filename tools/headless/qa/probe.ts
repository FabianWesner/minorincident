/**
 * Headless gameplay probe (lane g-headless-qa): plays levels with the level's QA bot and/or the generic objective
 * policy through the headless game and measures per objective section: time, damage, threats met, stuck time, deaths,
 * failures, follower losses. Then flags boring / harmless / stuck / babysitting sections (tools/headless/qa/metrics.ts).
 *
 *   npx tsx tools/headless/qa/probe.ts --levels L1,L2 --seeds 1,2 --policies bot,runner --saves default,progressed \
 *       --out test-results/headless-qa/probe.json [--max-seconds 900]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { HeadlessGame } from '../session';
import { runPolicy, type PolicyModule, type RunSummary } from '../run';
import { isLevelId, type LevelId } from '../../../src/sim/level/level';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { objectiveView } from '../../../src/presentation/objectiveView';
import { storyShot } from '../../../src/sim/missions/story';
import { preset, newCampaign, gearTier, type CampaignSave } from '../../../src/sim/progression/Campaign';
import { levelPackage } from '../../../src/sim/level/levelRegistry';
import { upgrades } from '../../../src/data/upgrades';
import { observeAttackStarts } from '../../qa/threat/attackStarts';
import {
  aggregate,
  flags,
  farFollower,
  sampleTicks,
  teleportM,
  type Flag,
  type ProbeEvent,
  type Sample,
  type SectionMetrics,
} from './metrics';

export interface ProbeRun {
  level: LevelId;
  seed: number;
  policy: string;
  save: string;
  gearTier: number | null;
  summary: RunSummary;
  sections: SectionMetrics[];
  flags: Flag[];
}

/** The level's normal entry save: L1 a new campaign, later levels their default preset (level select). */
export function defaultSave(level: LevelId, seed: number): CampaignSave {
  return levelPackage(level)?.campaign.preset ? preset(`${level}-default`) : newCampaign('female', seed);
}
/** A stronger player than the preset: two more tiers of health, melee, speed and knockback (gear tier rises). */
export function progressedSave(level: LevelId, seed: number): CampaignSave {
  const save = structuredClone(defaultSave(level, seed));
  for (const family of ['health', 'melee', 'speed', 'knockback']) {
    let added = 0;
    for (let tier = 1; tier <= 5 && added < 2; tier++) {
      const id = `upgrade.${family}.${tier}`;
      if (!upgrades[id] || save.upgrades.includes(id)) continue;
      save.upgrades.push(id);
      added++;
    }
  }
  return save;
}

/** People and the dog who travel with the courier: companions, escorts, found survivors (mode follow) and allies that
 *  follow her (the same set FollowerNavs.returning treats as followers). */
const followerOf = (e: {
  companion?: unknown;
  escort?: unknown;
  civilian?: { survivor?: { mode: string }; ally?: { follow?: { targetId: number } } };
  faction: string;
  hidden?: boolean;
  health: { current: number };
}) =>
  (e.companion !== undefined ||
    e.escort !== undefined ||
    e.civilian?.survivor?.mode === 'follow' ||
    e.civilian?.ally?.follow?.targetId === 1) &&
  e.faction !== 'infected' &&
  !e.hidden &&
  e.health.current > 0;
const isDog = (archetype: string) => /corgi|dog/.test(archetype);

/** Hooks the probe into a loaded world: a sample every `sampleTicks` ticks and the courier-centric events. */
export function attachProbe(world: SimWorld, samples: Sample[], events: ProbeEvent[]): void {
  const followersSeen = new Set<number>(),
    dogAt = { x: NaN, z: NaN };
  world.events.on('sim.tick', event => {
    if (event.tick % sampleTicks === 0) samples.push(sample(world, event.tick, followersSeen, dogAt));
  });
  world.events.on('player.damaged', e => {
    if (e.type === 'player.damaged' && e.id === 1) events.push({ tick: e.tick, kind: 'damage', amount: e.amount });
  });
  world.events.on('combat.hit', e => {
    if (e.type !== 'combat.hit' || e.targetId !== 1 || e.blocked) return;
    if (e.actionId.startsWith('hazard.')) {
      const h = world.entities.get(e.sourceId)?.transform;
      const at = h ? ` (${Math.round(h.x)}, ${Math.round(h.z)})` : '';
      events.push({ tick: e.tick, kind: 'hazard', amount: e.amount, source: `${e.actionId}${at}` });
    } else events.push({ tick: e.tick, kind: 'hit', source: e.sourceId });
  });
  world.events.on('combat.kill', e => {
    if (e.type === 'combat.kill' && e.sourceId === 1) events.push({ tick: e.tick, kind: 'kill' });
  });
  world.events.on('player.died', e => {
    if (e.type === 'player.died') events.push({ tick: e.tick, kind: 'death' });
  });
  world.events.on('mission.failed', e => {
    if (e.type === 'mission.failed') events.push({ tick: e.tick, kind: 'failed', reason: String(e.reason) });
  });
  observeAttackStarts(world, (source, target, tick) => {
    if (target === 1) events.push({ tick, kind: 'attack', source, onPlayer: true });
    else {
      const t = world.entities.get(target);
      if (t && followerOf(t) && !isDog(t.archetype)) events.push({ tick, kind: 'attack', source, onPlayer: false });
    }
  });
}

function sample(world: SimWorld, tick: number, followersSeen: Set<number>, dogAt: { x: number; z: number }): Sample {
  const player = world.entities.get(1)!,
    p = player.transform,
    mission = world.systems.missions ?? null;
  const phase = mission?.state.phase ?? 'none';
  const section = phase === 'playing' ? (objectiveView(mission, p).active?.id ?? 'none') : phase;
  let nearestEnemy = Infinity,
    followers = 0,
    farFollowers = 0,
    dog: number | null = null,
    dogJumped = false;
  for (const e of world.entities.iterate()) {
    if (e.id === 1) continue;
    const d = Math.hypot(e.transform.x - p.x, e.transform.z - p.z);
    if (e.faction === 'infected') {
      if (e.health.current > 0 && !e.corpse && !e.hidden && !e.infected?.hidden && d < nearestEnemy) nearestEnemy = d;
    } else if (followerOf(e)) {
      if (isDog(e.archetype)) {
        dog = Math.round(d * 10) / 10;
        dogJumped = Math.hypot(e.transform.x - dogAt.x, e.transform.z - dogAt.z) > teleportM;
        dogAt.x = e.transform.x;
        dogAt.z = e.transform.z;
      } else {
        followersSeen.add(e.id);
        followers++;
        if (d > farFollower) farFollowers++;
      }
    }
  }
  let followerDeaths = 0;
  for (const id of followersSeen) {
    // Removed (boarded, left the level) is not a death; a follower that turned is.
    const f = world.entities.get(id);
    if (f && (f.health.current <= 0 || f.faction === 'infected')) followerDeaths++;
  }
  const story = storyShot(world);
  const vehicleId = world.systems.vehicles?.active ?? player.riding ?? null,
    vehicle = vehicleId != null ? world.entities.get(vehicleId) : null;
  return {
    tick,
    section,
    x: p.x,
    z: p.z,
    dead: player.survivor?.diedAt != null,
    waiting: phase !== 'playing' || !!mission?.interactStepInRange() || !!story?.lockInput,
    driving: (world.systems.vehicles?.active != null && !!player.hidden) || player.riding != null,
    nearestEnemy,
    followers,
    farFollowers,
    followerDeaths,
    dog,
    dogJumped,
    vehicleHp: vehicle?.vehicle ? vehicle.health.current : null,
  };
}

const scripted = new Set(['briefing', 'cinematic', 'retry', 'result', 'progression', 'none']);

export async function probeRun(
  level: LevelId,
  seed: number,
  policy: PolicyModule | 'bot',
  saveKind: 'default' | 'progressed',
  maxSeconds: number,
): Promise<ProbeRun> {
  const game = new HeadlessGame();
  const samples: Sample[] = [],
    events: ProbeEvent[] = [];
  const save = saveKind === 'progressed' ? progressedSave(level, seed) : defaultSave(level, seed);
  const load = async () => {
    const o = await game.load({ level, seed, save });
    attachProbe(game.world!, samples, events);
    return o;
  };
  const summary = await runPolicy(game, level, load, policy, { maxSeconds });
  game.dispose();
  const sections = aggregate(samples, events);
  return {
    level,
    seed,
    policy: policy === 'bot' ? 'bot' : 'runner',
    save: saveKind,
    gearTier: gearTier(save),
    summary,
    sections,
    flags: flags(sections, scripted),
  };
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      levels: { type: 'string', default: 'L1' },
      seeds: { type: 'string', default: '1' },
      policies: { type: 'string', default: 'bot' },
      saves: { type: 'string', default: 'default' },
      'max-seconds': { type: 'string', default: '900' },
      runner: { type: 'string', default: 'tools/headless/examples/objective-runner.ts' },
      out: { type: 'string', default: 'test-results/headless-qa/probe.json' },
    },
  });
  const levels = values.levels!.split(',');
  if (!levels.every(isLevelId)) throw new RangeError(`--levels: ${values.levels}`);
  const runs: ProbeRun[] = [];
  let n = 0;
  for (const level of levels as LevelId[])
    for (const seed of values.seeds!.split(',').map(Number))
      for (const policyName of values.policies!.split(','))
        for (const saveKind of values.saves!.split(',') as ('default' | 'progressed')[]) {
          // A fresh module per run: the example policy keeps its unstick state in module scope.
          const policy: PolicyModule | 'bot' =
            policyName === 'bot' ? 'bot' : ((await import(`${pathToFileURL(resolve(values.runner!)).href}?run=${n++}`)) as PolicyModule);
          const started = performance.now();
          const run = await probeRun(level, seed, policy, saveKind, Number(values['max-seconds']));
          runs.push(run);
          const s = run.summary;
          console.error(
            `${level} s${seed} ${run.policy} ${saveKind}(g${run.gearTier}): ${s.completed ? 'complete' : `stopped at ${s.objective}`} ` +
              `${s.simSeconds} s, deaths ${s.deaths}, damage ${s.damage}, flags ${run.flags.length} (${((performance.now() - started) / 1000).toFixed(0)} s wall)`,
          );
          for (const f of run.flags) console.error(`   ${f.kind.padEnd(13)} ${f.section}: ${f.detail}`);
          mkdirSync(dirname(values.out!), { recursive: true });
          writeFileSync(values.out!, JSON.stringify(runs, null, 1));
        }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
