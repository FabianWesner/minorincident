/**
 * Sharded native acceptance (pure planning + scheduling). `qa:accept` used to run every level's parts one after another
 * in one process (only the threat stages were parallel). Each part is independent or depends only on files earlier parts
 * write into the shared QA_ACCEPT_ROOT, so they run as separate `accept.ts --only <part>` processes, in parallel, and one
 * assembling run (`--reuse --stage-cache`) then builds the reports from those receipts without recomputing anything.
 * Same computations, same receipts, same rows: tools/qa/accept-sharded.ts --compare proves it row by row.
 *
 * Units per level L:
 *   stage:<id>         one threat stage (skilled/passive/ten-run seeds/holds), cached under receipts/stage-*.json
 *   seed:L:<policy>:<2|3>  the seed extras of a native receipt (receipts/seed-parts, used with QA_ACCEPT_SEED_PARTS=1)
 *   complete:L         low/complete receipt from the cached stages and seed parts (ten-run levels: plus their own probe)
 *   stationary:L       low/stationary native probe (seed extras from the seed parts)
 *   fixtures:L:<tier>:<task|rest>  controlled fixture tasks per tier: each task measured >= splitSeconds alone, the
 *                      cheap rest together (part receipts per task, merged in plan order by the assembly)
 *   checkpoints:L      checkpoint probes on low (needs complete:L); high is relabelled in the assembly
 *   assemble           every level: --reuse --stage-cache, threat audit, reports, indexes (needs all)
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export type Unit = { id: string; args: string[]; after: string[]; cost: number };

/** Default runner seconds when a unit has no measurement yet. */
/** Fixture tasks measured at least this long run as their own unit. */
export const splitSeconds = 45;
const fallbackCost: Record<string, number> = {
  seed: 200,
  complete: 60,
  stationary: 150,
  fixtures: 60,
  checkpoints: 200,
  assemble: 60,
  stage: 120,
};

export function planShards(
  levels: readonly string[],
  stageIds: (level: string) => readonly string[],
  fixtureKeys: (level: string) => readonly string[],
  /** Policies whose low receipt adds seed 2/3 extras (addSeedReceipts): those seeds become their own units. */
  seedPolicies: (level: string) => readonly string[],
  costs: Readonly<Record<string, number>>,
  stageCost: (id: string) => number | undefined = () => undefined,
): Unit[] {
  const units: Unit[] = [];
  const cost = (id: string) =>
    costs[id] ?? (id.startsWith('stage:') ? stageCost(id.slice(6)) : undefined) ?? fallbackCost[id.split(':')[0]];
  const add = (id: string, args: string[], after: string[] = [], seconds = cost(id)) => units.push({ id, args, after, cost: seconds });
  for (const level of levels) {
    const stages = stageIds(level).map(id => `stage:${id}`);
    for (const stage of stages)
      add(stage, [
        '--level',
        level,
        '--only',
        'stages',
        '--stages',
        stage.slice(6),
        '--stage-cache',
        '--tier',
        'low',
        '--policy',
        'complete',
        '--maxWorkers',
        '1',
      ]);
    const seeds = (policy: string) =>
      seedPolicies(level).includes(policy)
        ? [2, 3].map(seed => {
            const id = `seed:${level}:${policy}:${seed}`;
            add(id, [
              '--level',
              level,
              '--only',
              'native',
              '--tier',
              'low',
              '--policy',
              policy,
              '--seed',
              String(seed),
              '--maxWorkers',
              '1',
            ]);
            return id;
          })
        : [];
    add(
      `complete:${level}`,
      // Both tiers: high is the relabelled low receipt (as in the serial run), and fixtures of some levels read it.
      ['--level', level, '--only', 'native', '--policy', 'complete', '--reuse', '--stage-cache', '--maxWorkers', '1'],
      [...stages, ...seeds('complete')],
    );
    add(`stationary:${level}`, ['--level', level, '--only', 'native', '--policy', 'stationary', '--maxWorkers', '1'], seeds('stationary'));
    for (const tier of ['low', 'high']) {
      // Expensive fixture tasks (measured >= splitSeconds) get their own unit; the cheap rest shares one process.
      const keys = fixtureKeys(level);
      const own = keys.filter(key => (costs[`fixtures:${level}:${tier}:${key}`] ?? 0) >= splitSeconds);
      const rest = keys.filter(key => !own.includes(key));
      const restCost = rest.reduce((sum, key) => sum + (costs[`fixtures:${level}:${tier}:${key}`] ?? fallbackCost.fixtures), 0);
      for (const group of [...own.map(key => [key]), ...(rest.length ? [rest] : [])])
        add(
          `fixtures:${level}:${tier}:${group.length === 1 && own.includes(group[0]) ? group[0] : 'rest'}`,
          ['--level', level, '--only', 'fixtures', '--tier', tier, '--fixtures', group.join(','), '--maxWorkers', '1'],
          // Fixtures run after the native receipts in the serial order; L6/L7 fixtures read <level>-<tier>-complete.json.
          [`complete:${level}`],
          own.includes(group[0]) ? cost(`fixtures:${level}:${tier}:${group[0]}`) : restCost,
        );
    }
    add(
      `checkpoints:${level}`,
      ['--level', level, '--only', 'checkpoints', '--tier', 'low', '--policy', 'complete', '--reuse', '--maxWorkers', '1'],
      [`complete:${level}`],
    );
  }
  add(
    'assemble',
    ['--level', levels.join(','), '--reuse', '--stage-cache', '--sharded', '--skip-browser', '--maxWorkers', '1'],
    units.map(unit => unit.id),
  );
  return units;
}

