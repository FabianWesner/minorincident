/** Death sources of a playtest output (needs PLAYTEST_COMBAT_AUDIT=1, which logs every combat.hit on the courier): for each courier death,
 * the hits of the 12 s before it with source, move, amount, source height (LEDGE = y >= 2.5) and distance, plus totals per move.
 * node --import tsx/esm tools/playtest/death-sources.ts <out dir> [...] */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

interface Hit {
  tick: number;
  actionId: string;
  source?: string;
  amount: number;
  targetId: number;
  sourceId: number;
  position?: { x: number; y: number; z: number };
  targetHp?: number;
}
export function deathSources(dir: string): { file: string; deaths: { tick: number; hits: string[] }[]; byMove: Record<string, number> }[] {
  return readdirSync(dir)
    .filter(f => /^log-.*\.jsonl$/.test(f))
    .map(file => {
      const hits: Hit[] = [],
        deaths: number[] = [];
      let lastHp = 100,
        playerAt = { x: 0, z: 0 };
      for (const line of readFileSync(join(dir, file), 'utf8').split('\n')) {
        if (!line) continue;
        const row = JSON.parse(line) as {
          damage?: (Hit & { type?: string })[];
          observation?: { tick: number; player?: { x: number; z: number; hp: number } };
        };
        for (const d of row.damage ?? []) if (d.type === 'combat.hit' && d.targetId === 1 && d.amount > 0) hits.push(d);
        const p = row.observation?.player;
        if (p) {
          playerAt = p;
          if (p.hp <= 0 && lastHp > 0) deaths.push(row.observation!.tick);
          lastHp = p.hp;
        }
      }
      void playerAt;
      // A death is the first hit that brought the courier to 0 (targetHp), observation ticks are a fallback.
      const killTicks = hits.filter(h => (h.targetHp ?? 1) <= 0).map(h => h.tick);
      const ticks = killTicks.length ? killTicks : deaths;
      const fmt = (h: Hit) =>
        `t${h.tick} ${h.source?.replace('infected.', '') ?? '?'} ${h.actionId.replace(/^infected\./, '')} ${Math.round(h.amount)}${(h.position?.y ?? 0) >= 2.5 ? ' LEDGE' : ''} y=${h.position?.y?.toFixed(1) ?? '?'} hp->${Math.round(h.targetHp ?? NaN)}`;
      const byMove: Record<string, number> = {};
      for (const h of hits) {
        const k = `${h.source?.replace('infected.', '') ?? '?'} ${h.actionId.replace(/^infected\./, '')}${(h.position?.y ?? 0) >= 2.5 ? ' LEDGE' : ''}`;
        byMove[k] = Math.round((byMove[k] ?? 0) + h.amount);
      }
      return { file, deaths: ticks.map(t => ({ tick: t, hits: hits.filter(h => h.tick <= t && h.tick > t - 720).map(fmt) })), byMove };
    });
}
if (import.meta.url === `file://${process.argv[1]}`)
  for (const dir of process.argv.slice(2)) console.log(dir, JSON.stringify(deathSources(dir), null, 1));
