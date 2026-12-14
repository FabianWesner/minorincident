// usage: (cd <tree>) node --import tsx/esm skilled.mts seed
const R = process.cwd();
const { probeRun, provenance } = await import(`${R}/tools/qa/accept/probe.ts`);
const { followerWaitFlags } = await import(`${R}/tools/qa/accept/census.ts`);
const { followerCoverageFlags } = await import(`${R}/tools/qa/acceptance/levels/registry.ts`).catch(() => ({} as any));
const { measureFollowerPaceGroup } = await import(`${R}/tools/qa/accept/followerPace.ts`);
const seed = Number(process.argv[2] ?? 1);
const t0 = Date.now();
const r = await probeRun('L8', 'low', 'complete', provenance(undefined, 'L8'), seed);
const th = r.threat;
console.log('RUN', JSON.stringify({ completed: r.run?.completed, time: r.run?.time, outcome: r.run?.outcome, hash: r.nativeStateHash, wall: (Date.now() - t0) / 1000, error: r.error }));
for (const p of th.phases) {
  const g = measureFollowerPaceGroup(p.followerSpeeds, th.companionIds ?? []);
  console.log('PHASE', p.key, JSON.stringify(p.flags), 'groupMedian', g.groupMedian?.toFixed(3), 'low:', g.rows.filter((x: any) => x.ratio !== null && x.ratio < 0.97).map((x: any) => `${x.id}=${(x.ratio * 100).toFixed(1)}%`).join(' '));
  console.log('SPEEDS', p.key, JSON.stringify(p.followerSpeeds));
}
if (followerCoverageFlags) console.log('COVERAGE', JSON.stringify(followerCoverageFlags('L8', th.phases, th.companionIds ?? [])));
console.log('WAIT', JSON.stringify(followerWaitFlags(th.followerWait)), JSON.stringify({ escort: th.followerWait?.escortTicks, far: th.followerWait?.stationaryFarTicks, arena: th.followerWait?.arenaWaitTicks, windows: th.followerWait?.windows }));
console.log('WAITFULL', JSON.stringify(th.followerWait));
const { writeFileSync } = await import('node:fs');
writeFileSync(`${R}/test-results/l8g/threat-${process.env.TAG ?? 'x'}-s${seed}.json`, JSON.stringify(th));
