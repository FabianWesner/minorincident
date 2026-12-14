// usage (tree root): node --import tsx/esm tools/qa/acceptance/levels/L8/probes/cap.mts <seed> <fromTick> <toTick>
// Replays the acceptance low/complete run; prints every post-seal arrival batch with the population cap state and caller.
const R = process.cwd();
const { runLevel } = await import(`${R}/tools/sim-runner/levels.ts`);
const { startCampaign } = await import(`${R}/src/sim/progression/Campaign.ts`);
const { levelQa } = await import(`${R}/tools/qa/acceptance/levels/registry.ts`);
const { SimObserver } = await import(`${R}/tools/qa/accept/observer.ts`);
const { l8Of } = await import(`${R}/src/levels/L8/access.ts`);
const seed = Number(process.argv[2] ?? 1), from = Number(process.argv[3] ?? 0), to = Number(process.argv[4] ?? 1e9);
const campaign = startCampaign('L8', 1);
campaign.settings.quality = 'low';
if (seed !== 1) campaign.seed = seed;
const probe = levelQa('L8').native.probe;
let seen = -1;
const run = await runLevel('L8', 'complete', seed, Math.ceil(to / 60) + 2, 'auto', campaign, undefined, 0, {
  quality: 'low', passive: false, passiveHoldSeconds: probe.passiveHoldSeconds,
  beforeBegin(world: any) {
    probe.prepare(world, 'complete', 'low');
    new SimObserver(world, 'L8', { quality: 'low' });
    probe.observe(world, 'complete', 'low');
    const pop = () => { const p = world.systems.infected.population; return `living=${p.living} cap=${p.cap} reserved=${p.reserved} turns=${p.pendingTurns} downed=${p.downedRecords} roomReserved=${p.room('reserved')} pool=${world.systems.infected.pool.length}`; };
    world.events.on('sim.tick', () => {
      const zoo = l8Of(world.systems.missions);
      if (!zoo) return;
      if (!zoo.__wrapped) {
        zoo.__wrapped = true;
        const orig = zoo.arenaCarriers.bind(zoo);
        zoo.arenaCarriers = (t: number, n = 1) => { const before = pop(); const out = orig(t, n); if (world.tick >= from && world.tick <= to) console.log(world.tick, 'arenaCarriers', t, n, '->', out.length, 'before', before); return out; };
      }
      if (seen < 0) seen = zoo.state.arrivals.length;
      if (zoo.state.arrivals.length > seen) {
        const rows = zoo.state.arrivals.slice(seen); seen = zoo.state.arrivals.length;
        if (world.tick >= from && world.tick <= to) console.log(world.tick, 'ARRIVALS', rows.length, JSON.stringify(rows.map((r: any) => r.outlet)), pop(), 'player', Math.round(world.entities.get(1).transform.x), Math.round(world.entities.get(1).transform.z), 'arenas', zoo.state.arenas.map((a: any) => a.id[0] + a.phase).join(''));
      }
    });
  },
});
console.log('RESULT', JSON.stringify({ completed: run.completed, time: run.time }));
