/**
 * PO 2026-12-16 opening flow check (L4-07, L4-13, L4-19): the complete bot runs MG -> key -> siren -> cellar by real input on the
 * given seeds and reports per run leg the time, deaths, damage events taken, infected hits landed on the courier and how often an infected stood
 * within 10 m of her; plus the siren pull (living infected within 12 m of the horns at the siren and 10 s later, and how many ran there).
 * Usage: npx tsx tools/qa/acceptance/levels/L4/opening-run.ts [seeds=1,2,3]   (one gameplay for both tiers)
 */
import { runL4 } from './runner';
import { loadMission } from '../../../../sim-runner/load';
import { dHypot } from '../../../../../src/core/deterministicMath';
import type { EntitySnapshot } from '../../../../../src/sim/world/types';

type Leg = 'hold' | 'siren' | 'key' | 'hide' | 'bar';
const seeds = (process.argv[2] ?? '1,2,3').split(',').map(Number);
const out: unknown[] = [];
for (const seed of seeds) {
  const { world: w, mission: m } = await loadMission('L4', seed);
  const legs: Record<Leg, { s: number; hits: number; damage: number; attacks: number; near10: number; samples: number; deaths: number }> = {
    hold: { s: 0, hits: 0, damage: 0, attacks: 0, near10: 0, samples: 0, deaths: 0 },
    siren: { s: 0, hits: 0, damage: 0, attacks: 0, near10: 0, samples: 0, deaths: 0 },
    key: { s: 0, hits: 0, damage: 0, attacks: 0, near10: 0, samples: 0, deaths: 0 },
    hide: { s: 0, hits: 0, damage: 0, attacks: 0, near10: 0, samples: 0, deaths: 0 },
    bar: { s: 0, hits: 0, damage: 0, attacks: 0, near10: 0, samples: 0, deaths: 0 },
  };
  const active = (): Leg | null => {
    for (const id of ['hold', 'siren', 'key', 'hide', 'bar'] as const) if (m.state.steps[id]?.status === 'active') return id;
    return null;
  };
  let pull: { atSiren: number; after10: number; lured: number } | null = null,
    sirenTick = -1;
  // PO 2026-12-17: squad Bravo called by the siren (seconds after the siren it is called / in position, its shots and kills).
  const squad = { calledS: -1, inS: -1, size: 0, alive: 0, atKey: -1, atCellar: -1, shots: 0, kills: 0 };
  const squadIds = () => m.state.l4?.squadIds ?? [];
  const bravoAlive = () => squadIds().filter(id => (w.entities.get(id)?.health.current ?? 0) > 0).length;
  const emptyTargeting = () => ({ samples: 0, living: 0, soldier: 0, ally: 0, courier: 0, other: 0 });
  const targeting = { ...emptyTargeting(), byLeg: { hold: emptyTargeting(), siren: emptyTargeting(), key: emptyTargeting(), hide: emptyTargeting(), bar: emptyTargeting() } };
  const targetOf = (e: EntitySnapshot): number => {
    const b = e.infected,
      brain = b?.human,
      tick = w.tick;
    if (!b) return 0;
    if (brain) {
      if (brain.mode === 'chase' || brain.mode === 'bite' || brain.mode === 'attack') return brain.targetId || brain.biteTargetId || 0;
      return brain.focusId && tick < (brain.focusUntil ?? 0) ? brain.focusId : 0;
    }
    if (b.pressureTarget && tick < b.pressureTarget.until) return b.pressureTarget.id;
    return b.state === 'chase' || b.state === 'attack' ? b.heardTargetId || 1 : 0;
  };
  const horn = () => m.def.anchors['l4-siren-horn'];
  const nearHorn = () =>
    w.systems.infected!.active.filter(
      e => e.health.current > 0 && !e.hidden && dHypot(e.transform.x - horn().x, e.transform.z - horn().z) < 12,
    ).length;
  const offs = [
    w.events.on('player.damaged', e => {
      const leg = active();
      if (leg) {
        legs[leg].hits++;
        if (e.type === 'player.damaged') legs[leg].damage += e.amount;
      }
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
        if (squad.calledS < 0) squad.calledS = +((e.tick - sirenTick) / 60).toFixed(1);
        squad.size += e.ids.length;
      } else if (e.phase === 'arrived') squad.inS = +((e.tick - sirenTick) / 60).toFixed(1);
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
    w.events.on('l4.key', () => (squad.atKey = bravoAlive())),
    w.events.on('l4.descended', () => (squad.atCellar = bravoAlive())),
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
      if (sirenTick >= 0 && bravoAlive() > 0 && w.tick % 30 === 0) {
        let living = 0,
          soldier = 0,
          ally = 0,
          courier = 0;
        for (const e of w.systems.infected!.active) {
          if (e.health.current <= 0 || e.hidden || e.emerging) continue;
          living++;
          const id = targetOf(e),
            target = id > 1 ? w.entities.get(id) : undefined;
          if (target?.civilian?.ally) {
            ally++;
            if (target.civilian.ally.role === 'soldier') soldier++;
          } else if (id === 1) courier++;
        }
        const leg = active();
        for (const row of [targeting, ...(leg ? [targeting.byLeg[leg]] : [])]) {
          row.samples++;
          row.living += living;
          row.soldier += soldier;
          row.ally += ally;
          row.courier += courier;
          row.other += living - ally - courier;
        }
      }
      return false;
    },
  });
  offs.forEach(off => off());
  squad.alive = bravoAlive();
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
          damage: Math.round(v.damage),
          attacks: v.attacks,
          attacksPerMin: v.s ? +((v.attacks / v.s) * 60).toFixed(1) : 0,
          near10Share: v.samples ? +(v.near10 / v.samples).toFixed(2) : 0,
        },
      ]),
    ),
    siren: pull,
    squad,
    targeting: {
      samples: targeting.samples,
      living: targeting.samples ? +(targeting.living / targeting.samples).toFixed(1) : 0,
      allyShare: targeting.living ? +(targeting.ally / targeting.living).toFixed(2) : 0,
      soldierShare: targeting.living ? +(targeting.soldier / targeting.living).toFixed(2) : 0,
      courierShare: targeting.living ? +(targeting.courier / targeting.living).toFixed(2) : 0,
      otherShare: targeting.living ? +(targeting.other / targeting.living).toFixed(2) : 0,
      allyShareEngaged: targeting.ally + targeting.courier
        ? +(targeting.ally / (targeting.ally + targeting.courier)).toFixed(2)
        : 0,
      soldierShareEngaged: targeting.soldier + targeting.courier
        ? +(targeting.soldier / (targeting.soldier + targeting.courier)).toFixed(2)
        : 0,
      byLeg: Object.fromEntries(
        Object.entries(targeting.byLeg).map(([leg, row]) => [
          leg,
          {
            samples: row.samples,
            living: row.samples ? +(row.living / row.samples).toFixed(1) : 0,
            allyShare: row.living ? +(row.ally / row.living).toFixed(2) : 0,
            soldierShare: row.living ? +(row.soldier / row.living).toFixed(2) : 0,
            courierShare: row.living ? +(row.courier / row.living).toFixed(2) : 0,
            otherShare: row.living ? +(row.other / row.living).toFixed(2) : 0,
            soldierShareEngaged: row.soldier + row.courier ? +(row.soldier / (row.soldier + row.courier)).toFixed(2) : 0,
          },
        ]),
      ),
    },
    timeline: report.timeline
      .filter(t => t.type.startsWith('objective:') || t.type.startsWith('l4.'))
      .map(t => `${t.type}@${t.t.toFixed(0)}`),
  });
  console.log(JSON.stringify(out.at(-1)));
}
process.exit(0);
