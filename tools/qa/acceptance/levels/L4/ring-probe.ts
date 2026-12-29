/**
 * L4 siren ring probe (lane l4-ring-walk): runs the opening bot (profile via L4_PROFILE, seeds via argv) and reports, while the siren is armed
 * and unrung: the most infected inside the ring (ringClearM) at any 0.5 s sample, the biggest one-tick move of any infected within 16 m of the
 * siren (m/tick, infected speed cap is checked by the unit test), and how long the courier took from first within 3 m of the siren to ringing it.
 * Usage: L4_PROFILE=complete npx tsx tools/qa/acceptance/levels/L4/ring-probe.ts 1,2
 */
import { runL4 } from './runner';
import { loadMission } from '../../../../sim-runner/load';
import { dHypot } from '../../../../../src/core/deterministicMath';
import { l4 } from '../../../../../src/levels/L4/data';

const seeds = (process.argv[2] ?? '1,2').split(',').map(Number);
for (const seed of seeds) {
  const { world: w, mission: m } = await loadMission('L4', seed);
  const ring = m.def.anchors['l4-siren'],
    prev = new Map<number, { x: number; z: number }>();
  let maxInRing = 0,
    maxJump = 0,
    jumps = 0,
    arrived = -1,
    rang = -1;
  const off = w.events.on('l4.siren', () => (rang = w.tick));
  runL4(w, m, (process.env.L4_PROFILE ?? 'complete') as 'complete', {
    seed,
    maxSeconds: 900,
    stopWhen: () => {
      const armed = !!m.state.states['siren-armed'] && !m.state.l4!.sirenAt;
      const p = w.entities.get(1)!.transform;
      if (armed && arrived < 0 && dHypot(p.x - ring.x, p.z - ring.z) < 3) arrived = w.tick;
      if (armed) {
        let n = 0;
        for (const e of w.systems.infected!.active) {
          if (e.health.current <= 0 || e.hidden) continue;
          const d = dHypot(e.transform.x - ring.x, e.transform.z - ring.z),
            o = prev.get(e.id);
          if (d < 16 && o) {
            const j = dHypot(e.transform.x - o.x, e.transform.z - o.z);
            if (j > maxJump) maxJump = j;
            if (j > 0.3) {
              jumps++;
              if (process.env.L4_DEBUG) console.log('jump', w.tick, e.id, e.archetype, e.infected?.state, e.infected?.human?.mode, +j.toFixed(2), 'd', +d.toFixed(1), 'scr', !!e.infected?.scripted, 'emerg', !!e.emerging);
            }
          }
          prev.set(e.id, { x: e.transform.x, z: e.transform.z });
          if (d < l4.opening.ringClearM) n++;
        }
        if (w.tick % 30 === 0 && n > maxInRing) maxInRing = n;
        if (process.env.L4_DEBUG && arrived >= 0 && w.tick % 30 === 0) console.log('t', ((w.tick - arrived) / 60).toFixed(1), 'courier d', dHypot(p.x - ring.x, p.z - ring.z).toFixed(1), 'hp', w.entities.get(1)!.health.current, w.systems.infected!.active.filter(e => e.health.current > 0 && dHypot(e.transform.x - ring.x, e.transform.z - ring.z) < 4).map(e => e.archetype.slice(9) + ':' + e.infected?.state + (e.infected?.scripted ? 's' : '') + ':' + dHypot(e.transform.x - ring.x, e.transform.z - ring.z).toFixed(1)).join(' '));
      } else prev.clear();
      return rang >= 0 && w.tick > rang + 60;
    },
  });
  off();
  console.log(JSON.stringify({ seed, profile: process.env.L4_PROFILE ?? 'complete', maxInRing, maxJumpM: +maxJump.toFixed(2), jumpsOver0_3: jumps, atSirenToRingS: arrived >= 0 && rang >= 0 ? +((rang - arrived) / 60).toFixed(1) : null }));
}
process.exit(0);
