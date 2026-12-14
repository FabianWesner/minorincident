// usage (tree root): node --import tsx/esm tools/qa/acceptance/levels/L8/probes/stuck.mts <seed> <entityId> <tick>
// Replays the acceptance low/complete run and prints why one body cannot move at one tick (nav cells, solids, gates).
const R = process.cwd();
const { runLevel } = await import(`${R}/tools/sim-runner/levels.ts`);
const { startCampaign } = await import(`${R}/src/sim/progression/Campaign.ts`);
const { levelQa } = await import(`${R}/tools/qa/acceptance/levels/registry.ts`);
const { SimObserver } = await import(`${R}/tools/qa/accept/observer.ts`);
const { arenaBoss } = await import(`${R}/src/levels/L8/actorState.ts`);
const { l8FlamingoLanding } = await import(`${R}/src/levels/L8/data/bosses.ts`);
const { navFor } = await import(`${R}/src/sim/steering/grids.ts`);
const { physicalPathEntry } = await import(`${R}/tools/qa/accept/census.ts`);
const seed = Number(process.argv[2] ?? 1), id = Number(process.argv[3]), at = Number(process.argv[4]);
const campaign = startCampaign('L8', 1);
campaign.settings.quality = 'low';
if (seed !== 1) campaign.seed = seed;
const probe = levelQa('L8').native.probe;
const r = (v: number) => Math.round(v * 100) / 100;
await runLevel('L8', 'complete', seed, Math.ceil(at / 60) + 2, 'auto', campaign, undefined, 0, {
  quality: 'low', passive: false, passiveHoldSeconds: probe.passiveHoldSeconds,
  beforeBegin(world: any) {
    probe.prepare(world, 'complete', 'low');
    new SimObserver(world, 'L8', { quality: 'low' });
    probe.observe(world, 'complete', 'low');
    world.events.on('sim.tick', () => {
      if (world.tick !== at) return;
      const e = world.entities.get(id), p = world.entities.get(1);
      const boss = arenaBoss(e);
      const inf = world.systems.infected;
      const rad = e.combat?.radius ?? 0.35;
      console.log('BIRD', r(e.transform.x), r(e.transform.y), r(e.transform.z), 'radius', rad, 'boss', JSON.stringify(boss)?.slice(0, 600));
      console.log('SPECIAL', JSON.stringify(e.infected?.specialAttack)?.slice(0, 600));
      if (boss?.slot !== undefined) console.log('LANDING', JSON.stringify(l8FlamingoLanding(boss.slot)));
      console.log('nav.clear', inf.nav.clear(e.transform.x, e.transform.z, rad), 'followerNav.clear', navFor(world, e, 'follower').clear?.(e.transform.x, e.transform.z, rad));
      const grid = navFor(world, e, 'follower');
      let row = '';
      for (let dz = -3; dz <= 3; dz += 0.5) { row = ''; for (let dx = -3; dx <= 3; dx += 0.5) row += grid.clear(e.transform.x + dx, e.transform.z + dz, rad) ? '.' : '#'; console.log('  z', r(e.transform.z + dz), row); }
      console.log('PLAYER', r(p.transform.x), r(p.transform.z));
      const near = world.solids.find({ x: e.transform.x, y: e.transform.y, z: e.transform.z }, rad, e.id, 3);
      console.log('solids.find nearest clear', JSON.stringify(near));
      for (const o of world.entities.iterate()) { if (o.id === id || o.health?.current <= 0) continue; const d = Math.hypot(o.transform.x - e.transform.x, o.transform.z - e.transform.z); if (d < 2) console.log('NEAR', o.id, o.kind ?? o.archetype, r(o.transform.x), r(o.transform.z), 'd', r(d), 'rad', o.combat?.radius ?? o.collider?.radius ?? '', 'passenger', o.passengerOf ?? '', 'hidden', !!o.hidden); }
      const sol = world.solids; console.log('SOLIDS API', Object.getOwnPropertyNames(Object.getPrototypeOf(sol)).join(','));
      const g = inf.navigation.grid(e.transform);
      console.log('ENTRY', JSON.stringify(physicalPathEntry(world, e, g)), 'gridClear', g.clear(e.transform.x, e.transform.z, rad), 'solidsClear', world.solids.clear(e.transform, rad, e.id, false, 0.02), 'ground', world.systems.districts?.groundHeight(e.transform.x, e.transform.z), 'perched', !!e.infected?.perched);
      const from = g.nearestCell(e.transform.x, e.transform.z), to = g.nearestCell(p.transform.x, p.transform.z), path: number[] = [];
      const ok = from >= 0 && to >= 0 && g.path(from, to, path, 60000);
      console.log('GRIDPATH', ok, 'len', r(path.length * g.cellSize), 'direct', r(Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z)), 'reachFrom', from >= 0 ? g.reachableFrom(from)[to] : null);
      console.log('route', JSON.stringify(e.infected?.route ?? e.infected?.path ?? null)?.slice(0, 400));
    });
  },
});
