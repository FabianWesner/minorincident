import { characterOf, feelingsOf } from '../../src/sim/character/character';
import { isLevelId } from '../../src/sim/level/levelRegistry';
import { runLevel } from '../sim-runner/levels';

const level = process.argv[2],
  seconds = Number(process.argv[3]);
if (!isLevelId(level) || !Number.isFinite(seconds) || seconds <= 0)
  throw new Error('Usage: node --import tsx/esm tools/qa/minds.ts LEVEL SECONDS');
const previous = new Map<number, string>();
const fmt = (...v: number[]) => v.map(n => n.toFixed(2)).join('/');
console.log(level, 'seed 1 | traits courage/temper/company/wits/expression | feelings fear/anger/resolve');
let elapsed = 0;
const report = await runLevel(level, 'complete', 1, seconds, 'auto', undefined, undefined, 0, {
  stopWhen: () => elapsed >= seconds * 60,
  onTick(world) {
    elapsed++;
    for (const e of world.entities.iterate()) {
      if ((!e.infected && !e.civilian) || e.hidden || e.health.current <= 0) continue;
      const name = e.civilian?.variant || e.archetype;
      const f = feelingsOf(e),
        m = e.mind;
      const state = e.civilian?.state ?? e.infected?.state;
      const key = [name, state, m?.intent, m?.target, m?.partner, m?.strikeAt, e.infected?.human?.cueSource].join('/');
      const old = previous.get(e.id);
      if (old === key && f.at !== world.tick) continue;
      previous.set(e.id, key);
      const c = characterOf(e);
      const traits = !old || !old.startsWith(name + '/') ? ' traits=' + fmt(c.courage, c.temper, c.company, c.wits, c.expression) : '';
      const other = m?.partner ? world.entities.get(m.partner) : undefined;
      const paired = other?.mind?.partner === e.id && (e.infected
        ? other.mind.target === m?.target
        : other.mind.intent === m?.intent && (m?.intent === 'flee' || other.mind.target === m?.target));
      const group = other ? (paired ? ' pair=' : ' near=') + other.id : '';
      console.log(
        `t=${world.tick} #${e.id} ${name}${traits} ${state} ${fmt(f.fear, f.anger, f.resolve)} ${m?.intent ?? '-'} target=${m?.target ?? e.infected?.human?.targetId ?? 0}${group}${m?.strikeAt ? ' swing=' + m.strikeAt : ''}${e.infected?.human?.cueUntil ? ' cue=' + e.infected.human.cueSource : ''}`,
      );
    }
  },
});
if (report.outcome === 'load-error') throw new Error(report.blocker?.detail);
