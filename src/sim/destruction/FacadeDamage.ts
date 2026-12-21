import { breakableShells } from '../../data/destruction';
import { staticCollision } from '../../content/assets/staticCollision';
import { worldAssets } from '../../content/assets/worldDefinitions';
import type { Aabb, Placement } from '../../content/districts/types';
import { resolvePosition } from '../../content/districts/validate';
import { dCos, dSin } from '../../core/deterministicMath';
import { actionTraits } from '../../data/actions/catalog';
import zones from '../../data/destructionParts.json' with { type: 'json' };
import type { SceneryRay } from '../combat/SceneryHits';
import type { PropPose } from '../interact/PropSystem';
import type { SimWorld } from '../root/SimWorld';
import { rayBox, rotate } from './Destruction';

type Role = 'facade' | 'shed' | 'wreck' | 'fixture';
type XYZ = Aabb['min'];
interface Target {
  id: string;
  home: PropPose;
  prop?: { pose: PropPose };
  placement: Placement;
  role: Role;
  boxes: Aabb[];
  reach: number;
}
export interface Fracture {
  at: XYZ;
  normal: XYZ;
  kind: 'glass' | 'door' | 'patch' | 'breach';
  bounds: Aabb;
  remaining: number;
}
export interface FacadeState {
  id: string;
  role: Role;
  cuts: Fracture[];
  blasts: number;
  revision: number;
  collapsed: boolean;
}

// Static scenery has no authority to open a route. Existing authored owners, including
// scripted boss targets, retain exclusive control of their model and physics.
export function breakableRole(p: Placement): Role | undefined {
  if (p.destruction || p.fixed || p.navBlocker || p.highOnly) return;
  const id = p.assetId;
  if (breakableShells[id]) return breakableShells[id];
  if (/wreck|abandoned-sedan/.test(id) || (id.startsWith('veh.') && p.decay === 'wrecked')) return 'wreck';
  if (
    id.startsWith('prop.') &&
    /bench|chairs?|table|crates?|bin|dumpster|lamp|street-sign|stall|cart|flower-|planter|vending|mailbox|bike-rack|billboard|laundry-line|light-tower/.test(
      id,
    )
  )
    return 'fixture';
}

function fracture(target: Target, point: XYZ, normal: XYZ, blast: boolean): Fracture {
  const part = zones[target.placement.assetId as keyof typeof zones]?.find(
    p => (p.role === 'glass' || p.role === 'door') && p.min.every((v, i) => point[i] >= v - 0.18 && point[i] <= p.max[i] + 0.18),
  );
  const axis = normal[0] ? 0 : 2;
  const width = blast ? 1.65 : target.role === 'fixture' ? 0.32 : 0.44;
  const half = [width, blast ? 1.52 : 0.42, width];
  half[axis] = blast ? 2.3 : 0.77;
  const bounds =
    part && !blast
      ? { min: part.min.map(v => v - 0.08) as XYZ, max: part.max.map(v => v + 0.08) as XYZ }
      : { min: point.map((v, i) => v - half[i]) as XYZ, max: point.map((v, i) => v + half[i]) as XYZ };
  bounds.min[1] = Math.max(0.16, bounds.min[1]);
  const kind = blast ? 'breach' : part?.role === 'glass' ? 'glass' : part?.role === 'door' ? 'door' : 'patch';
  return {
    at: point,
    normal,
    kind,
    bounds,
    remaining: blast ? 0 : kind === 'glass' ? 2 : kind === 'door' || target.role === 'fixture' ? 4 : 7,
  };
}

/** Sparse damage in prototype coordinates. Only the simulator chooses pieces.
 * No blockers, impulses, particles or actor damage are owned by this layer. */
