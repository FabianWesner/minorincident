const R = process.cwd();
const { runLevel } = await import(`${R}/tools/sim-runner/levels.ts`);
const { startCampaign } = await import(`${R}/src/sim/progression/Campaign.ts`);
const { l8Of } = await import(`${R}/src/levels/L8/access.ts`);
const { carrierTarget } = await import(`${R}/src/levels/L8/actorState.ts`);
const { LevelRunStopped } = await import(`${R}/tools/sim-runner/load.ts`);
const ID = Number(process.argv[2] ?? 99);
let stop = false, seen = false;
try {
await runLevel('L8', 'complete', 1, 200, 'auto', startCampaign('L8', 1), undefined, 0, {
  quality: 'low', stopWhen: () => stop,
  beforeBegin(world: any) {
    world.events.on('sim.tick', () => {
      const e = world.entities.get(ID);
      if (!e) return;
      if (!seen) { seen = true; console.log(world.tick, 'FIRST', JSON.stringify({ arch: e.archetype, at: e.transform, hidden: e.hidden, gate: e.levelActor, pending: e.pendingAdmission })); }
      if (world.tick % 120 === 0) console.log(world.tick, 'at', e.transform.x.toFixed(1), e.transform.z.toFixed(1), 'hp', e.health.current, 'st', e.infected?.state, 'hid', !!e.hidden, 'goal', e.infected?.goal, 'lvl', JSON.stringify(e.levelActor ?? null).slice(0, 120), 'P', world.entities.get(1).transform.x.toFixed(1), world.entities.get(1).transform.z.toFixed(1));
      if (world.tick % 600 === 0 && world.tick > 5000) {
        const z = l8Of(world.systems.missions); const st = z.state; const k = world.entities.get(st.pondKeeperId); const ai = world.systems.infected;
        console.log(world.tick, 'DOG', JSON.stringify({ dogId: st.dogId, keeper: st.pondKeeperId, kAtt: st.keeperAttacked, kCiv: !!k?.civilian, kInf: !!k?.infection, kHp: k?.health.current, kAt: k && [k.transform.x.toFixed(1), k.transform.z.toFixed(1)], kSurv: k?.civilian?.survivor?.mode, carrier: carrierTarget(e), scripted: e.infected?.scripted, active: ai.active.includes(e), offscreen: ai.director.offscreen(e.transform, e.transform.y - 0.7), cp: world.systems.missions.state.checkpoint, recycled: st.strandedRecycled, arrivals: (st.arrivals ?? []).map((a: any) => a.id).includes(ID) }));
      }
      if (world.tick > 11000) stop = true;
    });
  },
});
} catch (e) { if (!(e instanceof LevelRunStopped)) throw e; }
