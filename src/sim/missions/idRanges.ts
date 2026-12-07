/** Stable blocker and event ID allocations. Keep existing numeric bases for save and event compatibility. */
export const blockerIds = {
  l1FireShutter: 900_001,
  l2NavTruck: 900_201,
  l2Walls: 900_300,
  l3Gates: 900_400,
  sharedSpectacle: 900_450,
  l4NavConvoy: 900_500,
  l4NavGate: 900_520,
  l5Exit: 900_600,
  l7NavBus: 900_700,
  infectedOnlyWalls: 910_300,
} as const;

export const gunfireEventBases = {
  l3Squad: 300_000,
  l4War: 400_000,
  l5Aftermath: 500_000,
  l6Subway: 500_000,
} as const;

/** Allocated ranges per campaign level; L3 and L4 never load together and intentionally share the spectacle ID. */
export const levelBlockerRanges = {
  L1: [[blockerIds.l1FireShutter, blockerIds.l1FireShutter]],
  L2: [[blockerIds.l2NavTruck, blockerIds.l2NavTruck], [blockerIds.l2Walls, 900_399]],
  L3: [[blockerIds.l3Gates, 900_449], [blockerIds.sharedSpectacle, blockerIds.sharedSpectacle]],
  L4: [[blockerIds.sharedSpectacle, blockerIds.sharedSpectacle], [blockerIds.l4NavConvoy, 900_519], [blockerIds.l4NavGate, 900_599]],
  L5: [[blockerIds.l5Exit, blockerIds.l5Exit]],
  L6: [],
  L7: [[blockerIds.l7NavBus, blockerIds.l7NavBus]],
  L8: [],
  L9: [],
  L10: [],
} as const satisfies Record<string, readonly (readonly [number, number])[]>;

export const sharedBlockerRanges = [[blockerIds.infectedOnlyWalls, 910_399]] as const;

export const levelGunfireBases = {
  L3: [gunfireEventBases.l3Squad],
  L4: [gunfireEventBases.l4War],
  L5: [gunfireEventBases.l5Aftermath],
  L6: [gunfireEventBases.l6Subway],
} as const;
