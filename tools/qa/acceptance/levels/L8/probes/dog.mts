const R = process.cwd();
const { runLevel } = await import(`${R}/tools/sim-runner/levels.ts`);
const { startCampaign } = await import(`${R}/src/sim/progression/Campaign.ts`);
const { l8Of } = await import(`${R}/src/levels/L8/access.ts`);
const seed = Number(process.argv[2] ?? 1), from = Number(process.argv[3] ?? 0), every = Number(process.argv[4] ?? 120);
const run = await runLevel('L8', 'complete', seed, Number(process.argv[5] ?? 1200), 'auto', startCampaign('L8', seed), undefined, 0, {
  quality: 'low',
  beforeBegin(world: any) {
    world.events.on('sim.tick', () => {
      if (world.tick < from || world.tick % every) return;
      const p = world.entities.get(1).transform, z = l8Of(world.systems.missions);
      const r = (v: number) => Math.round(v * 10) / 10;
      const dogs = [...world.entities.iterate()].filter((e: any) => e.companion);
      const el = z?.state.arenas.find((a: any) => a.id === 'elephant'); const ehp = (el?.ids ?? []).map((id: number) => r(world.entities.get(id)?.health.current ?? -1)).join('/');
      console.log(world.tick, 'P', r(p.x), r(p.z), 'php', r(world.entities.get(1).health.current), 'E', ehp, 'ep', world.systems.missions.state.phase, 'arenas', z?.state.arenas.map((a: any) => a.id[0] + a.phase).join(''),
        dogs.map((d: any) => `dog${d.id}@${r(d.transform.x)},${r(d.transform.z)} hp${r(d.health.current)} st=${d.companion.state} aw=${!!d.companion.arenaWait} sp=${r(d.motion?.speed ?? 0)} pin=${d.passengerOf ?? ''}`).join(' '));
    });
  },
});
console.log('RESULT', JSON.stringify({ completed: run.completed, time: run.time, outcome: run.outcome }));
