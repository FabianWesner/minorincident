// usage (tree root): node --import tsx/esm tools/qa/acceptance/levels/L8/probes/misses.mts <seed> [below=90]
// One acceptance low/complete probeRun (as seed.mts) that prints EVERY bounded-reach sample below `below` % (the receipt
// only keeps the worst one), with each blocked body's arena role, so all L8-06 misses of a seed are seen in one run.
const R = process.cwd();
const { SimObserver } = await import(`${R}/tools/qa/accept/observer.ts`);
const { probeRun, provenance } = await import(`${R}/tools/qa/accept/probe.ts`);
const { arenaBoss } = await import(`${R}/src/levels/L8/actorState.ts`);
const seed = Number(process.argv[2] ?? 1),
  below = Number(process.argv[3] ?? 90);
const r2 = (v: number) => Math.round(v * 10) / 10;
// The path census lives on the observer's (unexported) threat ledger: patch its prototype once the first one exists.
const observerProto = SimObserver.prototype as any,
  install = observerProto.installThreat;
let last = -1,
  patched = false;
observerProto.installThreat = function (this: any) {
  if (!patched) {
    patched = true;
    const proto = Object.getPrototypeOf(this.threat),
      original = proto.recordPaths;
    proto.recordPaths = function (this: any, alive: any[], excluded: any, reachable: any, positions: any, bounded: any) {
      report(this.world, bounded);
      return original.call(this, alive, excluded, reachable, positions, bounded);
    };
  }
  return install.call(this);
};
function report(w: any, bounded: any) {
  if (bounded.nearby && w.tick !== last && (bounded.reachable / bounded.nearby) * 100 < below) {
    last = w.tick;
    const p = w.entities.get(1).transform;
    const who = bounded.blockedIds.map((id: number) => {
      const e = w.entities.get(id),
        b = arenaBoss(e);
      return {
        id,
        at: [r2(e.transform.x), r2(e.transform.y ?? 0), r2(e.transform.z)],
        d: r2(Math.hypot(e.transform.x - p.x, e.transform.z - p.z)),
        arch: e.infected?.archetype ?? e.archetype,
        state: e.infected?.state,
        boss: b ? { arena: b.arena, slot: b.slot, roof: b.roof, trav: !!b.traversal, hunt: !!b.hunt, eng: b.engaged } : undefined,
        special: e.infected?.specialAttack?.move,
        pend: !!e.pendingAdmission,
      };
    });
    console.log('MISS', w.tick, `${bounded.reachable}/${bounded.nearby}`, 'P', r2(p.x), r2(p.z), JSON.stringify(who));
  }
}
const r = await probeRun('L8', 'low', 'complete', provenance(undefined, 'L8'), seed);
const deaths = (r.observation?.ledger ?? []).filter((e: any) => e.type === 'player.died').map((e: any) => e.tick);
console.log('RUN', JSON.stringify({ seed, completed: r.run?.completed, time: r.run?.time, deaths, error: r.error }));
for (const p of r.threat.phases) if (p.boundedPaths) console.log('REACH', p.key, p.boundedPaths.samples, p.boundedPaths.minimumPercent, p.boundedPaths.worstTick);
