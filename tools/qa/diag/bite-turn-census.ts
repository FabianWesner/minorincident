// PO 2026-11-29: "When anyone, pedestrians, policemen, soldiers, are attacked by a zombie, they become zombies themselves after a few
// moments. Is this what happens? Check all the levels." Native census (no game changes, no browser).
//   node --import tsx/esm tools/qa/diag/bite-turn-census.ts <L1..L10> <bot|passive> [seed=1] [maxSeconds=600] [low|high]
//   node --import tsx/esm tools/qa/diag/bite-turn-census.ts --table        (merges docs/reports/bite-turn-census/data/*.json)
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { runLevel } from '../../sim-runner/levels';
import type { RunnerLevel } from '../../sim-runner/levels';
import { storyProtected, isCorgi } from '../../../src/sim/npc/storyProtection';
import type { EntitySnapshot } from '../../../src/sim/world/types';

const dir = 'docs/reports/bite-turn-census/data';
type Outcome = 'pre-placed-corpse' | 'turned' | 'killed-at-cap' | 'cap-timeout' | 'died-no-turn' | 'killed-while-turning' | 'removed' | 'alive-wounded' | 'alive-attacked' | 'alive-untouched';
interface Rec {
  id: number; role: string; firstTick: number; attacks: { tick: number; kind: string; src: string; srcArch: string; amount?: number; protected: boolean; turns?: boolean; dir?: string }[];
  infectionTick?: number; turnedTick?: number; deadTick?: number; removedTick?: number; pos?: [number, number]; hpMin: number; scripted?: boolean; pre?: boolean;
}
const roleOf = (e: EntitySnapshot): string | null => {
  const c = e.civilian;
  if (c) {
    if (c.pet || isCorgi(e)) return null;
    if (c.zooAnimal) return `zoo:${c.zooAnimal}`;
    if (c.survivor) return `survivor(${c.survivor.key})`;
    if (c.ally) return `ally:${c.ally.role}`;
    return c.adult ? 'civilian' : 'child';
  }
  if (e.escort) return e.escort.child ? 'escort:child' : 'escort';
  if (e.survivor) return 'survivor';
  return null;
};
export async function census(level: RunnerLevel, policy: 'bot' | 'passive', seed: number, maxSeconds: number, tier: 'low' | 'high' = 'low') {
  const recs = new Map<number, Rec>(), hits = new Map<number, { tick: number; src: number; type: string; action: string }>();
  const spawnFail: { tick: number; pos: number[]; msg: string; count: number; cap: number }[] = [], finStack = new Map<number, string>(), capBite = new Set<number>(), turnedEv = new Set<number>(), seenAt = new Map<number, [number, number]>();
  let w!: import('../../../src/sim/world/SimWorld').SimWorld;
  const get = (e: EntitySnapshot): Rec | null => {
    if (e.id === 1 || e.kind === 'player') return null;
    const role = roleOf(e); if (!role) return null;
    let r = recs.get(e.id); if (!r) { r = { id: e.id, role, firstTick: w.tick, attacks: [], hpMin: e.health?.current ?? 0, pre: e.civilian?.state === 'finished' || (e.health?.current ?? 1) <= 0 }; recs.set(e.id, r); }
    return r;
  };
  const who = (id: number) => id === 1 ? 'player' : (w.entities.get(id)?.archetype ?? w.entities.get(id)?.civilian?.ally?.role ?? w.entities.get(id)?.kind ?? 'gone');
  const src = (id: number) => { const s = w.entities.get(id); return { src: s ? (s.faction ?? s.kind ?? '?') : 'gone', srcArch: s?.archetype ?? s?.civilian?.ally?.role ?? '?' }; };
  const hooks = {
    quality: tier, passive: policy === 'passive',
    beforeBegin: (world: typeof w) => {
      w = world; const ev = world.events;
      // Failed conversions (Outbreak.rise falls back to kill when ai.spawn throws): remember why.
      const ai = world.infected!, spawn0 = ai.spawn.bind(ai);
      ai.spawn = ((id: string, pos: { x: number; z: number }, opts: unknown, conversion?: boolean) => { try { return spawn0(id, pos, opts as never, conversion); } catch (err) { if (conversion) spawnFail.push({ tick: world.tick, pos: [Math.round(pos.x), Math.round(pos.z)], msg: String((err as Error).message), count: ai.director.count, cap: ai.director.cap }); throw err; } }) as typeof ai.spawn;
      // Every damage attempt on a human (Damage.apply returns early for civilians, so combat.hit is not always emitted).
      const dmg = world.combat!.damage, orig = dmg.apply.bind(dmg);
      dmg.apply = ((hit: Parameters<typeof orig>[0], ...rest: unknown[]) => { hits.set(hit.targetId, { tick: world.tick, src: hit.sourceId, type: hit.type, action: hit.actionId }); return (orig as (...a: unknown[]) => number)(hit, ...rest); }) as typeof dmg.apply;
      ev.on('civilian.grabbed', e => { if (e.type !== 'civilian.grabbed') return; const t = world.entities.get(e.targetId); const r = t && get(t); if (r && t) r.attacks.push({ tick: e.tick, kind: 'grab', ...src(e.sourceId), protected: storyProtected(world, t) }); });
      ev.on('outbreak.bite', e => { if (e.type !== 'outbreak.bite') return; const t = world.entities.get(e.targetId); const r = t && get(t); if (r && t) { r.attacks.push({ tick: e.tick, kind: 'bite', ...src(e.sourceId), turns: e.turns, protected: false, dir: (() => { const ai = world.infected!; let tu = 0; for (const x of world.entities.iterate()) if (x.infection) tu++; return `count=${ai.director.count} turning=${tu} cap=${ai.director.cap} reserved=${ai.director.reserved} pool=${ai.pool.length}`; })() }); if (!e.turns) capBite.add(e.targetId); } });
      ev.on('civilian.finished', e => { if (e.type === 'civilian.finished') finStack.set(e.id, (new Error().stack ?? '').split('\n').slice(2, 9).map(l => l.trim().replace(/^at /, '').replace(/\(.*[\\/]/, '(')).filter(l => !/EventBus|emit/.test(l)).slice(0, 3).join(' < ')); });
      ev.on('civilian.turned', e => { if (e.type === 'civilian.turned') turnedEv.add(e.id); });
      ev.on('infected.attack', e => {
        if (e.type !== 'infected.attack' || !(e.amount > 0)) return; const t = world.entities.get(e.targetId); if (!t) return; const r = get(t); if (!r) return;
        r.attacks.push({ tick: e.tick, kind: `atk:${e.special ?? 'melee'}`, ...src(e.sourceId), amount: e.amount, protected: storyProtected(world, t) });
      });
      ev.on('combat.hit', e => {
        if (e.type !== 'combat.hit') return; const t = world.entities.get(e.targetId); if (!t) return; const r = get(t); if (!r) return;
        const s = src(e.sourceId);
        if (s.src === 'infected' && e.amount > 0) r.attacks.push({ tick: e.tick, kind: `hit:${e.actionId}`, ...s, amount: e.amount, protected: storyProtected(world, t) });
      });
    },
    onTick: (world: typeof w) => {
      for (const e of world.entities.iterate()) get(e);
      for (const [id, r] of recs) {
        const e = world.entities.get(id);
        if (!e) { if (r.removedTick === undefined) { r.removedTick = world.tick; r.pos = seenAt.get(id)?.map(Math.round) as [number, number]; } continue; }
        r.hpMin = Math.min(r.hpMin, e.health?.current ?? r.hpMin);
        seenAt.set(id, [e.transform.x, e.transform.z]);
        if (e.infection && r.infectionTick === undefined) r.infectionTick = world.tick;
        if (e.infected && r.turnedTick === undefined) { r.turnedTick = world.tick; if (!turnedEv.has(id)) r.scripted = true; }
        if (r.deadTick === undefined && !e.infected && (e.civilian?.state === 'finished' || (e.health && e.health.current <= 0 && !e.infection) || e.escort?.state === 'dead')) { r.deadTick = world.tick; r.pos = [Math.round(e.transform.x), Math.round(e.transform.z)]; }
      }
    },
  };
  const report = await runLevel(level, 'complete', seed, maxSeconds, 'auto', undefined, undefined, 0, hooks);
  const rows = [...recs.values()].map(r => {
    const attacked = r.attacks.length > 0; let outcome: Outcome, cause = '';
    if (r.pre && !r.attacks.length) outcome = 'pre-placed-corpse';
    else if (r.turnedTick !== undefined) outcome = 'turned';
    else if (r.deadTick !== undefined) {
      if (capBite.has(r.id)) { outcome = 'killed-at-cap'; cause = 'infected cap (bite turns=false)'; }
      else if (r.infectionTick !== undefined && /Outbreak.(transform|rise)/.test(finStack.get(r.id) ?? '')) { outcome = 'cap-timeout'; cause = 'waited 30 s at the full infected cap, no slot freed'; }
      else if (r.infectionTick !== undefined) { outcome = 'killed-while-turning'; const h = hits.get(r.id); cause = h ? `${h.type}/${h.action} from #${h.src} (${who(h.src)}) ${((r.deadTick! - h.tick) / 60).toFixed(1)}s before` : `no damage attempt; finished via ${finStack.get(r.id) ?? '?'}`; }
      else {
        outcome = 'died-no-turn'; const h = hits.get(r.id), near = h && r.deadTick - h.tick <= 90;
        const lastInfHit = [...r.attacks].reverse().find(a => /^(hit|atk):/.test(a.kind));
        if (near && h) cause = `${h.type} ${h.action} from #${h.src} (${who(h.src)})`;
        else cause = lastInfHit && r.deadTick - lastInfHit.tick <= 90 ? `infected-hit ${lastInfHit.kind}` : `no damage attempt; finished via ${finStack.get(r.id) ?? 'direct state/health write'}`;
      }
    } else if (r.removedTick !== undefined) { outcome = 'removed'; cause = attacked ? 'attacked, then removed (escape/evac/despawn)' : 'escape/evac/despawn'; }
    else if (attacked) outcome = r.attacks.some(a => /^(hit|atk):/.test(a.kind)) ? 'alive-wounded' : 'alive-attacked';
    else outcome = 'alive-untouched';
    return { ...r, outcome, cause, attacked, protectedOnly: attacked && r.attacks.every(a => a.protected) };
  });
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/${level}-${policy}${tier === 'high' ? '-high' : ''}.json`, JSON.stringify({ level, policy, tier, seed, maxSeconds, simSeconds: report.time, spawnFail, completed: report.completed, outcome: report.outcome, rows }));
  console.log(`${level} ${policy}: ${rows.length} humans, outcome ${report.outcome}, ${report.time.toFixed(0)}s sim`);
}
function table() {
  const files = readdirSync(dir).filter(f => f.endsWith('.json')).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const out: string[] = [];
  const cols: Outcome[] = ['pre-placed-corpse', 'turned', 'killed-at-cap', 'cap-timeout', 'killed-while-turning', 'died-no-turn', 'alive-wounded', 'alive-attacked', 'removed', 'alive-untouched'];
  for (const f of files) {
    const d = JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')); const roles = new Map<string, Record<string, number>>();
    for (const r of d.rows) { r.role = r.role.replace(/\(.*\)/, ''); const m = roles.get(r.role) ?? {}; m[r.outcome] = (m[r.outcome] ?? 0) + 1; if (r.outcome === 'turned' && r.scripted) m.scripted = (m.scripted ?? 0) + 1; if (r.attacked && r.protectedOnly) m.protectedAttacked = (m.protectedAttacked ?? 0) + 1; roles.set(r.role, m); }
    out.push(`\n### ${d.level} ${d.policy} ${d.tier ?? 'low'} (seed ${d.seed}, ${Math.round(d.simSeconds)} s sim of cap ${d.maxSeconds}, ${d.outcome})\n`);
    out.push(`| role | ${cols.join(' | ')} | scripted-turns | attacked-only-while-protected |`, `|---|${cols.map(() => '--:').join('|')}|--:|--:|`);
    for (const [role, m] of [...roles].sort()) out.push(`| ${role} | ${cols.map(c => m[c] ?? 0).join(' | ')} | ${m.scripted ?? 0} | ${m.protectedAttacked ?? 0} |`);
    if (d.spawnFail?.length) out.push('', `Failed conversions (ai.spawn threw inside Outbreak.rise, victim killed): ${d.spawnFail.map((f: { tick: number; msg: string; pos: number[]; count: number; cap: number }) => `t=${(f.tick / 60).toFixed(0)}s ${f.msg} at ${f.pos} (count ${f.count}/cap ${f.cap})`).join('; ')}`);
    const bad = d.rows.filter((r: Rec & { outcome: string; cause: string }) => r.outcome === 'died-no-turn' || r.outcome === 'killed-while-turning');
    if (bad.length) { out.push('', 'Non-turning deaths:', '', '| id | role | outcome | cause | tick (s) | pos | last attack |', '|--:|---|---|---|--:|---|---|'); for (const r of bad) { const a = r.attacks[r.attacks.length - 1]; out.push(`| ${r.id} | ${r.role} | ${r.outcome} | ${r.cause} | ${((r.deadTick ?? 0) / 60).toFixed(0)} | ${r.pos?.join(',') ?? ''} | ${a ? `${a.kind} by ${a.srcArch}` : 'none (never attacked by infected)'} |`); } }
  }
  console.log(out.join('\n'));
}
if (process.argv[2] === '--table') table();
else if (process.argv[2]) { await census(process.argv[2] as RunnerLevel, (process.argv[3] ?? 'bot') as 'bot' | 'passive', Number(process.argv[4] ?? 1), Number(process.argv[5] ?? 600), (process.argv[6] ?? 'low') as 'low' | 'high'); process.exit(0); }
