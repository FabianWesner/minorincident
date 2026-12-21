import { worldAssets } from '../../content/assets/worldDefinitions';
import { clearGroundCoverFromRoads } from '../district/groundCoverRoads';
import { wreckRoofHeight } from '../../content/districts/wreckRoofHeight';
import { closeBarrierJoints } from '../district/barrierJoints';
import { districtDecor } from '../district/decor';
import { isWorldTier } from '../../content/districts/types';
import type { DistrictLayout, LevelComposition, Point, Aabb, Placement, StaticCollider } from '../../content/districts/types';
import { gameplayForDistrict } from '../level/districtGameplay';
import { resolveDecay, resolvePosition, minimapData } from '../../content/districts/validate';
import { crossValidate } from '../../content/districts/crossValidate';
import { placementColliders } from '../../content/districts/placementColliders';
import { bakeWalkGrid } from './WalkGrid';
import { pushableProps } from '../../data/pushableProps';
import { solidObject } from '../../data/objectCollision';
import { hooksOf, rulesOf, type LevelRules } from '../level/levelRules';
import { levelPackage } from '../level/levelRegistry';
import type { LevelPackage } from '../level/level';
import { dHypot } from '../../core/deterministicMath';
import { highwaySurfaceHeight } from '../../content/districts/highwayRamp';
/** Sim-side level assembly. Render consumes the same immutable loaded layouts/placements. */
/** Horizontal reach of a walkable support past its collider edge (m): closes authoring seams between tiled slabs. */
const supportSeam = 0.03;
/** perf-w6: `inside` for a scalar point, with the identical crossing arithmetic (ground queries run per actor per tick). */
function insideXZ(px: number, pz: number, polygon: readonly (readonly [number, number])[]): boolean {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i],
      b = polygon[j],
      x = a[0],
      z = a[1],
      xx = b[0],
      zz = b[1];
    if (z > pz !== zz > pz && px < ((xx - x) * (pz - z)) / (zz - z) + x) result = !result;
  }
  return result;
}
const none: readonly never[] = [];
export class DistrictWorld {
  readonly districts;
  readonly nav;
  readonly playerStart: Point;
  readonly playerStartHeight: number;
  /** Visible perimeter fence footprints; shared district seams stay open. */
  readonly boundaries: Aabb[] = [];
  readonly warnings: string[] = [];
  /** Wreck tops are support only for actors already on their layer; they never lift a street actor. */
  private readonly wreckRoofs = new Map<number, { bounds: Aabb; placement: Placement; origin: Point }[]>();
  private readonly supports = new Map<number, Aabb[]>();
  /** Raised sidewalk slabs (layout surfaces, tile >= 10 cm) bucketed like `supports`: the paving is baked into the layout GLB without a collider, so walkers need its height from here. */
  private readonly slabs = new Map<number, { min: Point; max: Point; polygon: Point[]; height: number }[]>();
  private readonly paving = new Map<number, { polygon: Point[]; origin: Point; height: number }[]>();
  /** Analytic ramp decks whose smooth surface replaces their flat box tops for grounding. */
  private readonly ramps: { placement: Pick<Placement, 'position' | 'yaw'>; origin: Point }[] = [];
  readonly fires: {
    x: number;
    z: number;
    radius: number;
    damagePerSecond: number;
  }[] = [];
  /** The level package of the composition (null for fixtures and sandboxes): its layout hooks and rules while the world assembles. */
  readonly level: LevelPackage | null;
  /** The composition level's rules (the defaults for fixtures and sandboxes). */
  get rules(): LevelRules {
    return rulesOf(this.level);
  }
  constructor(
    readonly composition: LevelComposition,
    layouts: DistrictLayout[],
    seed: number,
  ) {
    if (!isWorldTier(composition.tier)) throw new RangeError('Tier must be W0…W6');
    this.level = levelPackage(composition.id) ?? null;
    this.districts = composition.districts.map(d => this.resolveDistrict(d, layouts, composition.tier));
    const seenRamps = new Set<StaticCollider['rampSurface']>();
    for (const d of this.districts)
      for (const c of d.decay.colliders) {
        const surface = c.rampSurface;
        if (!surface || seenRamps.has(surface)) continue;
        seenRamps.add(surface);
        this.ramps.push({ placement: surface, origin: d.origin });
      }
    this.indexSupports();
    this.indexSurfaces();
    this.buildBoundaries();
    this.nav = bakeWalkGrid(
      this.districts.map(d => ({
        layout: d.layout,
        origin: d.origin,
        colliders: d.decay.colliders
          .filter(c => !c.walkable)
          .map(c => c.aabb)
          .concat(d.blockers),
      })),
      seed,
      0.5,
    );
    let startReach: Uint8Array | undefined;
    for (const d of this.districts) {
      const result = crossValidate(d.gameplay, d.layout, this.nav, d.origin);
      startReach ??= result.reached;
      if (result.errors.length) throw new Error(result.errors.join('\n'));
      this.warnings.push(...result.warnings);
      for (const layer of d.gameplay.decay)
        if (layer.tier <= composition.tier)
          for (const fire of layer.fires) {
            const p = resolvePosition(fire.position, d.layout);
            this.fires.push({
              x: p[0] + d.origin[0],
              z: p[1] + d.origin[1],
              radius: fire.radius,
              damagePerSecond: fire.damagePerSecond,
            });
          }
    }
    const d = this.districts[0],
      p = resolvePosition(d.gameplay.playerStart, d.layout);
    this.playerStart = [p[0] + d.origin[0], p[1] + d.origin[1]];
    const start = d.gameplay.playerStart;
    this.playerStartHeight = 'anchor' in start ? d.layout.anchors[start.anchor].position[1] : 0;
    // The first district's start is the composition's start; cross-validation already flooded from it.
    const reached = startReach ?? this.nav.flood(this.playerStart);
    for (const d of this.districts)
      for (const obj of d.gameplay.objectives) {
        const p = resolvePosition(obj.position, d.layout);
        if (!reached[this.nav.index(p[0] + d.origin[0], p[1] + d.origin[1])])
          throw new Error(`Unreachable level objective: ${d.id}/${obj.id}`);
      }
  }
  /** One district of the composition: its layout with decor, gameplay, tier decay (replaced, pushable and destructible parts out) and blockers. */
  private resolveDistrict(d: LevelComposition['districts'][number], layouts: DistrictLayout[], tier: LevelComposition['tier']) {
    const source = layouts.find(l => l.district === d.id);
    if (!source) throw new Error(`Missing layout: ${d.id}`);
    // Render-only decor joins the placements (no collider, pushable or nav footprint; Scene Lab adds its own crop).
    const layout = clearGroundCoverFromRoads({
      ...source,
      placements: [
        ...closeBarrierJoints(source.placements),
        ...(source.geometryHash === 'scene-lab' || source.placements.some(p => p.decor && p.id.startsWith('decor-'))
          ? []
          : districtDecor(source.district, source.placements)),
      ],
    });
    const hooks = hooksOf(this.level).layout;
    hooks?.finalizeDistrict?.(d.id, layout);
    const gameplay = {
      ...(d.gameplay ?? gameplayForDistrict(d.id, this.level?.districtGameplay)),
      ...(d.gameplay ? undefined : this.level?.districtOverrides?.[d.id]),
      ...d.overrides,
    };
    if (gameplay.decay.some(layer => !isWorldTier(layer.tier))) throw new RangeError(`Invalid gameplay decay tier: ${d.id}`);
    const decay = resolveDecay(layout, tier),
      gameplayLayers = gameplay.decay.filter(l => l.tier <= tier);
    const replacedIds = rulesOf(this.level).world.replacedPlacements[d.id];
    const replaced = replacedIds && new Set(replacedIds);
    if (replaced) {
      decay.placements = decay.placements.filter(p => !replaced.has(p.id));
      decay.colliders = decay.colliders.filter(c => !replaced.has(c.id.split('/')[0]));
    }
    // Pushable props are dynamic bodies (PropSystem): no static collider, no nav-grid footprint.
    // A physical prop stays physical even when a layout marked it as render-only decor.
    const pushables = decay.placements.filter(p => pushableProps[p.assetId] && solidObject(p.assetId));
    const pushed = new Set(pushables.map(p => p.id));
    decay.colliders = placementColliders(decay.placements, decay.colliders).filter(c => !pushed.has(c.id.split('/')[0]));
    // Destructible structures own removable parts; supports remain in the immutable ground bake.
    const destructible = new Set(
      decay.placements.filter(p => p.destruction && (!p.destruction.indestructible || p.destruction.bossBreakable)).map(p => p.id),
    );
    decay.colliders = decay.colliders.filter(c => c.walkable || !destructible.has(c.id.split('/')[0]));
    const off = new Set(gameplayLayers.flatMap(l => l.powerOut));
    decay.lights = decay.lights.filter(id => !off.has(id));
    return {
      ...d,
      layout,
      gameplay,
      decay,
      blockers: gameplayLayers.flatMap(l => l.blockers),
      pushables,
    };
  }
  /** Ground supports (walkable tops, seams closed) and wreck roofs, bucketed in 4 m cells. */
  private indexSupports(): void {
    for (const d of this.districts)
      for (const c of d.decay.colliders)
        if (c.walkable && !c.rampSurface) {
          // PO 2026-10-13 "Corgi sunken": tiled walkable tops (the fire station apron: 0.75 x 1.5 m slabs) leave 3-4 cm seams; a
          // point sample in a seam dropped the corgi (and any pedestrian) 10 cm into the drawn slab while the courier's capsule spanned it.
          // Each support reaches `supportSeam` past its edge, so seams narrower than twice that are closed for every caller.
          const a: Aabb = {
            min: [c.aabb.min[0] + d.origin[0] - supportSeam, c.aabb.min[1], c.aabb.min[2] + d.origin[1] - supportSeam],
            max: [c.aabb.max[0] + d.origin[0] + supportSeam, c.aabb.max[1], c.aabb.max[2] + d.origin[1] + supportSeam],
          };
          for (let z = Math.floor(a.min[2] / 4); z <= Math.floor(a.max[2] / 4); z++)
            for (let x = Math.floor(a.min[0] / 4); x <= Math.floor(a.max[0] / 4); x++) {
              const key = DistrictWorld.groundKey(x, z),
                bucket = this.supports.get(key) ?? [];
              bucket.push(a);
              this.supports.set(key, bucket);
            }
        }
    for (const d of this.districts)
      for (const p of d.decay.placements) {
        if (!p.assetId.startsWith('veh.') || !['wrecked', 'burned'].includes(p.decay ?? '')) continue;
        for (const c of d.decay.colliders) {
          if (!c.id.startsWith(`${p.id}/`) || c.walkable) continue;
          const a: Aabb = {
            min: [c.aabb.min[0] + d.origin[0], c.aabb.min[1], c.aabb.min[2] + d.origin[1]],
            max: [c.aabb.max[0] + d.origin[0], c.aabb.max[1], c.aabb.max[2] + d.origin[1]],
          };
          for (let z = Math.floor(a.min[2] / 4); z <= Math.floor(a.max[2] / 4); z++)
            for (let x = Math.floor(a.min[0] / 4); x <= Math.floor(a.max[0] / 4); x++) {
              const key = DistrictWorld.groundKey(x, z),
                bucket = this.wreckRoofs.get(key) ?? [];
              bucket.push({ bounds: a, placement: p, origin: d.origin });
              this.wreckRoofs.set(key, bucket);
            }
        }
      }
  }
  /** Raised tile slabs and every raised paving surface, bucketed in 4 m cells. */
  private indexSurfaces(): void {
    for (const d of this.districts)
      for (const surf of d.layout.surfaces)
        if (surf.surface === 'tile' && (surf.height ?? 0) >= 0.1) {
          const polygon = surf.polygon.map((q): Point => [q[0] + d.origin[0], q[1] + d.origin[1]]);
          const xs = polygon.map(q => q[0]),
            zs = polygon.map(q => q[1]),
            min: Point = [Math.min(...xs), Math.min(...zs)],
            max: Point = [Math.max(...xs), Math.max(...zs)];
          for (let z = Math.floor(min[1] / 4); z <= Math.floor(max[1] / 4); z++)
            for (let x = Math.floor(min[0] / 4); x <= Math.floor(max[0] / 4); x++) {
              const key = DistrictWorld.groundKey(x, z),
                bucket = this.slabs.get(key) ?? [];
              bucket.push({ min, max, polygon, height: surf.height! });
              this.slabs.set(key, bucket);
            }
        }
    // Vehicle contact probes sample thousands of vertices. Keep the original
    // local polygon decisions, but visit only surfaces in that probe's cell.
    for (const d of this.districts)
      for (const surface of d.layout.surfaces)
        if ((surface.height ?? 0) > 0) {
          const xs = surface.polygon.map(p => p[0] + d.origin[0]),
            zs = surface.polygon.map(p => p[1] + d.origin[1]);
          const minX = Math.min(...xs) - 1e-9,
            maxX = Math.max(...xs) + 1e-9,
            minZ = Math.min(...zs) - 1e-9,
            maxZ = Math.max(...zs) + 1e-9;
          const entry = { polygon: surface.polygon, origin: d.origin, height: surface.height! };
          for (let z = Math.floor(minZ / 4); z <= Math.floor(maxZ / 4); z++)
            for (let x = Math.floor(minX / 4); x <= Math.floor(maxX / 4); x++) {
              const key = DistrictWorld.groundKey(x, z),
                bucket = this.paving.get(key) ?? [];
              bucket.push(entry);
              this.paving.set(key, bucket);
            }
        }
  }
  /** The outer district walls: unshared bounds edges, sampled on both verges and merged into bounded equal-height runs. */
  private buildBoundaries(): void {
    const edges = new Map<string, { a: Point; b: Point; count: number }>();
    for (const d of this.districts)
      for (let i = 1; i < d.layout.bounds.length; i++) {
        const a: Point = [d.layout.bounds[i - 1][0] + d.origin[0], d.layout.bounds[i - 1][1] + d.origin[1]];
        const b: Point = [d.layout.bounds[i][0] + d.origin[0], d.layout.bounds[i][1] + d.origin[1]];
        const key = [a.join(','), b.join(',')].sort().join(':');
        const edge = edges.get(key);
        if (edge) edge.count++;
        else edges.set(key, { a, b, count: 1 });
      }
    const height = 2.4;
    const thickness = this.rules.world.districtWallThicknessM;
    for (const { a, b, count } of edges.values())
      if (count === 1) {
        // Sample both verges: a boundary at y=0 passed below a 3.9 m
        // Northgate terrace. Merge equal-height runs so flat city edges retain
        // their existing small collider/draw count.
        const dx = b[0] - a[0],
          dz = b[1] - a[1],
          length = dHypot(dx, dz),
          n = Math.ceil(length / 2);
        let run: Aabb | undefined;
        for (let i = 0; i < n; i++) {
          const p: Point = [a[0] + (dx * i) / n, a[1] + (dz * i) / n];
          const q: Point = [a[0] + (dx * (i + 1)) / n, a[1] + (dz * (i + 1)) / n];
          const floors: number[] = [];
          for (const t of [0, 0.5, 1])
            for (const offset of [-0.5, 0.5])
              floors.push(
                this.pavingHeight(p[0] + (q[0] - p[0]) * t - (dz / length) * offset, p[1] + (q[1] - p[1]) * t + (dx / length) * offset),
              );
          const high = Math.max(...floors) + height;
          // Seal the column below elevated paving too: physics ground and a
          // body's lower support layer must not provide an under-fence exit.
          const piece: Aabb = {
            min: [Math.min(p[0], q[0]) - thickness, 0, Math.min(p[1], q[1]) - thickness],
            max: [Math.max(p[0], q[0]) + thickness, high, Math.max(p[1], q[1]) + thickness],
          };
          // Rapier's capsule sweep loses precision against kilometre-long,
          // centimetre-thin boxes (south edge). Keep physical spans bounded.
          if (run && Math.abs(run.max[1] - high) < 0.001 && Math.max(run.max[0] - run.min[0], run.max[2] - run.min[2]) < 62) {
            for (const axis of [0, 2]) {
              run.min[axis] = Math.min(run.min[axis], piece.min[axis]);
              run.max[axis] = Math.max(run.max[axis], piece.max[axis]);
            }
          } else {
            this.boundaries.push(piece);
            run = piece;
          }
        }
      }
  }
  private static groundKey(x: number, z: number): number {
    return (x + 32768) * 65536 + z + 32768;
  }
  private rampHeight(x: number, z: number): number {
    let height = 0;
    for (const r of this.ramps) {
      const h = highwaySurfaceHeight(r.placement, x - r.origin[0], z - r.origin[1]);
      if (h !== null && h > height) height = h;
    }
    return height;
  }
  /** Exact low compound supports and raised sidewalk slabs; roofs and solid props never lift NPCs. */
  groundHeight(x: number, z: number): number {
    let height = 0;
    const key = DistrictWorld.groundKey(Math.floor(x / 4), Math.floor(z / 4));
    for (const a of this.supports.get(key) ?? none) {
      if (x >= a.min[0] && x <= a.max[0] && z >= a.min[2] && z <= a.max[2]) height = Math.max(height, a.max[1]);
    }
    for (const s of this.slabs.get(key) ?? none) {
      if (s.height > height && x >= s.min[0] && x <= s.max[0] && z >= s.min[1] && z <= s.max[1] && insideXZ(x, z, s.polygon))
        height = s.height;
    }
    return Math.max(height, this.rampHeight(x, z));
  }
  /** Exact nav-cell ground samples without querying the empty countryside cell by cell. */
  groundHeights(): Float32Array {
    const nav = this.nav,
      heights = new Float32Array(nav.cells.length);
    const raster = (min: Point, max: Point, height: number, polygon?: Point[]): void => {
      if (height <= 0) return;
      const x0 = Math.max(0, Math.ceil((min[0] - nav.min[0]) / nav.cellSize - 0.5)),
        x1 = Math.min(nav.width - 1, Math.floor((max[0] - nav.min[0]) / nav.cellSize - 0.5));
      const z0 = Math.max(0, Math.ceil((min[1] - nav.min[1]) / nav.cellSize - 0.5)),
        z1 = Math.min(nav.height - 1, Math.floor((max[1] - nav.min[1]) / nav.cellSize - 0.5));
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++) {
          const i = z * nav.width + x;
          if (
            nav.cells[i] &&
            height > heights[i] &&
            (!polygon || insideXZ(nav.min[0] + (x + 0.5) * nav.cellSize, nav.min[1] + (z + 0.5) * nav.cellSize, polygon))
          )
            heights[i] = height;
        }
    };
    const supports = new Set<Aabb>();
    for (const bucket of this.supports.values())
      for (const a of bucket)
        if (!supports.has(a)) {
          supports.add(a);
          raster([a.min[0], a.min[2]], [a.max[0], a.max[2]], a.max[1]);
        }
    const slabs = new Set<Point[]>();
    for (const bucket of this.slabs.values())
      for (const s of bucket)
        if (!slabs.has(s.polygon)) {
          slabs.add(s.polygon);
          raster(s.min, s.max, s.height, s.polygon);
        }
    for (const r of this.ramps) {
      const ox = r.placement.position[0] + r.origin[0],
        oz = r.placement.position[2] + r.origin[1];
      for (let z = Math.max(0, Math.floor((oz - 7 - nav.min[1]) / nav.cellSize)); z <= Math.min(nav.height - 1, Math.floor((oz + 7 - nav.min[1]) / nav.cellSize)); z++)
        for (let x = Math.max(0, Math.floor((ox - 14.5 - nav.min[0]) / nav.cellSize)); x <= Math.min(nav.width - 1, Math.floor((ox + 14.5 - nav.min[0]) / nav.cellSize)); x++) {
          const i = z * nav.width + x;
          if (!nav.cells[i]) continue;
          const h = this.rampHeight(nav.min[0] + (x + 0.5) * nav.cellSize, nav.min[1] + (z + 0.5) * nav.cellSize);
          if (h > heights[i]) heights[i] = h;
        }
    }
    return heights;
  }
  /**
   * The walkable support a body at (x, z) whose feet are at `feet` stands on: the highest support or paving top that is at most
   * `rise` (a step) above the feet. Unlike `pavingHeight` (the highest top anywhere in the column) a body on the street below the
   * highway deck stays on the street, and one that left the deck edge drops to what is under it.
   */
  supportBelow(x: number, z: number, feet: number, rise = 0.6): number {
    const limit = feet + rise,
      key = DistrictWorld.groundKey(Math.floor(x / 4), Math.floor(z / 4));
    let height = this.groundBelow(x, z, feet, rise);
    for (const s of this.paving.get(key) ?? none)
      if (s.height <= limit && s.height > height && insideXZ(x - s.origin[0], z - s.origin[1], s.polygon)) height = s.height;
    return height;
  }
  /** `groundHeight` for a body at `feet`: only supports and slabs it can step onto, so the street under a deck stays the street (the
   * player's grounding; `supportBelow` adds the baked paving on top). */
  groundBelow(x: number, z: number, feet: number, rise = 0.6): number {
    const limit = feet + rise,
      key = DistrictWorld.groundKey(Math.floor(x / 4), Math.floor(z / 4));
    let height = 0;
    for (const a of this.supports.get(key) ?? none)
      if (a.max[1] <= limit && a.max[1] > height && x >= a.min[0] && x <= a.max[0] && z >= a.min[2] && z <= a.max[2]) height = a.max[1];
    for (const roof of this.wreckRoofs.get(key) ?? none) {
      const a = roof.bounds;
      if (x < a.min[0] || x > a.max[0] || z < a.min[2] || z > a.max[2]) continue;
      const top = wreckRoofHeight(roof.placement, x - roof.origin[0], z - roof.origin[1]) ?? a.max[1];
      // An actor already on the clipped collision top belongs on the actual visible roof, even when the roof exceeds that band.
      if (top <= limit || feet >= a.max[1] - 0.05) height = Math.max(height, top);
    }
    for (const s of this.slabs.get(key) ?? none)
      if (
        s.height <= limit &&
        s.height > height &&
        x >= s.min[0] &&
        x <= s.max[0] &&
        z >= s.min[1] &&
        z <= s.max[1] &&
        insideXZ(x, z, s.polygon)
      )
        height = s.height;
    const ramp = this.rampHeight(x, z);
    return ramp !== 0 && ramp <= limit && ramp > height ? ramp : height;
  }
  /** Visible paving is baked into the layout GLB rather than the solid-prop collider set. */
  pavingHeight(x: number, z: number): number {
    let height = this.groundHeight(x, z);
    for (const s of this.paving.get(DistrictWorld.groundKey(Math.floor(x / 4), Math.floor(z / 4))) ?? none)
      if (s.height > height && insideXZ(x - s.origin[0], z - s.origin[1], s.polygon)) height = s.height;
    return height;
  }
  getState() {
    return {
      id: this.composition.id,
      tier: this.composition.tier,
      navHash: this.nav.hash,
      fireEmitters: this.fires.length,
      warnings: this.warnings,
      districts: this.districts.map(d => ({
        id: d.id,
        origin: d.origin,
        propCount: d.decay.placements.length,
        wreckCount: d.decay.placements.filter(p => worldAssets[p.assetId]?.world.wreck).length,
        lightsOn: d.decay.lights,
        removed: d.decay.removed,
        minimap: minimapData(d.layout),
      })),
    };
  }
}
