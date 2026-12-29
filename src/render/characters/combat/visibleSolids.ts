import { worldAssets } from '../../../content/assets/worldDefinitions';
import { vehicleDef } from '../../../data/vehicles';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { SolidBox } from '../../../sim/world/SolidGeometry';
import type { EntitySnapshot } from '../../../sim/world/types';

type Visit = (box: Readonly<SolidBox>, id: number | string) => void;

/**
 * The solids a fallen body must not lie inside, as large as they look. The driving hull is only a belt at chassis height
 * and props can have a smaller physics proxy too (e.g. the generator trailer): both oriented boxes are visited.
 */
export function visitVisibleSolids(sim: SimWorld, at: { x: number; y: number; z: number }, radius: number, actor: EntitySnapshot, visit: Visit): void {
  sim.solids.visitSolids(at, radius, actor, (box: Readonly<SolidBox> & { entityId?: number }, id) => {
    visit(box, id);
    const owner = typeof id === 'number' ? id : box.entityId;
    if (owner === undefined) return;
    const entity = sim.entities.get(owner);
    if (!entity) return;
    const vehicle = entity.vehicle && vehicleDef(entity.archetype);
    const size = worldAssets[vehicle?.asset ?? entity.archetype]?.dimensions;
    if (!size) return;
    const t = entity.transform;
    const prop = entity.kind === 'physics-prop' && sim.systems.props?.items.find(p => p.entityId === owner);
    const q = prop && prop.pose.q;
    const yaw = q ? Math.atan2(2 * (q[0] * q[2] + q[1] * q[3]), 1 - 2 * (q[1] ** 2 + q[2] ** 2)) : t.yaw;
    const floor = prop ? t.y : t.y - (vehicle ? vehicle.suspension + vehicle.wheelRadius + 0.15 : entity.traffic ? 0.5 : 0.7);
    visit({ x: t.x, y: floor + size.y / 2, z: t.z, yaw, halfX: size.x / 2, halfY: size.y / 2, halfZ: size.z / 2 }, id);
  });
}
