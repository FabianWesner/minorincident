/** The rescue's board-up rails, resolved from authored building anchors: the Alvarez safe-house window and the gym door. */
import type { DistrictId } from '../../content/districts/types';
import type { DistrictWorld } from '../../sim/world/DistrictWorld';
import type { BarricadeSlot } from '../../sim/interact/Barricades';

const rails: { district: DistrictId; id: string; anchor: string; group: string; width: number; boardUp?: boolean }[] = [
  { district: 'D-RES', id: 'alvarez-window', anchor: 'safe-house-door', group: 'alvarez', width: 1.4, boardUp: true },
  { district: 'D-SCHOOL', id: 'gym-door', anchor: 'gym-door', group: 'gym', width: 2 },
];

export function l2BarricadeSlots(world: DistrictWorld): BarricadeSlot[] {
  return rails.flatMap(rail => {
    const d = world.districts.find(d => d.id === rail.district && d.layout.anchors[rail.anchor]);
    if (!d) return [];
    const p = d.layout.anchors[rail.anchor].position,
      x = p[0] + d.origin[0],
      z = p[2] + d.origin[1];
    return [
      {
        id: rail.id,
        groupId: rail.group,
        a: { x: x - rail.width / 2, z },
        b: { x: x + rail.width / 2, z },
        height: 1,
        boardUp: rail.boardUp,
        inward: { x: 0, z: 1 },
      },
    ];
  });
}
