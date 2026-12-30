import type { Object3D } from 'three';
import { vehicleDoorId, vehicleDoors } from '../data/vehicleDoors';
import type { SimWorld } from '../sim/root/SimWorld';

/** How many ticks the door of a vehicle takes. */
const swing = 24;

/** The door of a story's vehicle: open while people get in or out (src/data/vehicleDoors.ts). */
export class VehicleLeaf {
  private readonly nodes: { node: Object3D; closed: number }[] = [];
  private open = 0;
  private at = -1;
  constructor(
    model: Object3D,
    asset: string,
    private readonly door = vehicleDoors[asset]?.leaf,
  ) {
    if (door)
      model.traverse(node => void (node.userData.door === door.node && this.nodes.push({ node, closed: node.rotation[door.axis] })));
  }
  pose(world: SimWorld, id: number, alpha: number): void {
    if (!this.door || !this.nodes.length) return;
    const now = world.tick + alpha,
      step = this.at < 0 || now < this.at ? 1 : (now - this.at) / swing;
    this.at = now;
    const to = used(world, id) ? 1 : 0;
    this.open += Math.max(-step, Math.min(step, to - this.open));
    const k = this.open * this.open * (3 - 2 * this.open);
    for (const { node, closed } of this.nodes) node.rotation[this.door.axis] = closed + this.door.open * k;
  }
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
  for (const e of world.entities.iterate()) if (e.passengerOf === id && !e.hidden && e.health.current > 0) return true;
  return false;
}
