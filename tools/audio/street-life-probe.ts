/**
 * How much the street talks: plays levels natively (complete bot, or a slow stroll with --stroll) with the small talk and
 * distant sounds attached and counts what a player would hear. Every level runs a second time without them: the state hash
 * at the end must be the same, because they only read the simulation.
 * Usage: npx tsx tools/audio/street-life-probe.ts [--levels L1,L4] [--seconds 240] [--stroll] [--list]
 */
import { parseArgs } from 'node:util';
import '../../src/levels/audio';
import type { GraphVoice } from '../../src/audio/AudioGraph';
import { levelMusic } from '../../src/audio/levelAudio';
import { StreetLife } from '../../src/audio/StreetLife';
import { emptyInput } from '../../src/core/InputFrame';
import { audioCues, eventCues } from '../../src/data/audioCues';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { GameEvent } from '../../src/sim/world/types';
import { stateHash } from '../../src/sim/world/stateHash';
import { runLevel, type RunnerLevel } from '../sim-runner/levels';
import { loadLevel } from '../sim-runner/load';

const { values } = parseArgs({
  options: {
    levels: { type: 'string', default: 'L1,L2,L3,L4,L5,L6,L7,L8,L9,L10' },
    seconds: { type: 'string', default: '240' },
    stroll: { type: 'boolean', default: false },
    list: { type: 'boolean', default: false },
  },
});
const seconds = Number(values.seconds);
interface Heard {
  cue: string;
  at: number;
  until: number;
  id?: number;
  x?: number;
  z?: number;
}

function listen(world: SimWorld, level: string): { heard: Heard[]; tick(): void } {
  const heard: Heard[] = [],
    now = () => world.tick / 60;
  const life = new StreetLife(
    {
      world,
      loaded: () => true,
      groaning: () => false,
      silence: () => {
        const ready = levelMusic(level)?.ready;
        return !!ready && !ready(world);
      },
      play: (cue, options, id) => {
        const row: Heard = {
          cue,
          id,
          at: now(),
          x: options.position?.x,
          z: options.position?.z,
          until: now() + (options.length ?? audioCues[cue].duration - (options.from ?? 0)) / (options.rate ?? 1),
        };
        heard.push(row);
        return {
          position: null,
          get stopped() {
            return now() >= row.until;
          },
          stop: () => {
            row.until = Math.min(row.until, now());
          },
        } as unknown as GraphVoice;
      },
    },
    level,
    world.seed,
    now(),
  );
  for (const type of Object.keys(eventCues) as GameEvent['type'][])
    world.events.on(
      type,
      event => {
        if (event.type !== 'sim.tick') life.event(event, now());
      },
      10,
    );
  return {
    heard,
    tick: () => {
      const player = world.entities.get(1);
      if (player) life.update(now(), player, world.systems.districts?.composition.tier ?? 0, false);
    },
  };
}
async function play(level: RunnerLevel, withSound: boolean): Promise<{ heard: Heard[]; hash: string; ticks: number }> {
  let ears: ReturnType<typeof listen> | undefined,
    ticks = 0,
    hash = '';
  const attach = (world: SimWorld): void => {
    if (withSound) ears = listen(world, level);
    const update = world.update.bind(world);
    world.update = (...args) => {
      update(...args);
      ears?.tick();
      ticks = world.tick;
      if (world.tick % 60 === 0) hash = stateHash(world.getState());
    };
  };
  if (values.stroll) {
    const world = await loadLevel(level, 1, undefined, 0, { quality: 'high' });
    attach(world);
    for (let i = 0; i < seconds * 60; i++) {
      const turn = Math.floor(i / 420) * 2.4;
      world.applyInput({ ...emptyInput(), move: { x: Math.cos(turn), z: Math.sin(turn) }, walk: true }, 'keyboard');
      world.update();
    }
    world.dispose();
  } else await runLevel(level, 'complete', 1, seconds, undefined, undefined, undefined, 0, { quality: 'high', beforeBegin: attach });
  return { heard: ears?.heard ?? [], hash, ticks };
}
let changed = 0;
for (const level of values.levels.split(',') as RunnerLevel[]) {
  const { heard, hash, ticks } = await play(level, true),
    plain = await play(level, false);
  const talk = heard.filter(h => h.cue.startsWith('talk.')),
    minutes = ticks / 3600;
  const most = Math.max(0, ...talk.map(a => talk.filter(b => b.at <= a.at && b.until > a.at).length));
  const same = hash === plain.hash && ticks === plain.ticks;
  if (!same) changed++;
  console.log(
    `${level}: ${minutes.toFixed(1)} min, ${(talk.length / minutes).toFixed(1)} phrases/min by ${(new Set(talk.map(h => h.id)).size / minutes).toFixed(1)} speakers/min, ` +
      `${((100 * talk.reduce((sum, h) => sum + h.until - h.at, 0)) / (ticks / 60)).toFixed(1)} % of the time, at most ${most} at once, ` +
      `${(heard.filter(h => h.cue.startsWith('far.') || h.cue.startsWith('ambient.')).length / minutes).toFixed(1)} distant sounds/min, sim ${same ? 'identical' : 'CHANGED'}`,
  );
  if (values.list) for (const h of heard) console.log(`  ${h.at.toFixed(1)} ${h.cue} ${h.id ?? ''} ${h.x?.toFixed(0)},${h.z?.toFixed(0)}`);
}
process.exit(changed ? 1 : 0);
