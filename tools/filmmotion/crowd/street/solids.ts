// The game's walls, cars and props for whoever falls: the solver then keeps the body out of them and leans it against them, in the place where the game has it.
import { visitVisibleSolids } from '../../../../src/render/characters/combat/visibleSolids';
import { visitDrawnPieces } from '../../../../src/render/characters/combat/drawnPieces';
import type { SolidBox } from '../../../../src/sim/world/SolidGeometry';
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../../src/sim/world/types';
import type { Box, World } from '../../core/world';

/** Metres around the place of a fall: two heights of a body. */
const around = 4;
type Fallen = { e: EntitySnapshot; x: number; z: number; down: boolean; d: { figure: { mode: string } } };
export class Solids {
  /** Chosen once when somebody falls and the same until he stands: a box that came later would throw him out, one that went would drop him. */
  private readonly near = new WeakMap<EntitySnapshot, { x: number; z: number; boxes: Box[] }>();
  constructor(private readonly world: SimWorld, private readonly ground: World) {}
  /** For the tick of one figure: in before it, out after it. */
  readonly put = (o: Fallen, on: boolean) => {
    if (!on) return this.ground.boxes.length ? this.ground.clear() : undefined;
    const { mode } = o.d.figure;
    if (mode === 'up' || mode === 'crawl') return void this.near.delete(o.e);
    let n = this.near.get(o.e);
    // Carried on by a blast or dragged away he comes to other walls.
    if (!n || Math.hypot(o.x - n.x, o.z - n.z) > around / 2) this.near.set(o.e, (n = { x: o.x, z: o.z, boxes: this.found(o) }));
    for (const b of n.boxes) this.ground.add(b);
  };
  private found({ e, x, z }: Fallen) {
    const boxes: Box[] = [], low = this.ground.land(x, z);
    const add = (b: Readonly<SolidBox>) => {
      const yaw = b.yaw ?? 0, c = Math.cos(yaw), s = Math.sin(yaw), dx = x - b.x, dz = z - b.z;
      // Ignore a box enclosing the root, which would eject the body. Keep walls
      // even a few centimetres outside it so a fall cannot pass through them.
      const inside = Math.abs(dx * c - dz * s) < b.halfX && Math.abs(dx * s + dz * c) < b.halfZ;
      if (inside || b.y + b.halfY < low + 0.06) return;
      boxes.push({ x: b.x, y: b.y, z: b.z, hx: b.halfX, hy: b.halfY, hz: b.halfZ, yaw });
    };
    visitVisibleSolids(this.world, { x, y: low + 0.7, z }, around, e, add);
    visitDrawnPieces(this.world, { x, z }, around, add);
    return boxes;
  }
}
