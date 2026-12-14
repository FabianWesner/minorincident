const R = process.cwd();
const { runLevel } = await import(`${R}/tools/sim-runner/levels.ts`);
const { startCampaign } = await import(`${R}/src/sim/progression/Campaign.ts`);
const { SimObserver } = await import(`${R}/tools/qa/accept/observer.ts`);
const { l8Of } = await import(`${R}/src/levels/L8/access.ts`);
const IDS = (process.argv[2] ?? '24,5,9').split(',').map(Number);
let observer: any;
const r = (v: number) => Math.round(v * 100) / 100;
await runLevel('L8', 'complete', 1, 210, 'auto', startCampaign('L8', 1), undefined, 0, {
  quality: 'low', passive: true,
  beforeBegin(world: any) {
    observer = new SimObserver(world, 'L8', { acceptance: false, quality: 'low' });
    let printedKind = false;
    world.events.on('sim.tick', () => {
      const z = l8Of(world.systems.missions);
      if (!z?.state.breachedAt || world.tick % 30) return;
      const p = world.entities.get(1);
      const ps = Math.hypot(p.survivor.velocity.x, p.survivor.velocity.z);
      if (!printedKind) { printedKind = true; for (const id of IDS) { const e = world.entities.get(id); console.log('KIND', id, e?.archetype, e?.kind, JSON.stringify({ civ: e?.civilian && { state: e.civilian.state, ally: e.civilian.ally, surv: e.civilian.survivor, role: e.civilian.role }, escort: e?.escort }).slice(0, 600)); } }
      const parts = IDS.map(id => { const e = world.entities.get(id); if (!e) return `${id}:none`; const c = e.civilian; return `${id}@${r(e.transform.x)},${r(e.transform.z)} gap${r(Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z))} sp${r(e.motion?.speed ?? 0)} st=${c?.state} m=${c?.survivor?.mode} slot=${c?.survivor?.slot} cov=${!!c?.survivor?.cover} aw=${!!c?.survivor?.arenaWait} ally=${c?.ally ? (c.ally.follow ? 'f' : '-') + (c.ally.hold ? 'h' : '') + (c.ally.engage ? 'e' : '') : ''} loco=${e.locomotion?.gait ?? e.locomotion?.mode ?? ''} path=${c?.path?.length}`; });
      console.log(world.tick, 'P', r(p.transform.x), r(p.transform.z), 'ps', r(ps), 'win', observer.probe?.followerWindow?.(world) ?? '', parts.join(' | '));
    });
  },
  beforeDispose() {
    const t = observer.finishThreat();
    const b = t.phases.find((x: any) => x.key === 'phase/breached');
    console.log('SPEEDS', JSON.stringify(b?.followerSpeeds), JSON.stringify(b?.flags));
  },
});
