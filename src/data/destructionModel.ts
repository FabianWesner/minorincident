import semantic from './destructionParts.json';
import { worldAssets } from '../assets/worldDefinitions';
import { staticCollision } from '../assets/staticCollision';
import type { Aabb, Placement } from '../content/districts/types';
import type { DestructionMaterial } from './destruction';
export type DestructionClass =
  | 'timber'
  | 'masonry'
  | 'concrete'
  | 'vehicle'
  | 'wood-prop'
  | 'metal-prop'
  | 'pillar'
  | 'machinery'
  | 'fuel-tank';
export interface DestructionPolicy {
  class: DestructionClass;
  indestructible?: boolean;
  /** Protected until a scripted boss impact; destruction owns its removable collider. */ bossBreakable?: boolean;
}
export interface DestructionPart {
  id: string;
  role: 'glass' | 'door' | 'roof' | 'structure';
  material: DestructionMaterial;
  hp: number;
  bounds: Aabb;
  /** The header above an opening: it closes the opening in the 2D route grid only below 1.35 m (a standing capsule
   * passes under it); its physics and height-aware cover stay intact. */
  lintel?: boolean;
}
export const destructionClasses: Record<
  DestructionClass,
  { material: DestructionMaterial; hp: number; burnTicks: number; collapse: number; explosion?: string }
