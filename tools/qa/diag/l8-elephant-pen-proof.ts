/* eslint-disable @typescript-eslint/no-explicit-any -- c1-l8 proof script, not shipped */
/** c1-l8 receipt: the west elephant enclosure is physically sealed. Floods the STATIC infected navigation (walls and placed prop
 * footprints, no gate or barrier blockers, so every L8 gate counts as open) from the elephant's own spot at runner (0.35 m), baked (0.65 m) and
 * elephant body radius, and from every worst-sample position, and checks the whole region stays inside the enclosure footprint.
 * Negative control: the flamingo pen (route gates open in this static grid) must leak out of its footprint. */
import { writeFileSync, mkdirSync } from 'node:fs';
import { loadLevel } from '../../sim-runner/levels';
import { preset } from '../../../src/sim/progression/Campaign';
import { NavGrid } from '../../../src/sim/ai/NavGrid';
import { l8EnclosureFootprints, inRect } from '../../../src/levels/L8/data/bosses';
import { isSealedInL8Enclosure } from '../threat/observer';
const rows: any[] = [];
for (const tier of ['low', 'high'] as const) {
  const campaign = preset('L8-default'); campaign.settings.quality = tier;
  const w: any = await loadLevel('L8', 1, campaign, 0, { quality: tier } as any);
  const source = w.infected.navigation.grid({ x: -60, z: 30 }), elephant = w.entities.get(w.missions.l8.state.animals[2]);
  const pen = l8EnclosureFootprints.find(r => r.id === 'elephant')!, courier = { x: -30, z: 0 };
  const samples = [{ label: 'elephant spawn', at: { x: elephant.transform.x, z: elephant.transform.z } },
    ...[[-45.8, 13.7], [-41.5, 13.7], [-49, 13.7], [-42, 13.7], [-48.7, 13.7]].map(([x, z]) => ({ label: 'worst sample', at: { x, z } }))];
  for (const clearance of [.35, .65, elephant.combat?.radius ?? 1.3]) {
    // Static walls plus every placed prop's nav footprint (fences, hedges, rocks); no L8 gate/barrier blocker.
    const grid = new NavGrid(source.ground, [...source.walls, ...[...(w.props?.navWalls ?? [])].map(([, wall]: any) => wall)], Math.max(clearance, .35), source.center);
    for (const sample of samples) {
      const region = flood(grid, sample.at), bbox = box(grid, region);
      rows.push({ tier, clearance, ...sample, elephantRadius: elephant.combat?.radius, cells: region.length, bbox, footprint: pen,
        insideFootprint: region.every(c => inRect({ x: grid.x(c), z: grid.z(c) }, pen)), observerSealed: isSealedInL8Enclosure(grid, sample.at, courier) });
    }
    const flamingo = flood(grid, { x: 0, z: -32 }), flamingoPen = l8EnclosureFootprints.find(r => r.id === 'flamingo')!;
    rows.push({ tier, clearance, label: 'negative control: flamingo pen with route gates open', cells: flamingo.length, bbox: box(grid, flamingo), footprint: flamingoPen,
      insideFootprint: flamingo.every(c => inRect({ x: grid.x(c), z: grid.z(c) }, flamingoPen)), observerSealed: isSealedInL8Enclosure(grid, { x: 0, z: -32 }, courier) });
  }
  w.dispose?.();
}
function flood(grid: NavGrid, at: { x: number; z: number }): number[] {
  const start = grid.nearestCell(at.x, at.z); if (start < 0) return [];
  const seen = grid.reachableFrom(start), out: number[] = [];
  for (let i = 0; i < seen.length; i++) if (seen[i]) out.push(i);
  return out;
}
function box(grid: NavGrid, cells: number[]) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const c of cells) { const x = grid.x(c), z = grid.z(c); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return { x0, z0, x1, z1 };
}
const pass = rows.every(r => r.label.startsWith('negative') ? !r.insideFootprint && !r.observerSealed : r.cells > 0 && r.insideFootprint && r.observerSealed);
mkdirSync('docs/reports/c1-l8', { recursive: true });
writeFileSync('docs/reports/c1-l8/elephant-pen-proof.json', JSON.stringify({ tool: 'tools/qa/diag/l8-elephant-pen-proof.ts', pass, rows }, null, 1));
console.log(rows.map(r => `${r.tier} r${r.clearance} ${r.label} cells=${r.cells} inside=${r.insideFootprint} sealed=${r.observerSealed} bbox=${JSON.stringify(r.bbox)}`).join('\n'), '\nPASS', pass);
process.exit(pass ? 0 : 1);
