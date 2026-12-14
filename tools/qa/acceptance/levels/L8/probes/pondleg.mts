// usage (tree root): node --import tsx/esm tools/qa/acceptance/levels/L8/probes/pondleg.mts <seed>
// Round-6 A/B for the keeper-yard door: the K9 scene (dog release, keeper bitten/turned, where), and the pond leg
// (pond fight start to clear): ordinary infected in the pond and keeper yard, hits on the courier per minute.
const R = process.cwd();
const { runLevel } = await import(`${R}/tools/sim-runner/levels.ts`);
const { startCampaign } = await import(`${R}/src/sim/progression/Campaign.ts`);
const { levelQa } = await import(`${R}/tools/qa/acceptance/levels/registry.ts`);
const { l8Of } = await import(`${R}/src/levels/L8/access.ts`);
const seed = Number(process.argv[2] ?? 1);
const campaign = startCampaign('L8', 1);
campaign.settings.quality = 'low';
if (seed !== 1) campaign.seed = seed;
const probe = levelQa('L8').native.probe;
const r = (v: number) => Math.round(v * 10) / 10;
const out: any = { seed, k9: {}, leg: { start: null, end: null, hits: 0, damage: 0, ordinary: new Set<number>(), yard: new Set<number>(), peak: 0, keeperInPond: null } };
let keeperWasHuman = true;
await runLevel('L8', 'complete', seed, 240, 'auto', campaign, undefined, 0, {
  quality: 'low', passive: false, passiveHoldSeconds: probe.passiveHoldSeconds,
  beforeBegin(w: any) {
    probe.prepare(w, 'complete', 'low');
    probe.observe(w, 'complete', 'low');
    w.events.on('player.damaged', (ev: any) => {
      const l = out.leg;
      if (l.start !== null && l.end === null) { l.hits++; l.damage += ev.amount ?? 0; }
    });
    w.events.on('sim.tick', () => {
      const s = l8Of(w.systems.missions)?.state;
      if (!s) return;
      const k = out.k9, keeper = w.entities.get(s.pondKeeperId), dog = s.dogId > 0 ? w.entities.get(s.dogId) : undefined;
      if (s.dogId > 0 && k.dogAt === undefined) k.dogAt = { tick: w.tick, x: r(dog?.transform.x ?? NaN), z: r(dog?.transform.z ?? NaN) };
      if (s.keeperAttacked && k.attackedAt === undefined) k.attackedAt = { tick: w.tick, x: r(keeper?.transform.x ?? NaN), z: r(keeper?.transform.z ?? NaN) };
      if (keeperWasHuman && keeper && (keeper.infected || keeper.faction === 'infected')) { keeperWasHuman = false; k.turnedAt = { tick: w.tick, x: r(keeper.transform.x), z: r(keeper.transform.z) }; }
      const pond = s.arenas.find((a: any) => a.id === 'flamingo'), l = out.leg;
      if (l.start === null && pond.phase > 0) l.start = w.tick;
      if (l.start !== null && l.end === null && pond.phase === 3) l.end = w.tick;
      if (l.start === null || l.end !== null || w.tick % 30) return;
      const pz = w.entities.get(1).transform.z;
      l.minPlayerZ = Math.min(l.minPlayerZ ?? Infinity, pz);
      let n = 0;
      for (const e of w.systems.infected.active) {
        if (e.health.current <= 0 || s.arenas.some((a: any) => a.ids.includes(e.id))) continue;
        const { x, z } = e.transform;
        if (x < -14 || x > 14 || z < -61 || z > -18) continue;
        n++; l.ordinary.add(e.id);
        if (z < -46) l.yard.add(e.id);
        if (e.id === s.pondKeeperId && z > -46 && l.keeperInPond === null) l.keeperInPond = w.tick;
      }
      l.peak = Math.max(l.peak, n);
    });
  },
});
const l = out.leg, minutes = l.start !== null && l.end !== null ? (l.end - l.start) / 3600 : null;
console.log('K9', JSON.stringify(out.k9));
console.log('LEG', JSON.stringify({ seed, start: l.start, end: l.end, seconds: minutes && r(minutes * 60), ordinary: l.ordinary.size, inYard: l.yard.size, peak: l.peak, hits: l.hits, hitsPerMin: minutes && r(l.hits / minutes), damage: r(l.damage), minPlayerZ: r(l.minPlayerZ ?? NaN), keeperInPond: l.keeperInPond }));
