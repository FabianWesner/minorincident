import { spawnAdmission } from '../population/spawnQuotas';
import { hiddenNear } from './hiddenWays';
import { infectedDef, infectedTraits } from '../../data/infected';
import type { InfectedSystem, InfectedSpawn } from './infected/InfectedSystem';
import type { CoverWall } from '../combat/HitQuery';
import { dHypot3, dCos, dSin, dHypot } from '../../core/deterministicMath';
import { worldFlag } from '../level/worldFlags';
import type { DistrictLayout } from '../../content/districts/types';
/** Conservative ground camera footprint, authored with the gameplay camera. Expanded 10% at query time. */
interface CameraEnvelope {
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
  yaw: number;
}
interface Request {
  archetype: string;
  position: { x: number; y?: number; z: number };
  options: InfectedSpawn;
  turning?: boolean;
  /** He comes only where she cannot see it, whichever way she looks, and looks for such a place himself. */
  unseen?: boolean;
  /** When he first had to look for another place to come from. */
  since?: number;
}
const silhouetteOffsets = [-0.5, 0.5],
  silhouetteHeights = [0.1, 1.9];
const silhouetteAxes = ['x', 'y', 'z'] as const;
/** Her eyes, and a lens over her shoulder on any side of her: metres from her feet. */
const lookouts = [
  [0, 1.6, 0],
  [2.5, 2, 0],
  [-2.5, 2, 0],
  [0, 2, 2.5],
  [0, 2, -2.5],
] as const;
/** From here on (m) somebody is a few dots behind trees and railings. */
const farM = 80;
/** Requests whose place she could see: how near to her (m) they may come in instead, the raster of the corners they look from (m), and searches in one tick. */
const entries = { clearM: 18, rasterM: 16, perTick: 1, waitTicks: 600, walkM: 60 } as const;
/** Fittings and railings one looks through or past. */
const seenThrough = /^(prop|veh)\.|tower/;
type District = { readonly origin: readonly number[]; readonly layout: DistrictLayout };
const opaque = new WeakMap<DistrictLayout, CoverWall[]>();
/** Everything of the districts that hides whoever stands behind it: houses and built walls. */
function opaqueWalls(districts: readonly District[]): CoverWall[] {
  return districts.flatMap(({ layout, origin: [x, z] }) => {
    let walls = opaque.get(layout);
    if (!walls) {
      const boxes = [...layout.buildings, ...layout.colliders.filter(c => !seenThrough.test(c.id))];
      walls = boxes.map(({ aabb: { min, max } }) => ({
        x: x + (min[0] + max[0]) / 2,
        y: (min[1] + max[1]) / 2,
        z: z + (min[2] + max[2]) / 2,
        halfX: (max[0] - min[0]) / 2,
        halfY: (max[1] - min[1]) / 2,
        halfZ: (max[2] - min[2]) / 2,
      }));
      opaque.set(layout, walls);
    }
    return walls;
  });
}
type Place = Readonly<Record<'x' | 'y' | 'z', number>>;
/** The line of sight that is asked for, as plain numbers: thousands of boxes are held against it in one tick. */
const line = new Float64Array(6);
/** Whether the box lies on that line. */
function onLine(wall: CoverWall): boolean {
  let near = 0,
    far = 1;
  for (let axis = 0; axis < 3; axis++) {
    const from = line[axis],
      delta = line[axis + 3] - from,
      half = axis === 0 ? wall.halfX : axis === 1 ? wall.halfY : wall.halfZ,
      middle = axis === 0 ? wall.x : axis === 1 ? wall.y : wall.z,
      low = middle - half - from,
      high = middle + half - from;
    if (Math.abs(delta) < 1e-8) {
      if (low > 0 || high < 0) return false;
      continue;
    }
    near = Math.max(near, Math.min(low / delta, high / delta));
    far = Math.min(far, Math.max(low / delta, high / delta));
    if (near >= far) return false;
  }
  return true;
}
/** Ways and lengths (m) of a next step: a tick, a few ticks. */
const nextSteps = [0.07, 0.3].flatMap(m => [-1, 0, 1].flatMap(x => [-1, 0, 1].map(z => [x * m, z * m] as const)));
/** More than somebody moves in his first tick, others push him aside included: set down right at a corner he would be in her sight. */
export const firstStepM = 0.3;
/** Level-owned director: admission against the population budget (`ai.population`); scripted requests remain queued until safe. */
export class SpawnDirector {
  readonly queue: Request[] = [];
  readonly camera: CameraEnvelope = { x: 0, z: 0, halfWidth: 32, halfDepth: 32, yaw: 0 };
  private cameraPosition: { x: number; y: number; z: number } | null = null;
  private hasFrustum = false;
  private readonly frustum = new Float64Array(16);
  private readonly occlusionWalls: CoverWall[] = [];
  constructor(readonly ai: InfectedSystem) {}
  /** Plain geometric camera-volume input. The sim never imports or reads a renderer/camera object. */
  setFrustum(matrix: readonly number[], position?: { x: number; y: number; z: number }): void {
    if (matrix.length !== 16 || !matrix.every(Number.isFinite)) throw new RangeError('Invalid spawn frustum');
    this.cameraPosition = position ? { ...position } : null;
    this.frustum.set(matrix);
    this.hasFrustum = true;
  }
  visible(position: { x: number; z: number; y?: number }): boolean {
    return this.visiblePoint(position.x, position.y ?? 0.7, position.z);
  }
  private visiblePoint(x: number, y: number, z: number): boolean {
    // Dilate the follow frustum about its focus to the widest legal radius.
    // Scaling clip X/Y alone misses bodies behind a zoomed-in camera eye.
    const frameScale = this.widestScale(),
      p = this.ai.world.entities.get(1)?.transform,
      // A unit frame needs no dilation: only a camera zoom (or a level's wider fallback) adds extra scale.
      dilation = frameScale - 1;
    if (p && dilation > 0) {
      x = p.x + (x - p.x) / frameScale;
      y = p.y - 0.72 + (y - p.y + 0.72) / frameScale;
      z = p.z + (z - p.z) / frameScale;
    }
    if (this.hasFrustum) {
      const m = this.frustum;
      const cx = m[0] * x + m[4] * y + m[8] * z + m[12],
        cy = m[1] * x + m[5] * y + m[9] * z + m[13];
      const cz = m[2] * x + m[6] * y + m[10] * z + m[14],
        w = m[3] * x + m[7] * y + m[11] * z + m[15];
      // Keep the whole spawn silhouette outside a six metre camera-space
      // guard band. Multiplying by the projection scale turns metres at the
      // spawn's depth into clip-space units, so the rule holds at every zoom.
      const marginM = this.ai.world.rules.director.frameMarginM;
      const marginX = marginM * dHypot3(m[0], m[4], m[8]);
      const marginY = marginM * dHypot3(m[1], m[5], m[9]);
      return w > 0 && Math.abs(cx) <= w * 1.1 + marginX && Math.abs(cy) <= w * 1.1 + marginY && Math.abs(cz) <= w;
    }
    const c = this.camera,
      dx = x - c.x,
      dz = z - c.z;
    const marginM = this.ai.world.rules.director.frameMarginM;
    return (
      Math.abs(dx * dCos(c.yaw) + dz * dSin(c.yaw)) <= c.halfWidth * 1.1 + marginM &&
      Math.abs(-dx * dSin(c.yaw) + dz * dCos(c.yaw)) <= c.halfDepth * 1.1 + marginM
    );
  }
  private widestScale(): number {
    const p = this.ai.world.entities.get(1)?.transform,
      c = this.cameraPosition;
    const rules = this.ai.world.rules.director;
    return p && c ? Math.max(1, rules.frameRadiusM / dHypot3(c.x - p.x, c.y - p.y + 0.72, c.z - p.z)) : rules.fallbackFrameScale;
  }
  /**
   * Ally fire rule (PO 2026-10-13: "visibility range of soldiers is so high, that they kill all Zombies before i see them myself"):
   * the chest of `position` lies inside the player's sim-camera frame, inset by `inset` (an infected walks into view before anyone
   * shoots it), and within `maxM` of the player. Without a camera volume (headless unit worlds) only the distance applies.
   */
  inPlayerView(position: { x: number; z: number; y?: number }, maxM = 22, inset = 0.92, paddingM = 0): boolean {
    const player = this.ai.world.entities.get(1)?.transform;
    if (player && dHypot(position.x - player.x, position.z - player.z) > maxM) return false;
    if (!this.hasFrustum) return true;
    const m = this.frustum,
      x = position.x,
      y = (position.y ?? 0.7) + 0.35,
      z = position.z;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12],
      cy = m[1] * x + m[5] * y + m[9] * z + m[13],
      w = m[3] * x + m[7] * y + m[11] * z + m[15];
    const padX = paddingM * dHypot3(m[0], m[4], m[8]),
      padY = paddingM * dHypot3(m[1], m[5], m[9]);
    return w > 0 && Math.abs(cx) <= w * inset + padX && Math.abs(cy) <= w * inset + padY;
  }
  /** True only with a camera volume and `position` inside its frame (no distance cap); headless worlds without a frustum: false. */
  inFrame(position: { x: number; z: number; y?: number }, inset = 1, widest = false): boolean {
    if (!this.hasFrustum) return false;
    const m = this.frustum,
      scale = widest ? this.widestScale() : 1,
      p = this.ai.world.entities.get(1)?.transform,
      dilation = scale - 1;
    const x = p && dilation > 0 ? p.x + (position.x - p.x) / scale : position.x;
    const y = p && dilation > 0 ? p.y - 0.72 + ((position.y ?? 0.7) + 0.35 - p.y + 0.72) / scale : (position.y ?? 0.7) + 0.35;
    const z = p && dilation > 0 ? p.z + (position.z - p.z) / scale : position.z;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12],
      cy = m[1] * x + m[5] * y + m[9] * z + m[13],
      w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return w > 0 && Math.abs(cx) <= w * inset && Math.abs(cy) <= w * inset;
  }
  /** Test the whole human silhouette against the expanded viewport. */
  offscreen(position: { x: number; z: number }, floorY = 0): boolean {
    for (const dx of silhouetteOffsets)
      for (const dz of silhouetteOffsets)
        for (const y of silhouetteHeights) {
          if (this.visiblePoint(position.x + dx, y + floorY, position.z + dz)) return false;
        }
    return true;
  }
  /** Solid buildings or explicitly authored opaque cover must hide the whole silhouette. */
  occluded(position: { x: number; z: number }, cover: readonly CoverWall[] = []): boolean {
    const origin = this.cameraPosition;
    if (!origin) return false;
    // All eight rays lie inside this box. Select once, retaining authored wall
    // order, instead of scanning the whole district separately for every corner.
    const walls = this.occlusionWalls;
    walls.length = 0;
    const x0 = Math.min(origin.x, position.x - 0.5),
      x1 = Math.max(origin.x, position.x + 0.5);
    const z0 = Math.min(origin.z, position.z - 0.5),
      z1 = Math.max(origin.z, position.z + 0.5);
    const y0 = Math.min(origin.y, 0.1),
      y1 = Math.max(origin.y, 1.9);
    for (const district of this.ai.world.systems.districts?.districts ?? [])
      for (const building of district.layout.buildings) {
        const aabb = building.aabb,
          wall: CoverWall = {
            x: district.origin[0] + (aabb.min[0] + aabb.max[0]) / 2,
            y: (aabb.min[1] + aabb.max[1]) / 2,
            z: district.origin[1] + (aabb.min[2] + aabb.max[2]) / 2,
            halfX: (aabb.max[0] - aabb.min[0]) / 2,
            halfY: (aabb.max[1] - aabb.min[1]) / 2,
            halfZ: (aabb.max[2] - aabb.min[2]) / 2,
          };
        if (
          wall.halfY * 2 < 2.2 ||
          wall.x + wall.halfX < x0 ||
          wall.x - wall.halfX > x1 ||
          wall.z + wall.halfZ < z0 ||
          wall.z - wall.halfZ > z1 ||
          wall.y + wall.halfY < y0 ||
          wall.y - wall.halfY > y1
        )
          continue;
        walls.push(wall);
      }
    walls.push(...cover);
    for (const dx of silhouetteOffsets)
      for (const dz of silhouetteOffsets)
        for (const y of silhouetteHeights) {
          let blocked = false;
          for (const wall of walls) {
            let near = 0,
              far = 1;
            // Reject disjoint slabs immediately. The alarm checks many exits against
            // the same district walls; allocating axis tuples for every wall dominated it.
            for (const axis of silhouetteAxes) {
              const half = axis === 'x' ? wall.halfX : axis === 'y' ? wall.halfY : wall.halfZ;
              const end = axis === 'y' ? y : position[axis] + (axis === 'x' ? dx : dz),
                delta = end - origin[axis];
              if (Math.abs(delta) < 1e-8) {
                if (origin[axis] < wall[axis] - half || origin[axis] > wall[axis] + half) {
                  far = -1;
                  break;
                }
              } else {
                const a = (wall[axis] - half - origin[axis]) / delta,
                  b = (wall[axis] + half - origin[axis]) / delta;
                near = Math.max(near, Math.min(a, b));
                far = Math.min(far, Math.max(a, b));
                if (near >= far) break;
              }
            }
            if (near < far && far > 0 && near < 0.98) {
              blocked = true;
              break;
            }
          }
          if (!blocked) return false;
        }
    return true;
  }
  /**
   * Whether a body `tall` metres high at this place is hidden from somebody standing where she stands, whichever way she looks.
   * Asks nothing about a picture, so it says the same in every view: from her eyes, and from a lens a few steps round her.
   */
  hiddenFromHer(position: { x: number; z: number }, tall = 1.9, floorY = 0): boolean {
    const her = this.ai.world.entities.get(1)?.transform;
    return !!her && this.hiddenFrom(her, position, tall, floorY);
  }
  /** The same for somebody who stood at `her` (the middle of her body, as `transform`), or up to `stepM` from there; he may be
   * `asideM` off himself. */
  hiddenFrom(her: Place, position: { x: number; z: number }, tall = 1.9, floorY = 0, stepM = 0, asideM = 0): boolean {
    const { walls } = this;
    // An empty arena has nothing to hide behind: there the picture alone decides.
    if (!walls.length) return true;
    // Mostly one and the same wall hides all of him.
    let last: CoverWall | undefined;
    for (const [dx, up, dz] of lookouts) {
      line[0] = her.x + dx + Math.sign(dx) * stepM;
      line[1] = her.y - 0.7 + up;
      line[2] = her.z + dz + Math.sign(dz) * stepM;
      for (const ox of silhouetteOffsets)
        for (const oz of silhouetteOffsets)
          for (const y of [0.1, tall]) {
            line[3] = position.x + ox + Math.sign(ox) * asideM;
            line[4] = floorY + y;
            line[5] = position.z + oz + Math.sign(oz) * asideM;
            if (last && onLine(last)) continue;
            last = walls.find(onLine);
            if (!last) return false;
          }
    }
    return true;
  }
  /** Full cover from every ground view, also after her next step, and, when supplied, from the live follow camera. */
  covered(position: { x: number; z: number }): boolean {
    return this.staysHidden(position, firstStepM) && (!this.inFrame(position, 1.3, true) || this.occluded(position));
  }
  /** Hidden where he is, and after a tick in which she moves and he is moved by up to `asideM`. */
  private staysHidden(position: { x: number; z: number }, asideM: number): boolean {
    if (!this.hiddenFromHer(position)) return false;
    return !asideM || this.hiddenFrom(this.ai.world.entities.get(1)!.transform, position, 1.9, 0, 0.15, asideM);
  }
  private hiding?: { districts: readonly District[]; walls: CoverWall[] };
  /** All there is to stand behind. */
  private get walls(): CoverWall[] {
    const districts = this.ai.world.systems.districts?.districts ?? [];
    if (this.hiding?.districts !== districts || !this.hiding.walls.length)
      this.hiding = { districts, walls: [...opaqueWalls(districts), ...this.screens] };
    return this.hiding.walls;
  }
  private screens: readonly CoverWall[] = [];
  /** What a level puts down on its way that is as good as a house to stand behind (a lorry across the verge). */
  setScreens(screens: readonly CoverWall[]): void {
    this.screens = screens;
    this.hiding = undefined;
  }
  get screened(): boolean {
    return this.screens.length > 0;
  }
  /** `safe` in every view: nobody sees him come into being, neither in the picture of the game nor from where she stands, nor if he
   * is `asideM` off. */
  unseen(id: string, position: { x: number; z: number }, asideM = 0): boolean {
    return this.safe(id, position) && (this.staysHidden(position, asideM) || this.fromHer(position) >= farM);
  }
  /** Nobody would see a body `tall` metres high at this place come or go: it is behind something, or `far` away. */
  unwatched(position: { x: number; z: number }, floorY = 0, tall = 1.9, far = farM): boolean {
    if (!this.offscreen(position, floorY)) return false;
    return this.fromHer(position) >= far || this.hiddenFromHer(position, tall, floorY);
  }
  /** `unwatched`, also after her next step, for whoever comes into being there. */
  staysUnwatched(position: { x: number; z: number }, floorY = 0): boolean {
    if (!this.unwatched(position, floorY, 1.9, farM + 2)) return false;
    return this.fromHer(position) >= farM + 2 || this.hiddenFrom(this.ai.world.entities.get(1)!.transform, position, 1.9, floorY, 0.5);
  }
  /** The same for somebody who comes back where he was: between two walls there may be a gap of a hand's breadth that she is about to
   * pass, so it is asked for every way she may take that step. */
  wellHidden(position: { x: number; z: number }, floorY = 0): boolean {
    if (!this.staysUnwatched(position, floorY)) return false;
    const { x, y, z } = this.ai.world.entities.get(1)!.transform;
    if (this.fromHer(position) >= farM + 2) return true;
    return nextSteps.every(([dx, dz]) => this.hiddenFrom({ x: x + dx, y, z: z + dz }, position, 1.9, floorY));
  }
  private fromHer({ x, z }: { x: number; z: number }): number {
    const { transform } = this.ai.world.entities.get(1)!;
    return dHypot(x - transform.x, z - transform.z);
  }
  safe(id: string, position: { x: number; z: number }): boolean {
    const target = position;
    const player = this.ai.world.entities.get(1)!;
    return (
      dHypot(target.x - player.transform.x, target.z - player.transform.z) >= 18 &&
      (this.offscreen(target) || this.occluded(target)) &&
      this.ai.infectedNav.clear(target.x, target.z, infectedDef(id).radius)
    );
  }
  request(archetype: string, position: { x: number; y?: number; z: number }, options: InfectedSpawn = {}): void {
    infectedDef(archetype);
    spawnAdmission(this.ai.world, archetype, options, 'request');
    if (!Number.isFinite(position.x) || !Number.isFinite(position.z)) throw new RangeError('Spawn position must be finite');
    this.queue.push({ archetype, position: { ...position }, options: { ...options } });
  }
  /** The nearest ground to `at` along the streets that she cannot see, for somebody who is to leave. */
  cornerNear({ x, z }: { x: number; z: number }): { x: number; z: number } | undefined {
    return hiddenNear(this.ai.world, { x: Math.round(x / 2) * 2, z: Math.round(z / 2) * 2 }, 0);
  }
  /** As `request`, and she does not see him come, whichever way she looks (`Request.unseen`). */
  requestUnseen(archetype: string, position: { x: number; y?: number; z: number }, options: InfectedSpawn = {}): void {
    this.request(archetype, position, options);
    this.queue[this.queue.length - 1].unseen = true;
  }
  /** E08 turning is an on-screen transformation, rather than an off-screen population spawn. */
  requestTurn(archetype: string, position: { x: number; z: number }, variant: string): void {
    this.request(archetype, position, { variant, state: 'chase' });
    this.queue[this.queue.length - 1].turning = true;
  }
  /** He can come into being right there: out of her sight, also after her next step, and nobody stands there (else he would only
   * appear when that one has gone, and by then she may see the place). */
  private free(archetype: string, { x, y = 0.7, z }: Request['position']): boolean {
    const at = { x, y, z };
    if (!this.staysUnwatched(at, y - 0.7)) return false;
    // So far down the road the crowd sorts itself out before she comes near.
    return this.fromHer(at) >= 1.5 * farM || this.ai.world.solids.clear(at, infectedDef(archetype).radius);
  }
  /** The nearest ground to the place asked for that she cannot see, whichever way she looks. */
  private roundTheCorner(request: Request): Request['position'] | undefined {
    const { world, infectedNav } = this.ai,
      {
        archetype,
        position: { x, y, z },
      } = request,
      { radius } = infectedDef(archetype),
      waited = world.tick - (request.since ??= world.tick),
      raster = (v: number) => Math.round(v / entries.rasterM) * entries.rasterM,
      cell = infectedNav.nearestCell(raster(x), raster(z), 0.45),
      roomy = (p: { x: number; z: number }) => infectedNav.clear(p.x, p.z, radius);
    if (cell < 0) return;
    const at = hiddenNear(
      world,
      { x: infectedNav.x(cell), z: infectedNav.z(cell) },
      entries.clearM,
      radius > 0.45 ? roomy : undefined,
      // He waits for a corner first: she walks on, and there is one. An Alpha is never sent far along the street, where he would meet her together with the next one.
      infectedTraits(archetype)?.alpha || waited < entries.waitTicks ? undefined : farM + 2,
      // On foot from the place asked for, and that is not quite where the search begins.
      entries.walkM - Math.abs(x - infectedNav.x(cell)) - Math.abs(z - infectedNav.z(cell)),
    );
    if (!at) return;
    const place = { ...at, ...(y !== undefined && { y: 0.7 + (world.systems.districts?.pavingHeight(at.x, at.z) ?? 0) }) };
    return this.free(archetype, place) ? place : undefined;
  }
  update(): void {
    if (worldFlag(this.ai.world, 'hostilesCalmed') || worldFlag(this.ai.world, 'infectionCleared')) {
      this.queue.length = 0;
      return;
    }
    const player = this.ai.world.entities.get(1)!;
    this.camera.x = player.transform.x;
    this.camera.z = player.transform.z;
    const population = this.ai.population;
    let searches = 0;
    for (let i = 0, left = this.queue.length; left > 0; left--) {
      const request = this.queue[i],
        { archetype, position } = request,
        weight = 1;
      // admits() is a pure read and nothing below changes the population until a spawn: once it says no, every
      // later request in this pass fails the same check (perf: no room scan per queued request at a full cap).
      if (!population.admits(weight)) break;
      let at: Request['position'] | undefined;
      if (request.turning) at = this.ai.infectedNav.clear(position.x, position.z, infectedDef(archetype).radius) ? position : undefined;
      else if (this.safe(archetype, position)) {
        if (!request.unseen || this.free(archetype, position)) at = position;
        else {
          if (searches < entries.perTick) at = this.roundTheCorner(request);
          // Nowhere just now: the others first.
          if (!at && searches++ < entries.perTick) {
            this.queue.push(...this.queue.splice(i, 1));
            continue;
          }
        }
      }
      if (!at) {
        i++;
        continue;
      }
      if (spawnAdmission(this.ai.world, request.archetype, request.options, 'queue') === 'defer') {
        i++;
        continue;
      }
      this.ai.spawn(archetype, at, request.options);
      this.queue.splice(i, 1);
    }
  }
}
