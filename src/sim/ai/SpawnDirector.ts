import { spawnAdmission } from '../population/spawnQuotas';
import { infectedDef } from '../../data/infected';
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
  /** The same for somebody who stood at `her` (the middle of her body, as `transform`), or up to `stepM` from there. */
  hiddenFrom(her: Place, position: { x: number; z: number }, tall = 1.9, floorY = 0, stepM = 0): boolean {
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
            line[3] = position.x + ox;
            line[4] = floorY + y;
            line[5] = position.z + oz;
            if (last && onLine(last)) continue;
            last = walls.find(onLine);
            if (!last) return false;
          }
    }
    return true;
  }
  /** Full cover from every ground view and, when supplied, the live follow camera. */
  covered(position: { x: number; z: number }): boolean {
    return this.hiddenFromHer(position) && (!this.inFrame(position, 1.3, true) || this.occluded(position));
  }
  private hiding?: { districts: readonly District[]; walls: CoverWall[] };
  /** All there is to stand behind. */
  private get walls(): CoverWall[] {
    const districts = this.ai.world.systems.districts?.districts ?? [];
    if (this.hiding?.districts !== districts || !this.hiding.walls.length) this.hiding = { districts, walls: opaqueWalls(districts) };
    return this.hiding.walls;
  }
  /** `safe` in every view: nobody sees him come into being, neither in the picture of the game nor from where she stands. */
  unseen(id: string, position: { x: number; z: number }): boolean {
    return this.safe(id, position) && (this.hiddenFromHer(position) || this.fromHer(position) >= farM);
  }
  /** Nobody would see a body `tall` metres high at this place come or go: it is behind something, or `far` away. */
  unwatched(position: { x: number; z: number }, floorY = 0, tall = 1.9, far = farM): boolean {
    if (!this.offscreen(position, floorY)) return false;
    return this.fromHer(position) >= far || this.hiddenFromHer(position, tall, floorY);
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
  /** E08 turning is an on-screen transformation, rather than an off-screen population spawn. */
  requestTurn(archetype: string, position: { x: number; z: number }, variant: string): void {
    this.request(archetype, position, { variant, state: 'chase' });
    this.queue[this.queue.length - 1].turning = true;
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
    for (let i = 0; i < this.queue.length; ) {
      const request = this.queue[i],
        weight = 1;
      // admits() is a pure read and nothing below changes the population until a spawn: once it says no, every
      // later request in this pass fails the same check (perf: no room scan per queued request at a full cap).
      if (!population.admits(weight)) break;
      if (
        !(request.turning
          ? this.ai.infectedNav.clear(request.position.x, request.position.z, infectedDef(request.archetype).radius)
          : this.safe(request.archetype, request.position))
      ) {
        i++;
        continue;
      }
      if (spawnAdmission(this.ai.world, request.archetype, request.options, 'queue') === 'defer') {
        i++;
        continue;
      }
      this.ai.spawn(request.archetype, request.position, request.options);
      this.queue.splice(i, 1);
    }
  }
}
