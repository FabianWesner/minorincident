/** Shot coordinates are in metres relative to the stage. */
export type Item = [string, number, number, number?, number?];
/** [infected look, cured person, x, z, yaw]. The dust wall turns the first into the second. */
type Figure = [string, string, number, number, number?];
type Ground = { token: 'grass' | 'asphalt' | 'sidewalk'; x: number; z: number; w: number; d: number }[];
export interface ShotDef {
  ground: 'grass' | 'asphalt' | 'sidewalk';
  patches?: Ground;
  water?: [number, number, number, number];
  items: Item[];
  figures: Figure[];
  /** Camera start/end and look target, metres in shot space. */
  from: [number, number, number];
  to: [number, number, number];
  look: [number, number, number];
}
const row = (id: string, x0: number, z0: number, dx: number, dz: number, n: number, yaw = 0, scale = 1): Item[] =>
  Array.from({ length: n }, (_, i) => [id, x0 + dx * i, z0 + dz * i, yaw, scale]);
/** Places of the journey, rebuilt from the levels' own district assets at full scale. */
export const shots: ShotDef[] = [
  {
    // L10 farms: corn and the burned farm.
    ground: 'grass',
    patches: [{ token: 'sidewalk', x: 0, z: 4, w: 200, d: 5 }],
    items: [
      ...row('veg.corn-block', -34, -12, 11, 0, 4),
      ...row('veg.corn-block', -34, -23, 11, 0, 4),
      ['veg.corn-block', 16, -14],
      ['veg.corn-block', 27, -14],
      ['bld.farm-barn-ruin', 16, -30, 0.3],
      ['bld.farm-house-ruin', -20, -38, -0.2],
      ['prop.farm-tractor', 10, -4, 1.1],
      ['prop.farm-scarecrow', -6, -5],
      ['prop.leadwood', 24, -6],
      ['prop.leadwood', -30, -2, 1],
      ...row('prop.scallop-picket', -22, 1.2, 2.7, 0, 6, Math.PI / 2),
    ],
    figures: [
      ['inf.common-worker', 'npc.civilian-man-a', -8, 8],
      ['inf.suburban-mom', 'npc.civilian-woman-a', -3, 11],
      ['inf.bbq-dad', 'npc.civilian-man-b', 2, 7],
      ['inf.jogger', 'npc.civilian-woman-b', 6, 10],
      ['inf.construction-worker', 'npc.civilian-elderly', 10, 6],
      ['inf.cashier', 'npc.civilian-man-a', -12, 12],
    ],
    // Come down to the people in the near row as the wave reaches them.
    from: [11, 5.6, 26],
    to: [5, 3.8, 20.5],
    look: [0, 1.3, 8.5],
  },
  {
    // The bridge wreck in the river.
    ground: 'grass',
    water: [-72, -31, 72, -15],
    patches: [{ token: 'asphalt', x: 0, z: 0, w: 12.9, d: 144 }],
    items: [
      ['kit.sheared-abutments', 0, -23, Math.PI / 2],
      ['veh.convoy-carrier.wrecked', -9, -4, 1.2],
      ['veh.convoy-hauler.wrecked', 11, -5, -0.4],
      ...row('prop.cast-barrier', -6, -9, 3.2, 0, 4),
      ['prop.street-plane', -24, -4],
      ['prop.street-plane', 26, 0],
      ['prop.dogwood', 18, 6],
      ['prop.dogwood', -18, 7],
    ],
    figures: [
      ['inf.riot-cop', 'npc.national-guard', -6, 6],
      ['inf.common-worker', 'npc.civilian-man-b', -1, 9],
      ['inf.nurse', 'npc.paramedic', 4, 7],
      ['inf.riot-cop', 'npc.national-guard', 8, 10],
      ['inf.college-student', 'npc.civilian-woman-a', 1, 13],
      ['inf.sprinter', 'npc.civilian-man-a', -10, 11],
    ],
    from: [22, 11, 32],
    to: [14, 9, 29],
    look: [0, 1, -6],
  },
  {
    // L8: the zoo, its empty enclosures and Nadia's cap on the fence.
    ground: 'grass',
    patches: [
      { token: 'sidewalk', x: 0, z: -2, w: 14, d: 60 },
      { token: 'sidewalk', x: 0, z: -11, w: 60, d: 6 },
    ],
    items: [
      ['bld.zoo-gate', 0, -20],
      ['bld.reptile-house', 22, -24, -0.4],
      ...row('prop.queue-rail', -26, -4, 2.4, 0, 8),
      ...row('prop.queue-rail', 7, -4, 2.4, 0, 8),
      ['prop.street-plane', -20, -18],
      ['prop.street-plane', -12, 6],
      ['prop.orchard-cherry', 16, 6],
      ['prop.petunia-bed', -8, -14],
      ['prop.petunia-bed', 8, -14],
      ['prop.slatted-seat', 12, -8, Math.PI],
      ['prop.juice-cart', -14, -9, 0.6],
      ['prop.flamingo', 20, -6],
    ],
    figures: [
      ['inf.common-worker', 'npc.civilian-man-a', -5, 4],
      ['inf.suburban-mom', 'npc.civilian-woman-b', 0, 7],
      ['inf.teen-skater', 'npc.civilian-kid', 4, 5],
      ['inf.nurse', 'npc.paramedic', 8, 9],
      ['inf.jogger', 'npc.civilian-woman-a', -9, 9],
      ['inf.baseball-cap', 'npc.civilian-man-b', 2, 12],
    ],
    from: [20, 9, 30],
    to: [13, 7.5, 26],
    look: [-2, 1.5, -4],
  },
  {
    // L7: the city skyline and the metro.
    ground: 'sidewalk',
    patches: [{ token: 'asphalt', x: 0, z: 0, w: 200, d: 11 }],
    items: [
      ['bld.redstone-walkup', -22, -20],
      ['bld.apartment-block-b', -6, -24],
      ['bld.arcade-shops', 12, -22, Math.PI / 2],
      ['bld.mercantile', 28, -20],
      ['bld.redstone-walkup', 40, -26, 0.1],
      ['bld.station-steps', -2, -10],
      ...row('prop.park-lantern', -24, -6.5, 12, 0, 6),
      ['veh.patrol', -12, 1, 0.2],
      ['veh.touring.burned', 8, -2, -0.3],
      ['veh.school-coach.wrecked', 22, 2, 0.1],
      ['prop.street-plane', -32, 8],
      ['prop.refuse', 4, -7],
    ],
    figures: [
      ['inf.common-worker', 'npc.civilian-man-a', -6, 3],
      ['inf.college-student', 'npc.civilian-woman-a', -1, 6],
      ['inf.riot-cop', 'npc.police-officer', 4, 4],
      ['inf.delivery-driver', 'npc.civilian-man-b', 8, 8],
      ['inf.cashier', 'npc.civilian-woman-b', -10, 8],
      ['inf.skater', 'npc.civilian-kid', 1, 10],
    ],
    from: [22, 12, 30],
    to: [15, 9, 27],
    look: [0, 3, -6],
  },
  {
    // L1: the Medical Annex, where it began.
    ground: 'grass',
    patches: [
      { token: 'asphalt', x: 0, z: 2, w: 200, d: 8 },
      { token: 'sidewalk', x: 0, z: -6, w: 200, d: 4 },
    ],
    items: [
      ['bld.clinic-annex', -4, -16],
      ['bld.courier-depot', 14, -14],
      ['bld.craftsman', -22, -16],
      ['veh.parcel-lorry', 8, 1, 0],
      ['veh.rescue-unit', -12, 3, 0.1],
      ['veh.courier-van', 22, 3],
      ...row('prop.privet', -16, -7.5, 2.6, 0, 4),
      ['prop.street-plane', 4, -8],
      ['prop.park-lantern', -2, -4.5],
      ['prop.parcel-post', 12, -5.5],
    ],
    figures: [
      ['inf.nurse', 'npc.paramedic', -6, 7],
      ['inf.common-worker', 'npc.lab-tech-a', -1, 9],
      ['inf.delivery-driver', 'npc.depot-clerk', 4, 7],
      ['inf.suburban-mom', 'npc.civilian-woman-a', 8, 10],
      ['inf.bathrobe-neighbor', 'npc.civilian-elderly', -10, 10],
      ['inf.jogger', 'npc.civilian-man-a', 1, 13],
    ],
    from: [22, 9, 30],
    to: [14, 7.5, 27],
    look: [0, 2, -4],
  },
  {
    // Survivors: the army trucks north of the river (built only when someone is there to step down).
    ground: 'grass',
    patches: [{ token: 'asphalt', x: 0, z: -2, w: 200, d: 8 }],
    items: [
      ['veh.convoy-hauler', -8, -3],
      ['veh.convoy-hauler', 9, -4, -0.1],
      ['prop.street-plane', -22, -14],
      ['prop.street-plane', 20, -14],
      ['prop.dogwood', 2, -10],
    ],
    figures: [
      ['', 'npc.national-guard', -12, 3],
      ['', 'npc.national-guard', 14, 2],
    ],
    from: [12, 5, 18],
    to: [9, 4.5, 16],
    look: [0, 1.4, 1],
  },
  {
    // The hangar doors open: Voss and Ruiz help Sam (or Reyes) outside.
    ground: 'sidewalk',
    patches: [{ token: 'grass', x: 0, z: 30, w: 200, d: 30 }],
    items: [
      // The clinic entrance lies on local +X. Put the actors just beyond its canopy.
      ['bld.cure-lab-main', 0, -24.4, -Math.PI / 2],
      ...row('prop.caged-beacon', -3.4, -8.7, 6.8, 0, 2),
      ...row('prop.petunia-bed', -7, -9, 2, 0, 2),
      ...row('prop.petunia-bed', 5, -9, 2, 0, 2),
      ['bld.cure-motor-shelter', 22, -20, -Math.PI / 2],
      ['prop.cure-generator', 16, -4],
      ['prop.caged-beacon', -10, -3],
      ['prop.cure-iso-tent', -18, -8, 0.3],
      ['veh.convoy-hauler', 20, 6, -0.6],
    ],
    figures: [],
    from: [10, 4.7, 16],
    to: [6, 3.2, 12],
    look: [0, 1.4, -3],
  },
  {
    // Town: people come out of houses and basements, blinking at the sun.
    ground: 'grass',
    patches: [
      { token: 'asphalt', x: 0, z: 1, w: 200, d: 7 },
      { token: 'sidewalk', x: 0, z: -4.5, w: 200, d: 3 },
    ],
    items: [
      ['bld.courier-depot', -14, -12],
      ['bld.craftsman', 2, -14],
      ['bld.saltbox', 16, -14],
      ['bld.veranda', 30, -15],
      ['bld.dutch-colonial', -28, -14],
      ...row('prop.scallop-picket', -6, -6.8, 2.7, 0, 5, Math.PI / 2),
      ['prop.street-plane', 9, -7],
      ['prop.street-plane', -21, -7],
      ['veh.taxi', 22, 1, 0],
      ['prop.parcel-post', -3, -5.5],
      ...row('prop.petunia-bed', -3, -7, 2.7, 0, 3),
      ...row('prop.park-lantern', -10, -5, 16, 0, 3),
      ...row('prop.orchard-cherry', -18, -22, 8, 0, 6),
    ],
    figures: [],
    from: [12, 4.8, 18],
    to: [6, 3.5, 14],
    look: [0, 1.6, -2],
  },
];
