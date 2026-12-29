import { Vector3 } from 'three';
import { survivor } from '../../../data/survivor';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { SolidBox } from '../../../sim/world/SolidGeometry';

/** Static solids are oriented boxes. Cache their near face for the duration of a
 * single figure solve. Project from the root side even across a thin panel. */
export class StrikeContacts {
  private readonly origin = new Vector3();
  private readonly faces: { normal: Vector3; plane: number; across: number; half: number; bottom: number; top: number }[] = [];
  private count = 0;
  private courier?: EntitySnapshot;

  prepare(world: SimWorld, e: EntitySnapshot) {
    this.count = 0;
    this.origin.copy(e.transform);
    const target = world.entities.get(1);
    this.courier = target && !target.hidden && !world.debug.inspectionGhost ? target : undefined;
    world.solids?.visitSolids(e.transform, 2, e, this.add);
    return this;
  }

  private readonly add = ({ x, y, z, halfX, halfY, halfZ, yaw = 0 }: Readonly<SolidBox>) => {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const dx = this.origin.x - x,
      dz = this.origin.z - z;
    const u = c * dx - s * dz,
      v = s * dx + c * dz;
    const alongX = Math.abs(u) - halfX > Math.abs(v) - halfZ;
    const face = (this.faces[this.count] ??= { normal: new Vector3(), plane: 0, across: 0, half: 0, bottom: 0, top: 0 });
    this.count++;
    const n = face.normal;
    if (alongX) n.set(c, 0, -s).multiplyScalar(u < 0 ? -1 : 1);
    else n.set(s, 0, c).multiplyScalar(v < 0 ? -1 : 1);
    face.plane = x * n.x + z * n.z + (alongX ? halfX : halfZ);
    face.across = z * n.x - x * n.z;
    face.half = alongX ? halfZ : halfX;
    face.bottom = y - halfY;
    face.top = y + halfY;
  };

  limit(p: Vector3, margin: number) {
    let changed = false;
    const courier = this.courier?.transform;
    if (courier && Math.abs(p.y - courier.y) < 0.78 + margin) {
      const dx = this.origin.x - courier.x,
        dz = this.origin.z - courier.z;
      const length = Math.hypot(dx, dz);
      if (length > 0.001 && length < 2) {
        const x = dx / length,
          z = dz / length;
        const u = (p.x - courier.x) * x + (p.z - courier.z) * z;
        const v = (p.z - courier.z) * x - (p.x - courier.x) * z;
        const r = survivor.radius + margin;
        if (Math.abs(v) < r && u < r) {
          const push = Math.sqrt(r * r - v * v) - u;
          if (push > 0) {
            p.x += x * push;
            p.z += z * push;
            changed = true;
          }
        }
      }
    }
    for (let i = 0; i < this.count; i++) {
      const { normal, plane, half, across, bottom, top } = this.faces[i];
      if (p.y < bottom - margin || p.y > top + margin || Math.abs(p.z * normal.x - p.x * normal.z - across) > half + margin) continue;
      const gap = p.dot(normal) - plane;
      if (gap < margin) {
        p.addScaledVector(normal, margin - gap);
        changed = true;
      }
    }
    return changed;
  }
}