export class FacadeDamage {
  private targets?: Target[];
  readonly states = new Map<string, FacadeState>();
  revision = 0;
  constructor(private readonly world: SimWorld) {}
  private build(): Target[] {
    const targets: Target[] = [];
    const props = new Map(this.world.systems.props?.items.map(p => [p.id, p]));
    for (const d of this.world.systems.districts?.districts ?? []) {
      const protectedPoints = [...d.gameplay.objectives, ...d.gameplay.interactables].map(o => resolvePosition(o.position, d.layout));
      for (const p of d.decay.placements) {
        const role = breakableRole(p);
        if (!role) continue;
        const { min, max } = p.visualAabb;
        if (protectedPoints.some(([x, z]) => x >= min[0] - 0.3 && x <= max[0] + 0.3 && z >= min[2] - 0.3 && z <= max[2] + 0.3)) continue;
        const size = worldAssets[p.assetId].dimensions;
        const boxes = staticCollision[p.assetId]?.boxes ?? [{ min: [-size.x / 2, 0, -size.z / 2], max: [size.x / 2, size.y, size.z / 2] }];
        targets.push({
          id: d.id + '/' + p.id,
          placement: p,
          role,
          boxes,
          prop: props.get(d.id + '/' + p.id),
          reach: Math.max(size.x, size.y, size.z) * Math.max(...p.scale.map(Math.abs)),
          home: {
            p: [p.position[0] + d.origin[0], p.position[1], p.position[2] + d.origin[1]],
            q: [0, dSin(p.yaw / 2), 0, dCos(p.yaw / 2)],
          },
        });
      }
    }
    return targets;
  }
  strike(ray: SceneryRay, energy = 0): void {
    if (!this.world.systems.districts || (ray.blast && !energy)) return;
    const def = actionTraits(ray.action);
    if (!energy && (!def || def.rocket)) return;
    const targets = (this.targets ??= this.build());
    let nearest = ray.range;
    let hit: { target: Target; at: XYZ; normal: XYZ } | undefined;
    for (const target of targets) {
      const pose = target.prop?.pose ?? target.home;
      const dx = ray.origin.x - pose.p[0],
        dz = ray.origin.z - pose.p[2];
      if (dx * dx + dz * dz > (target.reach + (energy ? ray.blast : nearest)) ** 2) continue;
      const q = pose.q,
        inv = [-q[0], -q[1], -q[2], q[3]],
        scale = target.placement.scale;
      const at = rotate([dx, ray.origin.y - pose.p[1], dz], inv).map((v, i) => v / scale[i]);
      if (energy) {
        this.blast(target, at, scale, ray.blast, energy);
        continue;
      }
      const way = rotate([ray.direction.x, ray.direction.y, ray.direction.z], inv).map((v, i) => v / scale[i]);
      for (const box of target.boxes) {
        const entry = rayBox(at, way, box, nearest);
        if (!entry || entry.distance <= 0 || entry.normal[1]) continue;
        nearest = entry.distance;
        hit = { target, at: at.map((v, i) => v + way[i] * nearest) as XYZ, normal: entry.normal };
      }
    }
    if (!hit || !def) return;
    const state = this.state(hit.target);
    if (state.collapsed) return;
    let cut = state.cuts.find(c => c.bounds.min.every((v, i) => hit!.at[i] >= v - 0.03 && hit!.at[i] <= c.bounds.max[i] + 0.03));
    if (!cut) {
      if (state.cuts.length >= 8) return;
      cut = fracture(hit.target, hit.at, hit.normal, false);
      state.cuts.push(cut);
    }
    if (cut.remaining <= 0) return;
    const strength = def.view?.dismember === 'blade' ? 2.5 : def.category === 'melee' ? 0.45 : 1;
    cut.remaining = Math.max(0, cut.remaining - strength);
    if (!cut.remaining) {
      // A severed lamp or sign cannot leave its crown hanging in midair.
      const size = worldAssets[hit.target.placement.assetId].dimensions;
      if (state.role === 'fixture' && size.y > 2 * Math.max(size.x, size.z)) state.collapsed = true;
      state.revision++;
      this.revision++;
    }
  }
  private state(target: Target): FacadeState {
    let state = this.states.get(target.id);
    if (!state) {
      state = { id: target.id, role: target.role, cuts: [], blasts: 0, revision: 0, collapsed: false };
      this.states.set(target.id, state);
    }
    return state;
  }
  private blast(target: Target, at: number[], scale: XYZ, radius: number, energy: number): void {
    let distance = radius * radius,
      closest: XYZ | undefined;
    for (const box of target.boxes) {
      if (box.max[1] < 0.46) continue;
      const point = at.map((v, i) => Math.min(box.max[i], Math.max(box.min[i], v))) as XYZ;
      const d = point.reduce((sum, v, i) => sum + ((v - at[i]) * scale[i]) ** 2, 0);
      if (d < distance) {
        distance = d;
        closest = point;
      }
    }
    if (!closest || energy * (1 - Math.sqrt(distance) / radius) < (target.role === 'facade' ? 65 : 32)) return;
    const state = this.state(target);
    if (state.collapsed) return;
    const normal: XYZ = [0, 0, 0];
    const axis = Math.abs(at[0] - closest[0]) > Math.abs(at[2] - closest[2]) ? 0 : 2;
    normal[axis] = Math.sign(at[axis] - closest[axis]) || Math.sign(at[axis]) || 1;
    closest[1] = Math.max(1.2, closest[1]);
    state.cuts.push(fracture(target, closest, normal, true));
    state.blasts++;
    state.collapsed = state.blasts >= (state.role === 'facade' ? 3 : 1);
    state.revision++;
    this.revision++;
  }
  snapshot() {
    return structuredClone([...this.states.values()]);
  }
  restore(saved: unknown): void {
    this.targets = undefined;
    this.states.clear();
    for (const s of structuredClone(saved as FacadeState[])) this.states.set(s.id, s);
    this.revision++;
  }
}
