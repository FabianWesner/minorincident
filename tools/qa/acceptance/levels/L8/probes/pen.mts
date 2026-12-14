// usage: node --import tsx/esm tools/qa/acceptance/levels/L8/probes/pen.mts <seed> <id> <from> <to> <every>
const R = process.cwd();
const { runLevel } = await import(`${R}/tools/sim-runner/levels.ts`);
const { startCampaign } = await import(`${R}/src/sim/progression/Campaign.ts`);
const { levelQa } = await import(`${R}/tools/qa/acceptance/levels/registry.ts`);
const { SimObserver } = await import(`${R}/tools/qa/accept/observer.ts`);
const { l8Of } = await import(`${R}/src/levels/L8/access.ts`);
const { arenaBoss, bossDetails } = await import(`${R}/src/levels/L8/actorState.ts`);
const { PathProbe } = await import(`${R}/tools/qa/accept/census.ts`);
const { l8GateClosed } = await import(`${R}/src/levels/L8/data/bosses.ts`);
const [seed, id, from, to, every] = process.argv.slice(2).map(Number);
const campaign = startCampaign('L8', 1);
campaign.settings.quality = 'low';
if (seed !== 1) campaign.seed = seed;
const probe = levelQa('L8').native.probe;
const r = (v: number) => Math.round(v * 10) / 10;
let dumped = false;
await runLevel('L8', 'complete', seed, Math.ceil(to / 60) + 2, 'auto', campaign, undefined, 0, {
  quality: 'low', passive: false, passiveHoldSeconds: probe.passiveHoldSeconds,
  beforeBegin(world: any) {
    probe.prepare(world, 'complete', 'low');
    new SimObserver(world, 'L8', { quality: 'low' });
    probe.observe(world, 'complete', 'low');
    world.events.on('sim.tick', () => {
      if (world.tick < from || world.tick > to || (world.tick - from) % every) return;
      const s = l8Of(world.systems.missions).state, e = world.entities.get(id), p = world.entities.get(1);
      if (!e) return;
      const ctx = { arenas: s.arenas, sealed: !!s.sealedAt };
      const g = world.systems.infected.navigation.grid(e.transform);
      const d = new PathProbe().distance(g, e, p.transform);
      const arena = s.arenas.find((a: any) => a.id === 'monkey');
      console.log(world.tick, 'P', r(p.transform.x), r(p.transform.z), 'E', r(e.transform.x), r(e.transform.y), r(e.transform.z), 'hp', Math.round(e.health.current), 'direct', r(Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z)), 'path', r(d),
        'gates', `entry=${l8GateClosed('monkey.entry', ctx) ? 'shut' : 'open'} exit=${l8GateClosed('monkey.exit', ctx) ? 'shut' : 'open'}`, 'arena', JSON.stringify({ phase: arena.phase, armed: arena.armed, cycle: arena.cycle }),
        'state', e.infected.state, 'special', e.infected.specialAttack?.move ?? '', 'boss', JSON.stringify(arenaBoss(e)), 'det', JSON.stringify(bossDetails(e)).slice(0, 200), 'path#', e.infected.path?.length);
      if (!dumped && world.tick >= from + every * 4) {
        dumped = true;
        for (let z = 40; z >= 0; z -= 1) { let row = ''; for (let x = -30; x <= 14; x += 1) row += Math.abs(x - e.transform.x) < 0.6 && Math.abs(z - e.transform.z) < 0.6 ? 'E' : Math.abs(x - p.transform.x) < 0.6 && Math.abs(z - p.transform.z) < 0.6 ? 'P' : g.clear(x, z, e.combat?.radius ?? 0.35) ? '.' : '#'; console.log(String(z).padStart(4), row); }
        console.log('x from -30');
      }
    });
  },
});
