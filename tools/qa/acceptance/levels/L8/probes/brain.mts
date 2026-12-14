// usage (tree root): node --import tsx/esm tools/qa/acceptance/levels/L8/probes/brain.mts <seed> <entityId> <fromTick> <toTick> [every]
// As reach.mts, but dumps an ordinary infected's search brain (mode, goal, approach), route and recovery fields.
const R = process.cwd();
const { runLevel } = await import(`${R}/tools/sim-runner/levels.ts`);
const { startCampaign } = await import(`${R}/src/sim/progression/Campaign.ts`);
const { levelQa } = await import(`${R}/tools/qa/acceptance/levels/registry.ts`);
const { SimObserver } = await import(`${R}/tools/qa/accept/observer.ts`);
const seed = Number(process.argv[2] ?? 1), id = Number(process.argv[3]), from = Number(process.argv[4]), to = Number(process.argv[5]), every = Number(process.argv[6] ?? 30);
const campaign = startCampaign('L8', 1);
campaign.settings.quality = 'low';
if (seed !== 1) campaign.seed = seed;
const probe = levelQa('L8').native.probe;
const r = (v: number) => Math.round(v * 100) / 100;
const run = await runLevel('L8', 'complete', seed, Math.ceil(to / 60) + 5, 'auto', campaign, undefined, 0, {
  quality: 'low', passive: false, passiveHoldSeconds: probe.passiveHoldSeconds,
  beforeBegin(world: any) {
    probe.prepare(world, 'complete', 'low');
    new SimObserver(world, 'L8', { quality: 'low' });
    probe.observe(world, 'complete', 'low');
    world.events.on('sim.tick', () => {
      if (world.tick < from || world.tick > to || world.tick % every) return;
      const p = world.entities.get(1).transform, e = world.entities.get(id);
      if (!e) { console.log(world.tick, 'no entity', id); return; }
      const b = e.infected ?? {}, h = b.human ?? {};
      const pick = (o: any, keys: string[]) => Object.fromEntries(keys.filter(k => o?.[k] !== undefined).map(k => [k, o[k]]));
      console.log(world.tick, 'P', r(p.x), r(p.z), 'E', r(e.transform.x), r(e.transform.z), 'hp', r(e.health?.current ?? -1), 'state', b.state,
        'B', JSON.stringify(pick(b, ['speed', 'targetId', 'heardTargetId', 'investigate', 'scripted', 'provoked', 'pressureTarget', 'territory', 'recoverAt', 'revived', 'goal'])),
        'path', b.path?.length ?? null,
        'H', JSON.stringify(Object.fromEntries(Object.entries(h).filter(([, v]) => typeof v !== 'object' || v === null || Array.isArray(v) === false)))?.slice(0, 700));
      if (world.tick === from) console.log('KEYS', Object.keys(e).join(','));
    });
  },
});
console.log('RESULT', JSON.stringify({ completed: run.completed, time: run.time }));
