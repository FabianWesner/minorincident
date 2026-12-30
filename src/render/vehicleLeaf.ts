import type { Object3D } from 'three';
import { vehicleDoorId, vehicleDoors, vehicleDoorTicks, vehicleLeaves } from '../data/vehicleDoors';
import type { SimWorld } from '../sim/root/SimWorld';

/** Ticks a door stays open after the last one: the next comes right behind him. */
const linger = 90;
/** How far the door of a vehicle is open, whichever of its models is drawn. */
export type LeafState = { at: number; k: number; used: number };

/** The door leaves of a vehicle that is only part of a story, open while people get in or out (src/data/vehicleDoors.ts). */
export class VehicleLeaves {
  private readonly nodes = new Map<string, { node: Object3D; x: number; z: number }[]>();
  constructor(
    model: Object3D,
    private readonly asset: string,
  ) {
    const names = new Set(vehicleDoors[asset].leaves!.map(l => l.node));
    model.traverse(node => {
      const name = node.userData.door as string | undefined;
      if (!name || !names.has(name)) return;
      if (!this.nodes.has(name)) this.nodes.set(name, []);
      this.nodes.get(name)!.push({ node, x: node.position.x, z: node.position.z });
    });
  }
  pose(world: SimWorld, id: number, alpha: number, states: Map<number, LeafState>): void {
    if (!this.nodes.size) return;
    for (const { node, yaw, x, z } of vehicleLeaves(this.asset, doorOpening(world, id, alpha, states)))
      for (const leaf of this.nodes.get(node) ?? []) {
        leaf.node.rotation.y = yaw;
        leaf.node.position.x = leaf.x + x;
        leaf.node.position.z = leaf.z + z;
      }
  }
}
/** How far the door of vehicle `id` is open now, 0 to 1: while people get in or out and a while longer. */
export function doorOpening(world: SimWorld, id: number, alpha: number, states: Map<number, LeafState>): number {
  const now = world.tick + alpha,
    busy = used(world, id);
  let s = states.get(id);
  if (!s || now < s.at) states.set(id, (s = { at: now, k: busy ? 1 : 0, used: -Infinity }));
  if (busy) s.used = now;
  const step = (now - s.at) / vehicleDoorTicks;
  s.at = now;
  s.k = Math.max(0, Math.min(1, s.k + (now - s.used < linger ? step : -step)));
  return s.k * s.k * (3 - 2 * s.k);
}
/** Somebody of a story climbs in or out through the door of vehicle `id` (its own passengers have their own clock). */
export function holdCrewDoor(world: SimWorld, id: number, record: { doorHeldAt: number }, alpha: number): boolean {
  const e = world.entities.get(id);
  if (!e || !vehicleDoors[e.archetype] || !used(world, id)) return false;
  record.doorHeldAt = world.tick + alpha - 1;
  return true;
}
function used(world: SimWorld, id: number): boolean {
  if (world.doors.opened.has(vehicleDoorId(id))) return true;
  if (world.entities.get(id)?.vehicle?.passengers?.some(p => p.phase !== 'seated')) return true;
  for (const e of world.entities.iterate()) if (e.passengerOf === id && !e.hidden && e.health.current > 0) return true;
  return false;
}
