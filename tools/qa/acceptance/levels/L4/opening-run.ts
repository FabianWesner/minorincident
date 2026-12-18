/**
 * PO 2026-12-16 opening flow check (L4-07, L4-13, L4-19): the complete bot runs MG -> key -> siren -> cellar by real input on the
 * given seeds and reports per run leg the time, deaths, damage events taken, infected hits landed on the courier and how often an infected stood
 * within 10 m of her; plus the siren pull (living infected within 12 m of the horns at the siren and 10 s later, and how many ran there).
 * Usage: npx tsx tools/qa/acceptance/levels/L4/opening-run.ts [seeds=1,2,3]   (one gameplay for both tiers)
 */
import { runL4 } from './runner';
import { loadMission } from '../../../../sim-runner/load';
import { dHypot } from '../../../../../src/core/deterministicMath';

type Leg = 'hold' | 'siren' | 'key' | 'hide' | 'bar';
const seeds = (process.argv[2] ?? '1,2,3').split(',').map(Number);
const out: unknown[] = [];
for (const seed of seeds) {
  const { world: w, mission: m } = await loadMission('L4', seed);
  const legs: Record<Leg, { s: number; hits: number; attacks: number; near10: number; samples: number; deaths: number }> = {
    hold: { s: 0, hits: 0, attacks: 0, near10: 0, samples: 0, deaths: 0 },
    siren: { s: 0, hits: 0, attacks: 0, near10: 0, samples: 0, deaths: 0 },
    key: { s: 0, hits: 0, attacks: 0, near10: 0, samples: 0, deaths: 0 },
    hide: { s: 0, hits: 0, attacks: 0, near10: 0, samples: 0, deaths: 0 },
    bar: { s: 0, hits: 0, attacks: 0, near10: 0, samples: 0, deaths: 0 },
  };
  const active = (): Leg | null => {
    for (const id of ['hold', 'siren', 'key', 'hide', 'bar'] as const) if (m.state.steps[id]?.status === 'active') return id;
    return null;
  };
  let pull: { atSiren: number; after10: number; lured: number } | null = null,
    sirenTick = -1;
  // PO 2026-12-17: squad Bravo called by the siren (seconds after the siren it is called / in position, its shots and kills).
  const squad = { calledS: -1, inS: -1, size: 0, alive: 0, shots: 0, kills: 0 };
  const squadIds = () => m.state.l4?.squadIds ?? [];
  const horn = () => m.def.anchors['l4-siren-horn'];
  const nearHorn = () =>
    w.systems.infected!.active.filter(
      e => e.health.current > 0 && !e.hidden && dHypot(e.transform.x - horn().x, e.transform.z - horn().z) < 12,
    ).length;
  const offs = [
    w.events.on('player.damaged', () => {
      const leg = active();
      if (leg) legs[leg].hits++;
    }),
    w.events.on('combat.hit', e => {
      const leg = active();
      if (leg && e.type === 'combat.hit' && e.targetId === 1 && w.entities.get(e.sourceId)?.faction === 'infected') legs[leg].attacks++;
    }),
    w.events.on('player.died', () => {
      const leg = active();
      if (leg) legs[leg].deaths++;
    }),
    w.events.on('l4.squad', e => {
      if (e.type !== 'l4.squad') return;
      if (e.phase === 'called') {
        squad.calledS = +((e.tick - sirenTick) / 60).toFixed(1);
        squad.size = e.ids.length;
      } else squad.inS = +((e.tick - sirenTick) / 60).toFixed(1);
    }),
    w.events.on('combat.hit', e => {
      if (e.type === 'combat.hit' && squadIds().includes(e.sourceId)) squad.shots++;
    }),
    w.events.on('combat.kill', e => {
      if (e.type === 'combat.kill' && squadIds().includes(e.sourceId)) squad.kills++;
    }),
    w.events.on('l4.siren', e => {
      if (e.type !== 'l4.siren') return;
      sirenTick = e.tick;
      pull = { atSiren: nearHorn(), after10: -1, lured: e.lured };
    }),
  ];
  const report = runL4(w, m, (process.env.L4_PROFILE ?? 'complete') as 'complete', {
    seed,
    maxSeconds: 900,
    stopWhen: () => {
      const leg = active();
      if (leg) {
        legs[leg].s += 1 / 60;
        if (w.tick % 30 === 0) {
          const p = w.entities.get(1)!.transform;
          legs[leg].samples++;
          if (
            w.systems.infected!.active.some(e => e.health.current > 0 && !e.hidden && dHypot(e.transform.x - p.x, e.transform.z - p.z) < 10)
          )
            legs[leg].near10++;
        }
      }
      if (pull && sirenTick >= 0 && w.tick === sirenTick + 600) pull.after10 = nearHorn();
      return false;
    },
  });
  offs.forEach(off => off());
  squad.alive = squadIds().filter(id => (w.entities.get(id)?.health.current ?? 0) > 0).length;
  out.push({
    seed,
    outcome: report.outcome,
    simSeconds: +report.simSeconds.toFixed(1),
    deaths: report.deaths,
    deathsAt: report.deathsAt,
    breakCause: report.breakCause,
    breakAfterS: +report.breakAfterS.toFixed(1),
    maxConcurrent: report.maxConcurrent,
    legs: Object.fromEntries(
      Object.entries(legs).map(([k, v]) => [
        k,
        {
          s: +v.s.toFixed(1),
          deaths: v.deaths,
          hits: v.hits,
          attacks: v.attacks,
          attacksPerMin: v.s ? +((v.attacks / v.s) * 60).toFixed(1) : 0,
          near10Share: v.samples ? +(v.near10 / v.samples).toFixed(2) : 0,
        },
      ]),
    ),
    siren: pull,
    squad,
    timeline: report.timeline
      .filter(t => t.type.startsWith('objective:') || t.type.startsWith('l4.'))
      .map(t => `${t.type}@${t.t.toFixed(0)}`),
  });
  console.log(JSON.stringify(out.at(-1)));
}
process.exit(0);
