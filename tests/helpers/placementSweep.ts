/**
 * Placement sweep (PO L10 6cfd8e02: "A tree in the middle of the road?", "this looks misplaced"). Native, no browser: for every
 * level L1-L10 it builds the layouts the game builds (level preparation + render-only decor) and lists the placements that
 * are misplaced:
 *   on-road      vegetation, fixtures, story props or decor standing on a drivable lane (cars, cones, barricades, wrecks, road
 *                debris and anything the layout authored with allowRoad are meant to be there);
 *   floating     a base above the ground with nothing under it; sunk: a base below the ground;
 *   overlap      two solid footprints (both >= 45 cm tall) cutting into each other (props vs buildings, props vs props);
 *   blocks-anchor a solid footprint on a named gameplay anchor (door, pickup, objective, checkpoint pose).
 * Output: rows per level, plus a stable key per row for the baseline ratchet (tests/levels/placement-sweep.test.ts).
 * Run it alone: npx vitest run tests/levels/placement-sweep.test.ts (writes test-results/placement-sweep.{json,md}).
 */
import { readFileSync } from 'node:fs';
import '../../src/levels/install';
import { compositions } from '../../src/content/compositions';
import type { DistrictLayout, Placement } from '../../src/content/districts/types';
import { footprints, footprintsOverlap, type Footprint } from '../../src/content/districts/placementClearance';
import { levelOneLayouts } from '../../src/levels/L1/layout';
import { levelTwoLayouts } from '../../src/levels/L2/layout';
import { levelThreeLayouts } from '../../src/levels/L3/layout';
import { levelFourLayouts } from '../../src/levels/L4/layout';
import { levelFiveLayouts } from '../../src/levels/L5/aftermathLayout';
import { levelEightLayouts } from '../../src/levels/L8/layout';
import { levelTenLayouts } from '../../src/levels/L10/layout';
import {
  belongsOffRoad,
  insidePoly,
  laneHit,
  lanesFor,
  lanesOf,
  obstaclePolys,
  type Lane,
} from '../../src/content/districts/laneClearance';
import { prepareLevelLayouts } from '../../src/sim/level/prepareLevelLayouts';
import { withCanonicalScales } from '../../src/content/districts/canonicalScale';
import { districtDecor } from '../../src/sim/district/decor';
import { cureLanes } from '../../src/levels/L10/streets';

export const sweepLevels = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10'] as const;
export type Problem = 'on-road' | 'floating' | 'sunk' | 'overlap' | 'blocks-anchor';
export interface Finding {
  level: string;
  district: string;
  id: string;
  assetId: string;
  x: number;
  z: number;
  problem: Problem;
  detail: string;
  key: string;
}

const prepare: Record<string, (layouts: DistrictLayout[]) => DistrictLayout[]> = {
  L1: levelOneLayouts,
  L2: levelTwoLayouts,
  L3: levelThreeLayouts,
  L4: levelFourLayouts,
  L5: levelFiveLayouts,
  L7: layouts => prepareLevelLayouts('L7', layouts),
  L8: levelEightLayouts,
  L10: levelTenLayouts,
};
const load = (id: string) => JSON.parse(readFileSync(`public/assets/layouts/${id}.layout.json`, 'utf8')) as DistrictLayout;

/** Ground cover and tiny scatter never count as an obstacle for the overlap and anchor checks. */
const scatter = /^(veg\.|decal\.|debris\.|decay\.|prop\.(flower|grass)|util\.|wpn\.|npc\.)/;

const linear = /(fence|barrier|barricade|wall|hedge|pipe|rail)/;
type Pt = [number, number];

/** The obstacle footprints of one placement (boxes with their heights). */
function obstacle(p: Placement): Footprint[] {
  const boxes = footprints(p, 0, false);
  if (boxes.length) return boxes;
  return obstaclePolys(p).map(poly => ({ id: p.id, poly: poly as Pt[], y0: p.position[1], y1: p.visualAabb.max[1] }));
}

export function layoutsOf(level: string): DistrictLayout[] {
  const c = compositions[level];
  if (!c) return [];
  // The game's prepareLevelLayouts brings every layout to the canonical object sizes first.
  const base = c.districts.map(d => withCanonicalScales(load(d.id)));
  return (prepare[level] ? prepare[level](base) : base).map(withCanonicalScales);
}

