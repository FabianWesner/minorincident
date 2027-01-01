// Night drive (E31 art direction addendum): the warm and glinting light points along the crossing.
// Render-only: nothing here has gameplay state, collision or damage. Pools reuse the E25 light field (statics),
// fires reuse the E27 persistent-flame path (Blasts), so this file only places them and draws the small emitters.
import { BoxGeometry, Color, Group, InstancedMesh, Matrix4, MeshBasicNodeMaterial, Quaternion, Vector3 } from 'three/webgpu';
import { float, luminance, vec3 } from 'three/tsl';
import manifest from '../assets/manifest.json' with { type: 'json' };
import { footprint, type FieldLight, type LightField } from './LightField';
import type { DistrictWorld } from '../sim/world/DistrictWorld';
import type { AccentFire } from '../presentation/levelViewConfig';
export type { AccentFire } from '../presentation/levelViewConfig';
import { seeThroughKeep } from './SeeThrough';
import { districtArts } from './districtArt';

export type P2 = [number, number];
/** One small emitter. `flicker` 1 = fire (LightField), `strobe` = the field's 1 Hz on/off; `pool` lights the ground around it. */
export interface Accent {
  kind: 'stud' | 'flare' | 'lantern' | 'storm-lantern' | 'hazard' | 'beacon';
  x: number;
  y: number;
  z: number;
  yaw: number;
  seed: number;
  color: string;
  glow: number;
  flicker: 0 | 1;
  strobe: boolean;
  pool?: { color: string; intensity: number; range: number };
}
export interface AccentSet {
  points: Accent[];
  fires: AccentFire[];
}

/** Asset dimensions by id (accent generators size their lamps and fires from them). */
export const accentDims = new Map(
  (manifest as { id: string; dimensions?: { x: number; y: number; z: number } }[]).map(a => [a.id, a.dimensions]),
);
const cache = new WeakMap<DistrictWorld, AccentSet>();
const pools = new WeakMap<Accent, FieldLight>();
export const emptyAccents: AccentSet = { points: [], fires: [] };
const empty = emptyAccents;

const segDistance = (p: P2, a: P2, b: P2) => {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    l = dx * dx + dz * dz,
    t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
};
/** Distance from a point to a polyline. */
export const lineDistance = (p: P2, pts: readonly P2[]) => Math.min(...pts.slice(1).map((b, i) => segDistance(p, pts[i], b)));

/** Accents of the loaded districts, computed once per district world (deterministic, layout-aware): the first district art
 *  (registration order, src/render/districtArt.ts) that answers for one of the world's districts. */
export function nightAccents(world: DistrictWorld | null | undefined): AccentSet {
  if (!world) return empty;
  const hit = cache.get(world);
  if (hit) return hit;
  let set = empty;
  for (const [id, art] of districtArts()) {
    const district = world.districts.find(d => d.id === id);
    const found = district && art.accents?.(world, district);
    if (found) {
      set = found;
      break;
    }
  }
  cache.set(world, set);
  return set;
}

/** Light-field pools of the accents (appended to the layout statics, always on). */
export function accentLights(world: DistrictWorld | null | undefined): FieldLight[] {
  return nightAccents(world)
    .points.filter(a => a.pool)
    .map(a => {
      const light = footprint(
        {
          type: 'point',
          color: a.pool!.color as never,
          intensity: a.pool!.intensity,
          range: a.pool!.range,
          flicker: a.flicker ? 'fire' : 'none',
          strobe: a.strobe ? 'blink' : undefined,
          position: [a.x, Math.max(0.6, a.y + 0.5), a.z],
          direction: [0, -1, 0],
        },
        0,
        a.seed,
      );
      // No id: LightPower.syncPower would switch an unknown lamp off; accents are always lit.
      light.on = true;
      pools.set(a, light);
      return light;
    });
}

/** Light-field brightness factor for an accent at `time` (sim seconds): the same flicker/strobe formula as `LightField.update`. */
export function accentPulse(a: Pick<Accent, 'flicker' | 'strobe' | 'seed'>, time: number): number {
  let k = 1;
  if (a.flicker === 1) k *= 0.78 + 0.14 * Math.sin(time * 9.1 + a.seed) + 0.08 * Math.sin(time * 23.7 + a.seed * 3.1);
  if (a.strobe) k *= Math.floor(time * 2 + a.seed) % 2 === 0 ? 1 : 0.04;
  return k;
}

const sizes: Record<Accent['kind'], [number, number, number]> = {
  stud: [0.3, 0.05, 0.16],
  flare: [0.34, 0.06, 0.06],
  lantern: [0.16, 0.24, 0.16],
  'storm-lantern': [0.24, 0.34, 0.24],
  hazard: [0.2, 0.14, 0.2],
  beacon: [0.22, 0.22, 0.22],
};

/** Two instanced emitter draws: reflective studs and self-lit lamps. Storm lanterns add one shared frame draw.
 * HDR glass pulses with its light-field pool; all frame instances/materials exist before loading warm-up. */
