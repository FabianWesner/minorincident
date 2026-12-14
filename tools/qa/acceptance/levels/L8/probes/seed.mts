// usage (tree root): node --import tsx/esm tools/qa/acceptance/levels/L8/probes/seed.mts <seed> [out.json]
// One acceptance low/complete probeRun; prints completion, deaths, bounded reach (L8-06), reinforcement cohorts (G-22)
// and the breached-phase follower pace rows (the skilled G-13 coverage), and stores the threat receipt.
const R = process.cwd();
const { probeRun, provenance } = await import(`${R}/tools/qa/accept/probe.ts`);
const { measureFollowerPaceGroup } = await import(`${R}/tools/qa/accept/followerPace.ts`);
const seed = Number(process.argv[2] ?? 1);
const t0 = Date.now();
const r = await probeRun('L8', 'low', 'complete', provenance(undefined, 'L8'), seed);
const th = r.threat;
const deaths = (r.observation?.ledger ?? []).filter((e: any) => e.type === 'player.died').map((e: any) => e.tick);
console.log('RUN', JSON.stringify({ seed, completed: r.run?.completed, time: r.run?.time, deaths, hash: r.nativeStateHash, wall: (Date.now() - t0) / 1000, error: r.error }));
for (const p of th.phases) {
  if (p.boundedPaths) console.log('REACH', p.key, JSON.stringify(p.boundedPaths));
  if (p.key !== 'phase/breached') continue;
  const g = measureFollowerPaceGroup(p.followerSpeeds, th.companionIds ?? []);
  console.log('PACE', p.key, JSON.stringify(p.flags), 'median', g.groupMedian?.toFixed(3), 'below97:', g.rows.filter((x: any) => x.ratio !== null && x.ratio < 0.97).map((x: any) => `${x.id}=${(x.ratio * 100).toFixed(1)}%`).join(' '));
}
const fw = th.followerWait;
console.log('WAIT', JSON.stringify({ escort: fw?.escortTicks, far: fw?.stationaryFarTicks, percent: fw?.upperBoundPercent, worst: (fw?.windows ?? []).filter((w: any) => w.stationaryFarTicks > 30).map((w: any) => ({ key: w.key, far: w.stationaryFarTicks, first: w.first })) }));
for (const w of th.waves) console.log('WAVE', w.key, 'spawned', w.spawned, 'flags', JSON.stringify(w.flags));
if (process.argv[3]) (await import('node:fs')).writeFileSync(process.argv[3], JSON.stringify(r));
