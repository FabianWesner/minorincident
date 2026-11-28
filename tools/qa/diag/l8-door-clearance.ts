/* eslint-disable @typescript-eslint/no-explicit-any -- c1-l8 diagnostic, not shipped */
/** c1-l8: static nav across the monkey west door with every L8 gate open (walls + placed prop footprints) at 0.65 m. */
import { loadLevel } from '../../sim-runner/levels';
import { preset } from '../../../src/sim/progression/Campaign';
import { NavGrid } from '../../../src/sim/ai/NavGrid';
const campaign = preset('L8-default'); campaign.settings.quality = 'low';
const w: any = await loadLevel('L8', 1, campaign, 0, { quality: 'low' } as any);
const source = w.infected.navigation.grid({ x: -20, z: 20 });
const grid = new NavGrid(source.ground, [...source.walls, ...[...(w.props?.navWalls ?? [])].map(([, wall]: any) => wall)], Number(process.argv[2] ?? .65), source.center);
for (const [a, b] of [[[-24, 19], [-14, 22]], [[-24, 21], [-12, 25]]]) {
  const f = grid.nearestCell(a[0], a[1]), t = grid.nearestCell(b[0], b[1]), r: number[] = [];
  console.log('path', a, b, f >= 0 && t >= 0 && grid.path(f, t, r, 1e9) ? `${r.length} cells` : 'none');
}
let row = '';
for (let z = 16; z <= 24; z += .5) { row += z.toFixed(1).padStart(5) + ' '; for (let x = -24; x <= -14; x += .5) row += grid.clear(x, z, .35) ? (grid.blocked[grid.cell(x, z)] ? '+' : '.') : '#'; row += '\n'; }
console.log(row);
process.exit(0);