/**
 * Split levels between machines (e.g. runner=3,mac=2 slots) so each level's units stay on one machine (their
 * dependencies never cross machines): longest level first onto the machine that finishes it earliest per slot.
 */
/** The units of these levels without the assembly (one machine's share). */
export const unitsOfLevels = (units: readonly Unit[], levels: ReadonlySet<string>): Unit[] =>
  units.filter(u => u.id !== 'assemble' && levels.has(u.args[1]));

/** Only the assembly, with its dependencies already satisfied elsewhere. */
export const assemblyOnly = (units: readonly Unit[]): Unit[] => units.filter(u => u.id === 'assemble').map(u => ({ ...u, after: [] }));

export function partitionLevels(
  levels: readonly string[],
  units: readonly Unit[],
  groups: readonly { name: string; slots: number; speed?: number }[],
): Map<string, string[]> {
  const levelCost = (level: string) => units.filter(u => u.args[1] === level && u.id !== 'assemble').reduce((sum, u) => sum + u.cost, 0);
  const load = new Map(groups.map(g => [g.name, 0]));
  const out = new Map(groups.map(g => [g.name, [] as string[]]));
  for (const level of [...levels].sort((a, b) => levelCost(b) - levelCost(a) || a.localeCompare(b))) {
    const best = groups
      // speed: how much faster than the runner one slot of this machine is (the Mac ran L1 2.5x faster on 12-13).
      .map(g => ({ g, finish: (load.get(g.name)! + levelCost(level)) / (g.slots * (g.speed ?? 1)) }))
      .sort((a, b) => a.finish - b.finish || a.g.name.localeCompare(b.g.name))[0].g;
    load.set(best.name, load.get(best.name)! + levelCost(level));
    out.get(best.name)!.push(level);
  }
  return out;
}

/** Longest remaining path first (critical path), then cost: the order a free slot takes ready units in. */
export function priorities(units: readonly Unit[]): Map<string, number> {
  const byId = new Map(units.map(unit => [unit.id, unit]));
  const dependents = new Map<string, string[]>();
  for (const unit of units) for (const before of unit.after) dependents.set(before, [...(dependents.get(before) ?? []), unit.id]);
  const memo = new Map<string, number>();
  const tail = (id: string): number => {
    if (memo.has(id)) return memo.get(id)!;
    const value = byId.get(id)!.cost + Math.max(0, ...(dependents.get(id) ?? []).map(tail));
    memo.set(id, value);
    return value;
  };
  return new Map(units.map(unit => [unit.id, tail(unit.id)]));
}