/** Solid placements the level shows (same filter as the overlap/anchor checks), as world-space footprints >= 45 cm tall;
 * buildings, kits and interiors are left out (their walls frame doors and counters on purpose). */
export function solidsOf(level: string): { id: string; assetId: string; poly: Pt[] }[] {
  const c = compositions[level];
  if (!c) return [];
  const tier = c.tier;
  return layoutsOf(level).flatMap((layout, i) => {
    const [ox, oz] = c.districts[i].origin;
    const retired = new Set(layout.layers.filter(l => l.tier <= tier).flatMap(l => l.remove));
    const shown = (p: Placement) => p.minTier <= tier && p.maxTier >= tier && !retired.has(p.id);
    const all = [...layout.placements.filter(shown), ...districtDecor(layout.district, layout.placements).filter(shown)];
    return all
      .filter(p => !scatter.test(p.assetId) && !/^(bld\.|kit\.|int\.)/.test(p.assetId))
      .flatMap(p =>
        obstacle(p)
          .filter(f => f.y1 - f.y0 > 0.45)
          .map(f => ({ id: p.id, assetId: p.assetId, poly: f.poly.map(([x, z]) => [x + ox, z + oz] as Pt) })),
      );
  });
}

/** Drivable lanes of a district: the layout roads, plus what a level paints beyond them. */
export function driveLanes(level: string, layout: DistrictLayout): Lane[] {
  return level === 'L10' && layout.district === 'D-CURE' ? cureLanes(layout) : lanesOf(layout.roads);
}

