// usage (tree root): node --import tsx/esm tools/qa/acceptance/levels/L8/probes/pond.mts <seed> <tick> <entityId>
// Seed-2 L8-06 trace: who the body is (pond keeper?), the nav grid round the pond, gate states, path lengths to her.
const R = process.cwd();
const { runLevel } = await import(`${R}/tools/sim-runner/levels.ts`);
const { startCampaign } = await import(`${R}/src/sim/progression/Campaign.ts`);
const { levelQa } = await import(`${R}/tools/qa/acceptance/levels/registry.ts`);
const { SimObserver } = await import(`${R}/tools/qa/accept/observer.ts`);
const { l8Of } = await import(`${R}/src/levels/L8/access.ts`);
const { PathProbe } = await import(`${R}/tools/qa/accept/census.ts`);
const { l8GateClosed } = await import(`${R}/src/levels/L8/data/bosses.ts`);
const [seed, at, id] = process.argv.slice(2).map(Number);
const campaign = startCampaign('L8', 1);
campaign.settings.quality = 'low';
if (seed !== 1) campaign.seed = seed;
const probe = levelQa('L8').native.probe;
await runLevel('L8', 'complete', seed, Math.ceil(at / 60) + 2, 'auto', campaign, undefined, 0, {
  quality: 'low', passive: false, passiveHoldSeconds: probe.passiveHoldSeconds,
  beforeBegin(world: any) {
    probe.prepare(world, 'complete', 'low');
    new SimObserver(world, 'L8', { quality: 'low' });
    probe.observe(world, 'complete', 'low');
    world.events.on('sim.tick', () => {
      if (world.tick !== at) return;
      const s = l8Of(world.systems.missions).state, e = world.entities.get(id), p = world.entities.get(1);
      console.log('IDS', JSON.stringify({ pondKeeperId: s.pondKeeperId, keeperId: s.keeperId, dogId: s.dogId, keeperAttacked: s.keeperAttacked, sealedAt: s.sealedAt }));
      const ctx = { arenas: s.arenas, sealed: !!s.sealedAt };
      console.log('GATES', ['path.0', 'flamingo.entry', 'flamingo.exit', 'lion.entry', 'plaza.s', 'plaza.w', 'plaza.e'].map(k => `${k}=${l8GateClosed(k, ctx) ? 'shut' : 'open'}`).join(' '));
      const g = world.systems.infected.navigation.grid(e.transform), probeP = new PathProbe();
      for (const goal of [p.transform, { x: -14, z: -32 }, { x: -20, z: -32 }, { x: 0, z: -18 }, { x: 0, z: -9 }])
        console.log('DIST to', JSON.stringify({ x: Math.round(goal.x), z: Math.round(goal.z) }), Math.round(probeP.distance(g, e, goal)));
      for (let z = -4; z >= -66; z -= 1) {
        let row = '';
        for (let x = -40; x <= 30; x += 1) row += Math.abs(x - e.transform.x) < 0.6 && Math.abs(z - e.transform.z) < 0.6 ? 'E' : Math.abs(x - p.transform.x) < 0.6 && Math.abs(z - p.transform.z) < 0.6 ? 'P' : g.clear(x, z, 0.35) ? '.' : '#';
        console.log(String(z).padStart(4), row);
      }
      console.log('x from -40');
    });
  },
});
