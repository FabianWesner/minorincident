/** Tracks visible actors for passive-ally, backwards-motion and frozen-infected playtest issues. */
import type { Eyes } from './eyes';
import type { createIssueReporter } from './report';
export function createActorAudit(issue: ReturnType<typeof createIssueReporter>) {
  const allyWatch = new Map<number, { still: number; hits: number; backwards: number; lastHp: number; reported: Set<string> }>();
  const enemyWatch = new Map<number, { still: number; since: number; reported: boolean }>();
  const watchAllies = async (e: Eyes) => {
    for (const a of e.allies) {
      const w = allyWatch.get(a.id) ?? { still: 0, hits: 0, backwards: 0, lastHp: a.hp, reported: new Set<string>() };
      allyWatch.set(a.id, w);
      const hit = a.hp < w.lastHp;
      w.lastHp = a.hp;
      const attacker = e.enemies.some(b => Math.hypot(b.x - a.x, b.z - a.z) < 1.6);
      w.still = attacker && !a.moving && !a.attacking ? w.still + 1 : 0;
      w.hits = w.still ? w.hits + (hit ? 1 : 0) : 0;
      // Only when it is really being hurt: the PO saw survivors hold still while zombies chew on them.
      if (w.still > 25 && w.hits >= 2 && !w.reported.has('still')) {
        w.reported.add('still');
        await issue(
          'P1',
          'ally-passive',
          `Ally ${a.kind}#${a.id} (${a.state}) stands still with an infected attacking it for ~4 s${hit ? ', losing health' : ''} (hp ${a.hp}/${a.max})`,
        );
      }
      if (a.corpse && a.hp >= a.max && !w.reported.has('dead-full')) {
        w.reported.add('dead-full');
        await issue('P2', 'ally-dead-full-health', `Ally ${a.kind}#${a.id} lies as a corpse but reports full health ${a.hp}/${a.max}`);
      }
      if (a.speed > 0.8) {
        const fx = Math.cos(a.yaw),
          fz = Math.sin(a.yaw),
          fx2 = Math.sin(a.yaw),
          fz2 = Math.cos(a.yaw),
          v = Math.hypot(a.vx, a.vz) || 1;
        // Yaw convention differs by system; count only when both conventions say backwards.
        const back = (fx * a.vx + fz * a.vz) / v < -0.7 && (fx2 * a.vx + fz2 * a.vz) / v < -0.7;
        w.backwards = back ? w.backwards + 1 : Math.max(0, w.backwards - 1);
        if (w.backwards > 20 && !w.reported.has('backwards')) {
          w.reported.add('backwards');
          await issue(
            'P1',
            'ally-backwards',
            `Ally ${a.kind}#${a.id} (${a.state}) moves opposite to its facing for ~3 s (speed ${a.speed.toFixed(1)} m/s)`,
          );
        }
      }
    }
    // A checkpoint retry can bring the same id back on a different street.
    // Time only a continuous observation within the watch radius.
    const nearby = new Set(e.enemies.filter(b => b.d <= 10).map(b => b.id));
    for (const id of enemyWatch.keys()) if (!nearby.has(id)) enemyWatch.delete(id);
    for (const b of e.enemies) {
      if (b.d > 10) continue;
      const w = enemyWatch.get(b.id) ?? { still: 0, since: e.tick, reported: false };
      enemyWatch.set(b.id, w);
      w.still = !b.moving && !b.attacking && (b.state === 'chase' || b.state === 'attack') && b.d > 1.8 ? w.still + 1 : 0;
      if (w.still <= 1) w.since = e.tick;
      if ((w.still > 30 || e.tick - w.since >= 300) && !w.reported) {
        w.reported = true;
        const elapsed = ((e.tick - w.since) / 60).toFixed(1);
        await issue(
          'P2',
          'enemy-frozen',
          `Infected #${b.id} in state ${b.state} ${b.d.toFixed(1)} m away has not moved for ${elapsed} s${b.special ? ` during ${b.special}` : ''}`,
        );
      }
    }
  };

  return {
    sample: watchAllies,
    reset() {
      allyWatch.clear();
      enemyWatch.clear();
    },
  };
}
