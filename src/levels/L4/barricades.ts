/** The war's breakable sandbag line: one full pallet-stack barricade per authored line segment of the Fairhaven district. */
import { worldAssets } from '../../content/assets/worldDefinitions';
import type { DistrictWorld } from '../../sim/world/DistrictWorld';
import type { BarricadeSlot } from '../../sim/interact/Barricades';
import { l4BreakableLine } from './layout';
import { l4 } from './data';

export function l4BarricadeSlots(world: DistrictWorld): BarricadeSlot[] {
  const d = world.districts.find(d => d.id === 'D-FAIR');
  if (!d) return [];
  const at = (name: string) => {
    const p = d.layout.anchors[name].position;
    return { x: p[0] + d.origin[0], z: p[2] + d.origin[1] };
  };
  // Full pallet stacks, not the 0.85 m vaulting walls: a short collider let runners traverse the visible top sacks.
  const size = worldAssets['prop.sandbag-pallet'].dimensions;
  return l4BreakableLine.map(line => ({
    id: line.id,
    groupId: 'l4-line',
    a: at(line.anchors.a),
    b: at(line.anchors.b),
    height: size.y,
    depth: size.z,
    initialHp: l4.alphas.lineHp,
    sandbag: true,
    playerBuildable: false,
  }));
}