/** Simulated wall time of a plan on `slots` parallel slots (list scheduling by priority); used for --plan. */
export function simulate(units: readonly Unit[], slots: number): { seconds: number; order: { id: string; slot: number; start: number }[] } {
  const priority = priorities(units);
  const done = new Map<string, number>();
  const free = new Array<number>(slots).fill(0);
  const pending = [...units];
  const order: { id: string; slot: number; start: number }[] = [];
  while (pending.length) {
    const slot = free.indexOf(Math.min(...free));
    const now = free[slot];
    const ready = pending.filter(unit => unit.after.every(id => done.has(id) && done.get(id)! <= now));
    if (!ready.length) {
      // Wait for the next unit to finish.
      const next = Math.min(...[...done.values()].filter(t => t > now), ...free.filter(t => t > now));
      free[slot] = Number.isFinite(next) ? next : now + 1;
      continue;
    }
    ready.sort((a, b) => priority.get(b.id)! - priority.get(a.id)! || a.id.localeCompare(b.id));
    const unit = ready[0];
    pending.splice(pending.indexOf(unit), 1);
    order.push({ id: unit.id, slot, start: now });
    free[slot] = now + unit.cost;
    done.set(unit.id, free[slot]);
  }
  return { seconds: Math.max(...done.values()), order };
}

type Row = {
  id: string;
  status?: string;
  currentStatus?: string;
  value?: unknown;
  checks?: { clause?: string; status?: string; value?: unknown; tier?: string; policy?: string }[];
};
/** Comparable view of a level report: rows and globals without receipt paths or timestamps. */
export function comparable(report: { rows: Row[]; globals: Row[]; policies?: { policy: string; tier?: string; error?: string }[] }) {
  const row = (r: Row) => ({
    id: r.id,
    status: r.status,
    currentStatus: r.currentStatus,
    value: r.value,
    checks: (r.checks ?? []).map(c => ({ clause: c.clause, status: c.status, value: c.value, tier: c.tier, policy: c.policy })),
  });
  return {
    rows: report.rows.map(row),
    globals: report.globals.map(row),
    policies: (report.policies ?? []).map(p => ({ policy: p.policy, tier: p.tier, error: p.error ?? null })),
  };
}

/** Differences between two acceptance roots: per level rows/globals/policies, threat flags, machine verdicts. */
export function compareRoots(a: string, b: string, only?: readonly string[]): string[] {
  const read = (root: string, file: string) =>
    existsSync(join(root, file)) ? JSON.parse(readFileSync(join(root, file), 'utf8')) : undefined;
  const strip = (text: string) => text.replaceAll(a, '<root>').replaceAll(b, '<root>');
  const levels = [...new Set([a, b].flatMap(root => (existsSync(root) ? readdirSync(root).filter(f => /^L\d+\.json$/.test(f)) : [])))]
    .filter(file => !only || only.includes(file.replace('.json', '')))
    .sort();
  const out: string[] = [];
  for (const file of levels) {
    const [ra, rb] = [read(a, file), read(b, file)];
    if (!ra || !rb) {
      out.push(`${file}: missing in ${ra ? b : a}`);
      continue;
    }
    const [ca, cb] = [comparable(ra), comparable(rb)];
    for (const key of ['rows', 'globals'] as const) {
      const ids = [...new Set([...ca[key], ...cb[key]].map(r => r.id))];
      for (const id of ids) {
        const [x, y] = [ca[key].find(r => r.id === id), cb[key].find(r => r.id === id)];
        if (strip(JSON.stringify(x)) !== strip(JSON.stringify(y)))
          out.push(`${file} ${key} ${id}: ${strip(JSON.stringify(x)).slice(0, 300)} != ${strip(JSON.stringify(y)).slice(0, 300)}`);
      }
    }
    if (JSON.stringify(ca.policies) !== JSON.stringify(cb.policies)) out.push(`${file} policies differ`);
  }
  // With `only`, roots may cover different level sets: compare those levels' flags and skip the all-level machine index.
  const flags = (root: string) =>
    JSON.stringify(
      ((read(root, 'threat/audit.json')?.flags ?? null) as string[] | null)?.filter(f => !only || only.some(l => f.startsWith(`${l}/`))) ??
        null,
    );
  if (flags(a) !== flags(b)) out.push(`threat flags: ${flags(a)} != ${flags(b)}`);
  const machine = (root: string) =>
    JSON.stringify(((read(root, 'machine.json')?.rows ?? []) as { id: string; verdict: string }[]).map(r => [r.id, r.verdict]));
  if (!only && machine(a) !== machine(b)) out.push('machine.json verdicts differ');
  return out;
}