export function sweep(levels: readonly string[] = sweepLevels): Finding[] {
  const out: Finding[] = [];
  for (const level of levels) {
    for (const layout of layoutsOf(level)) {
      // What the level actually shows: the placements of its world tier (the baked decay layers only differ by min/max tier).
      const tier = compositions[level].tier;
      const retired = new Set(layout.layers.filter(l => l.tier <= tier).flatMap(l => l.remove));
      const shown = (p: Placement) => p.minTier <= tier && p.maxTier >= tier && !retired.has(p.id);
      const decor = districtDecor(layout.district, layout.placements).filter(shown);
      const all = [...layout.placements.filter(shown), ...decor];
      const add = (p: Placement, problem: Problem, detail: string) =>
        out.push({
          level,
          district: layout.district,
          id: p.id,
          assetId: p.assetId,
          x: +p.position[0].toFixed(1),
          z: +p.position[2].toFixed(1),
          problem,
          detail,
          key: `${level}/${layout.district} ${p.id} ${problem}`,
        });
      // on-road
      const lanes = driveLanes(level, layout);
      for (const p of all) {
        if (!belongsOffRoad(p) || p.position[1] > 0.5) continue;
        const hit = laneHit(obstaclePolys(p), lanesFor(p, lanes));
        if (hit) add(p, 'on-road', `lane ${hit.id}`);
      }
      // overlap + blocks-anchor
      const solid = all.filter(p => !scatter.test(p.assetId) && !p.assetId.startsWith('bld.cure-'));
      const cells = new Map<string, { p: Placement; f: Footprint[] }[]>();
      const cell = 8;
      const items = solid.map(p => ({ p, f: obstacle(p) })).filter(i => i.f.length);
      for (const it of items) {
        const xs = it.f.flatMap(f => f.poly.map(q => q[0])),
          zs = it.f.flatMap(f => f.poly.map(q => q[1]));
        for (let cx = Math.floor(Math.min(...xs) / cell); cx <= Math.floor(Math.max(...xs) / cell); cx++)
          for (let cz = Math.floor(Math.min(...zs) / cell); cz <= Math.floor(Math.max(...zs) / cell); cz++) {
            const k = `${cx},${cz}`;
            cells.set(k, [...(cells.get(k) ?? []), it]);
          }
      }
      // floating / sunk (flat ground: the district-wide base and paving never rise above 0.4 m); a piece stacked on another is held
      for (const p of all) {
        const y = p.position[1];
        if (
          y < -0.15 &&
          !/^(decay\.(crater|sinkhole|fuel-truck-crater)|bld\.)/.test(p.assetId) &&
          !/sinkhole/.test(p.id) &&
          !/^(int\.|veh\.wreck)/.test(p.assetId)
        )
          add(p, 'sunk', `y ${y.toFixed(2)}`);
        if (y > 0.4 && !/^(decal\.|veh\.|bld\.)/.test(p.assetId)) {
          const [x, , z] = p.position;
          const held =
            layout.surfaces.some(sf => sf.height !== undefined && Math.abs(sf.height - y) < 0.3 && insidePoly([x, z], sf.polygon)) ||
            layout.colliders.some(
              c =>
                c.aabb.max[1] - c.aabb.min[1] > 0.05 &&
                x >= c.aabb.min[0] - 0.3 &&
                x <= c.aabb.max[0] + 0.3 &&
                z >= c.aabb.min[2] - 0.3 &&
                z <= c.aabb.max[2] + 0.3 &&
                c.aabb.max[1] >= y - 0.3 &&
                c.aabb.min[1] <= y + 0.3,
            ) ||
            items.some(it => it.p !== p && it.f.some(f => insidePoly([x, z], f.poly as Pt[]) && f.y1 >= y - 0.3 && f.y0 <= y + 0.3)) ||
            all.some(
              q =>
                q !== p &&
                q.visualAabb.min[0] <= x &&
                x <= q.visualAabb.max[0] &&
                q.visualAabb.min[2] <= z &&
                z <= q.visualAabb.max[2] &&
                y <= q.visualAabb.max[1] + 0.1 &&
                q.position[1] < y,
            );
          if (!held) add(p, 'floating', `y ${y.toFixed(2)}`);
        }
      }
      const seen = new Set<string>();
      for (const list of cells.values())
        for (let i = 0; i < list.length; i++)
          for (let j = i + 1; j < list.length; j++) {
            const a = list[i],
              b = list[j];
            const k = a.p.id < b.p.id ? `${a.p.id}|${b.p.id}` : `${b.p.id}|${a.p.id}`;
            if (seen.has(k)) continue;
            seen.add(k);
            // panels of one fence/wall/barrier line touch end to end by design
            if (a.p.assetId === b.p.assetId && linear.test(a.p.assetId)) continue;
            // a walkable low piece (bench seat, step) beside a wall is not an overlap; both must be solid obstacles
            if (a.f.some(m => b.f.some(n => footprintsOverlap(m, n)))) {
              // report the smaller / decor one so the fix moves the piece, not the building
              const mover = a.p.decor || a.p.assetId.startsWith('prop.') ? a.p : b.p;
              const other = mover === a.p ? b.p : a.p;
              add(mover, 'overlap', `x ${other.id}`);
            }
          }
      // doors, pickups and objectives: the gate/checkpoint/hide/alarm anchors mark the blocker, vehicle or nest itself
      for (const [name, pose] of Object.entries(layout.anchors)) {
        if (!/(door|pickup|objective|exit|entry|console|terminal)/.test(name)) continue;
        const q: Pt = [pose.position[0], pose.position[2]];
        for (const it of items) {
          if (it.p.assetId.startsWith('bld.') || it.p.assetId.startsWith('kit.') || it.p.assetId.startsWith('int.')) continue;
          if (it.f.some(f => insidePoly(q, f.poly as Pt[]) && f.y1 - f.y0 > 0.45)) add(it.p, 'blocks-anchor', `anchor ${name}`);
        }
      }
    }
  }
  // one row per key (decor and placements can both reach the same pair)
  const byKey = new Map<string, Finding>();
  for (const f of out) if (!byKey.has(f.key)) byKey.set(f.key, f);
  return [...byKey.values()].sort((a, b) => a.key.localeCompare(b.key));
}

export function table(findings: readonly Finding[]): string {
  const lines: string[] = [];
  for (const level of sweepLevels) {
    const rows = findings.filter(f => f.level === level);
    lines.push(`## ${level} (${rows.length})`, '', '| id | asset | position | problem | detail |', '|---|---|---|---|---|');
    for (const f of rows) lines.push(`| ${f.id} | ${f.assetId} | ${f.x}, ${f.z} | ${f.problem} | ${f.detail} |`);
    lines.push('');
  }
  return lines.join('\n');
}