export class NightAccents extends Group {
  private readonly studs?: InstancedMesh;
  private readonly lamps?: InstancedMesh;
  private readonly lanternFrame?: InstancedMesh;
  private readonly animated: { index: number; accent: Accent }[] = [];
  private readonly color = new Color();
  constructor(
    readonly set: AccentSet,
    field: LightField,
  ) {
    super();
    this.name = 'night-accents';
    const geometry = new BoxGeometry(1, 1, 1),
      matrix = new Matrix4(),
      q = new Quaternion(),
      up = new Vector3(0, 1, 0);
    const studs = set.points.filter(a => a.kind === 'stud'),
      lamps = set.points.filter(a => a.kind !== 'stud');
    const build = (list: Accent[], material: MeshBasicNodeMaterial) => {
      const mesh = new InstancedMesh(geometry, material, Math.max(1, list.length));
      mesh.count = list.length;
      mesh.frustumCulled = true;
      list.forEach((a, i) => {
        mesh.setMatrixAt(i, matrix.compose(new Vector3(a.x, a.y, a.z), q.setFromAxisAngle(up, a.yaw), new Vector3(...sizes[a.kind])));
        mesh.setColorAt(i, this.color.set(a.color).multiplyScalar(a.glow));
      });
      mesh.computeBoundingSphere();
      mesh.castShadow = mesh.receiveShadow = false;
      this.add(mesh);
      return mesh;
    };
    if (studs.length) {
      const material = new MeshBasicNodeMaterial({ fog: false });
      material.name = 'keep_accentStud';
      // A retroreflector: dim on its own, bright where a pool (headlights above all) reaches it.
      material.colorNode = vec3(float(0.7).add(luminance(field.sample()).mul(14).min(6)));
      this.studs = build(studs, material);
    }
    if (lamps.length) {
      const material = new MeshBasicNodeMaterial({ fog: false });
      material.name = 'keep_accentLamp';
      // Raised hazard lights share the foreground cut of the rail carrying them.
      // Ground flares stay below the mask's support band.
      if (lamps.some(a => a.kind === 'hazard')) material.maskNode = seeThroughKeep();
      this.lamps = build(lamps, material);
      const lanterns = lamps.filter(a => a.kind === 'storm-lantern');
      if (lanterns.length) {
        // Fuel base, cap, four cage rails and raised carrying handle surround (rather than hide) the glass.
        const frame: [number, number, number, number, number, number][] = [
          [0, -0.2, 0, 0.34, 0.07, 0.34],
          [0, 0.2, 0, 0.32, 0.08, 0.32],
          ...[-0.14, 0.14].flatMap(x =>
            [-0.14, 0.14].map(z => [x, 0, z, 0.035, 0.36, 0.035] as [number, number, number, number, number, number]),
          ),
          [-0.12, 0.31, 0, 0.03, 0.18, 0.03],
          [0.12, 0.31, 0, 0.03, 0.18, 0.03],
          [0, 0.4, 0, 0.27, 0.03, 0.03],
        ];
        const mesh = new InstancedMesh(geometry, material, lanterns.length * frame.length);
        lanterns.forEach((a, i) =>
          frame.forEach(([x, y, z, w, h, d], j) => {
            const c = Math.cos(a.yaw),
              s = Math.sin(a.yaw),
              index = i * frame.length + j;
            mesh.setMatrixAt(
              index,
              matrix.compose(
                new Vector3(a.x + x * c + z * s, a.y + y, a.z - x * s + z * c),
                q.setFromAxisAngle(up, a.yaw),
                new Vector3(w, h, d),
              ),
            );
            mesh.setColorAt(index, this.color.set('#71553d').multiplyScalar(1.4));
          }),
        );
        mesh.computeBoundingSphere();
        mesh.castShadow = mesh.receiveShadow = false;
        this.add(mesh);
        this.lanternFrame = mesh;
      }
      lamps.forEach((accent, index) => {
        if (accent.flicker || accent.strobe) this.animated.push({ index, accent });
      });
    }
  }
  /** Puts a lamp out and away when what it stood on is gone, or back at a checkpoint. */
  stand(accent: Accent, standing: boolean): void {
    const put = (mesh: InstancedMesh | undefined, kinds: (a: Accent) => boolean) => {
      const all = this.set.points.filter(kinds),
        at = all.indexOf(accent);
      if (!mesh || at < 0) return;
      const parts = mesh.count / all.length;
      const kept = (mesh.userData.standing ??= mesh.instanceMatrix.array.slice()) as Float32Array;
      const from = at * parts * 16,
        to = from + parts * 16;
      if (standing) mesh.instanceMatrix.array.set(kept.subarray(from, to), from);
      else mesh.instanceMatrix.array.fill(0, from, to);
      mesh.instanceMatrix.needsUpdate = true;
    };
    put(this.lamps, a => a.kind !== 'stud');
    put(this.lanternFrame, a => a.kind === 'storm-lantern');
    const pool = pools.get(accent);
    if (pool) pool.on = standing;
  }
  /** Pulse the self-lit lamps in step with their light-field pools (`time` = sim seconds, as LightField). */
  update(time: number): void {
    if (!this.lamps || !this.animated.length) return;
    for (const { index, accent } of this.animated)
      this.lamps.setColorAt(index, this.color.set(accent.color).multiplyScalar(accent.glow * accentPulse(accent, time)));
    this.lamps.instanceColor!.needsUpdate = true;
  }
  snapshot() {
    return { studs: this.studs?.count ?? 0, lamps: this.lamps?.count ?? 0, fires: this.set.fires.length };
  }
  dispose(): void {
    for (const mesh of [this.studs, this.lamps]) if (mesh) (mesh.material as MeshBasicNodeMaterial).dispose();
    for (const mesh of [this.studs, this.lamps, this.lanternFrame]) mesh?.dispose();
    (this.studs ?? this.lamps)?.geometry.dispose();
    this.clear();
  }
}
