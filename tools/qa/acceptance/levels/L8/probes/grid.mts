// usage (tree root): node --import tsx/esm tools/qa/acceptance/levels/L8/probes/grid.mts x0 x1 z0 z1 tick  (seed 1, low)
// Prints the infected nav grid (# blocked for a 0.35 m body) over a rect at one tick of the ordinary seed-1 route.
const R = process.cwd();
const { runLevel } = await import(`${R}/tools/sim-runner/levels.ts`);
const { startCampaign } = await import(`${R}/src/sim/progression/Campaign.ts`);
const [x0, x1, z0, z1, at] = process.argv.slice(2).map(Number);
const c = startCampaign('L8', 1);
c.settings.quality = 'low';
function dump(w: any): void {
  const g = w.systems.infected.navigation.grid({ x: x0, z: z0 });
  for (let z = z1; z >= z0; z -= 1) {
    let row = '';
    for (let x = x0; x <= x1; x += 1) row += g.clear(x, z, 0.35) ? '.' : '#';
    console.log(String(z).padStart(4), row);
  }
  console.log('x from', x0);
}
await runLevel('L8', 'complete', 1, Math.ceil(at / 60) + 1, 'auto', c, undefined, 0, {
  quality: 'low',
  beforeBegin(w: any) {
    w.events.on('sim.tick', () => {
      if (w.tick === at) dump(w);
    });
  },
});