> = {
  timber: { material: 'wood', hp: 85, burnTicks: 720, collapse: 0.35 },
  masonry: { material: 'brick', hp: 140, burnTicks: 0, collapse: 0.5 },
  concrete: { material: 'concrete', hp: 260, burnTicks: 0, collapse: 0.7 },
  vehicle: { material: 'metal', hp: 90, burnTicks: 300, collapse: 0.6, explosion: 'explosion.car' },
  pillar: { material: 'concrete', hp: 260, burnTicks: 0, collapse: 1 },
  machinery: { material: 'metal', hp: 160, burnTicks: 0, collapse: 1 },
  'fuel-tank': { material: 'metal', hp: 55, burnTicks: 60, collapse: 0.25, explosion: 'explosion.car' },
  'wood-prop': { material: 'wood', hp: 45, burnTicks: 360, collapse: 1 },
  'metal-prop': { material: 'metal', hp: 100, burnTicks: 0, collapse: 1 },
};
export function contains(box: Aabb, p: readonly number[], margin = 0): boolean {
  return p.every((v, i) => v >= box.min[i] - margin && v <= box.max[i] + margin);
}
export function intersection(a: Aabb, b: Aabb): Aabb | null {
  const min = a.min.map((v, i) => Math.max(v, b.min[i])) as Aabb['min'],
    max = a.max.map((v, i) => Math.min(v, b.max[i])) as Aabb['max'];
  return min.every((v, i) => max[i] - v > 0.001) ? { min, max } : null;
}
/** Disjoint remainder, also used to partition collision exactly at door/window boundaries. */
export function subtractBox(box: Aabb, cut: Aabb): Aabb[] {
  const hit = intersection(box, cut);
  if (!hit) return [box];
  const rest: Aabb[] = [],
    core = { min: [...box.min] as Aabb['min'], max: [...box.max] as Aabb['max'] };
  for (let axis = 0; axis < 3; axis++)
    for (const side of ['min', 'max'] as const) {
      if (Math.abs(core[side][axis] - hit[side][axis]) < 0.001) continue;
      const piece = { min: [...core.min] as Aabb['min'], max: [...core.max] as Aabb['max'] };
      piece[side === 'min' ? 'max' : 'min'][axis] = hit[side][axis];
      rest.push(piece);
      core[side][axis] = hit[side][axis];
    }
  return rest;
}
export function destructionParts(p: Pick<Placement, 'assetId' | 'destruction'>): DestructionPart[] {
  const policy = p.destruction!,
    def = destructionClasses[policy.class],
    d = worldAssets[p.assetId]?.dimensions;
  if (!d) throw new Error(`Missing destruction bounds: ${p.assetId}`);
  const entries =
    (semantic as Record<string, { name: string; role: string; min: number[]; max: number[]; lintel?: boolean }[]>)[p.assetId] ?? [];
  const parts: DestructionPart[] = entries
    .slice()
    .sort((a, b) => (a.role === 'glass' ? 0 : a.role === 'door' ? 1 : 2) - (b.role === 'glass' ? 0 : b.role === 'door' ? 1 : 2))
    .map(e => ({
      id: e.name,
      role: e.role as DestructionPart['role'],
      material: e.role === 'glass' ? 'glass' : def.material,
      hp: e.role === 'glass' ? 6 : e.role === 'door' ? (policy.class === 'vehicle' ? 45 : 35) : def.hp,
      bounds: { min: e.min.map(v => v - 0.035) as Aabb['min'], max: e.max.map(v => v + 0.035) as Aabb['max'] },
      ...(e.lintel ? { lintel: true } : {}),
    }));
  if (policy.class === 'vehicle' && !parts.length) {
    // Optimized vehicle GLBs retain empty seat/door anchors; these shared zones bound the cabin and panels.
    for (const side of [-1, 1]) {
      parts.push({
        id: `glass-side-${side}`,
        role: 'glass',
        material: 'glass',
        hp: 6,
        bounds: { min: [-d.x * 0.22, d.y * 0.57, side * d.z * 0.35 - 0.12], max: [d.x * 0.23, d.y * 0.91, side * d.z * 0.35 + 0.12] },
      });
      parts.push({
        id: `glass-end-${side}`,
        role: 'glass',
        material: 'glass',
        hp: 6,
        bounds: { min: [side * d.x * 0.25 - 0.23, d.y * 0.57, -d.z * 0.35], max: [side * d.x * 0.25 + 0.23, d.y * 0.91, d.z * 0.35] },
      });
    }
    for (const side of [-1, 1])
      for (const end of [-1, 1])
        parts.push({
          id: `door-${side}-${end}`,
          role: 'door',
          material: 'metal',
          hp: 45,
          bounds: {
            min: [end * d.x * 0.12 - d.x * 0.12, d.y * 0.23, side * d.z * 0.4 - 0.15],
            max: [end * d.x * 0.12 + d.x * 0.12, d.y * 0.75, side * d.z * 0.4 + 0.15],
          },
        });
  }
  if (!parts.some(p => p.role === 'roof') && ['timber', 'masonry', 'concrete'].includes(policy.class))
    parts.push({
      id: 'roof',
      role: 'roof',
      material: def.material,
      hp: def.hp,
      bounds: { min: [-d.x, d.y * 0.65, -d.z], max: [d.x, d.y + 0.2, d.z] },
    });
  // A small fixed grid bounds both state and first-damage splitting cost. Each cell can breach independently.
  const fixture = ['pillar', 'machinery', 'fuel-tank'].includes(policy.class);
  const generatedStart = parts.length;
  const nx = fixture ? 1 : policy.class === 'vehicle' ? 3 : 4,
    nz = fixture ? 1 : policy.class === 'vehicle' ? 2 : 4;
  for (let x = 0; x < nx; x++)
    for (let z = 0; z < nz; z++)
      parts.push({
        id: `shell-${x}-${z}`,
        role: 'structure',
        material: def.material,
        hp: def.hp,
        bounds: {
          min: [-d.x / 2 + (d.x * x) / nx, -0.2, -d.z / 2 + (d.z * z) / nz],
          max: [-d.x / 2 + (d.x * (x + 1)) / nx, d.y + 0.2, -d.z / 2 + (d.z * (z + 1)) / nz],
        },
      });
  const occupied = new Set(partColliders(p.assetId, parts).map(c => c.part));
  // Authored visual wall zones can be breakable without introducing collision
  // into a deliberately walk-through ruin. Only generated empty shell cells go.
  return parts.filter((part, i) => part.role !== 'structure' || i < generatedStart || occupied.has(i));
}
export function partAt(parts: readonly DestructionPart[], point: readonly number[]): number {
  return parts.findIndex(p => contains(p.bounds, point, 0.001));
}
/** Exact owned portions of the original compound collider; ground supports remain immutable. */
export function partColliders(assetId: string, parts: readonly DestructionPart[]): { part: number; box: Aabb }[] {
  const result: { part: number; box: Aabb }[] = [];
  const sourceBoxes = staticCollision[assetId]?.boxes ?? [];
  // The rebuilt L10 farm shells are intentionally open ruins and have no
  // shared collision bake. Their authored structural part bounds are the
  // visible wall faces and doorway gaps; keep those walls in the destruction
  // blocker set instead of dropping the placement's entire collider set.
  if (!sourceBoxes.length && /^bld\.farm-(?:house|barn)-ruin$/.test(assetId)) {
    return parts.flatMap((part, index) =>
      part.role === 'structure' && part.id.startsWith('farm-') ? [{ part: index, box: part.bounds }] : [],
    );
  }
  for (const box of sourceBoxes) {
    if (box.max[1] < 0.45) continue;
    let remaining = [box];
    for (const [part, def] of parts.entries()) {
      const next: Aabb[] = [];
      for (const piece of remaining) {
        const hit = intersection(piece, def.bounds);
        if (hit) result.push({ part, box: hit });
        next.push(...subtractBox(piece, def.bounds));
      }
      remaining = next;
    }
  }
  return result;
}
