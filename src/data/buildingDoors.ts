import { dCos, dSin } from '../core/deterministicMath';

/**
 * Street doors that story actors (L1 depot clerk, lab technician) walk through, in the asset's glTF frame: +X is the
 * front, +Y up, local z = -Blender y (see the asset build.py `door_main` empties). A placement maps them to the world
 * with the layout yaw (three.js rotation.y).
 */
export interface BuildingDoor {
  /** Door plane (local x of the hinge empties). */
  x: number;
  /** Aperture centre and clear width along local z. */
  z: number;
  width: number;
  /** Walking lane (local z): the aperture centre unless a leaf resting open narrows one side. */
  lane: number;
  /** Where the actor waits behind the door (local x), clear of the counter or reception desk. */
  inside: number;
  /** Front edge of the model's sidewalk dressing (local x): the actor walks straight out to it before turning, so the
   * A-frame, pots and hand truck that carry no collider stay beside the lane. */
  apron: number;
  /** Yaw offsets from the authored rest pose about the hinge's +Y. Closed defaults to zero. */
  leaves: { node: string; open: number; closed?: number }[];
  /** Story opens the door explicitly; nearby onlookers keep it open only while occupying its sweep. */
  scripted?: boolean;
  /** Only a story opens it (SimWorld.doors): whoever passes on the pavement does not. */
  onCue?: boolean;
  /** Floor behind the sill, metres over the ground. */
  sill?: number;
  /**
   * Infected can come out of this door (HouseEmergence: L1 beat-9 residents, the lab-accident staff). `floor` is the
   * porch deck and stair treads walked from the door plane outward: [until metres (local x past `x`), height], ground
   * beyond the last; empty for a door at street level.
   */
  emerge?: { floor: [number, number][] };
  /** Pending residents wait inside until the door/solid admission can be granted. */
  queuePendingResidents?: true;
}

export const buildingDoors: Record<string, BuildingDoor> = {
  // Front doors of the walk-up and of the church, set back between their posts; they open inwards, so no leaf stands in the street.
  'bld.apartment-block-a': {
    x: 4.25,
    z: 0,
    width: 1.1,
    lane: 0,
    inside: 2.35,
    apron: 5.3,
    onCue: true,
    sill: 0.27,
    leaves: [{ node: 'door_front', open: 1.6 }],
  },
  'bld.church': {
    x: 8.6,
    z: 0,
    width: 1.4,
    lane: 0,
    inside: 6.4,
    apron: 9.9,
    onCue: true,
    sill: 0.27,
    leaves: [{ node: 'door_front', open: 1.6 }],
  },
  // Shopfront door rests open at 65 degrees (hinge at Blender y 1.35, leaf tip swung out to y 0.78): the lane keeps
  // 0.4 m off the aperture centre toward the A-frame side (A-frame at Blender y -0.70, outside the lane).
  // The GLB rests 65° open: remove that rotation when closed and retain it while someone crosses.
  'bld.courier-depot': {
    x: 1.27,
    z: -0.675,
    width: 1.35,
    lane: -0.4,
    inside: 0.9,
    apron: 2.75,
    scripted: true,
    leaves: [{ node: 'door_main', closed: (-65 * Math.PI) / 180, open: 0 }],
  },
  // Double glass doors, closed at rest; both leaves swing outward (pose test: door_main -60, door_main_right +60 deg).
  // The technician waits 1.58 m behind the door (L1 lab-tech-spawn), outside the opening zone, so the doors stay shut.
  'bld.clinic-annex': {
    x: 2.53,
    z: -0.18,
    width: 1.8,
    lane: -0.18,
    inside: 0.95,
    apron: 3.3,
    leaves: [
      { node: 'door_main', open: -1.31 },
      { node: 'door_main_right', open: 1.31 },
    ],
    emerge: { floor: [] },
  },
  // House front door on a raised porch (assets/bld.house-a/build.py, GLB frame = Blender frame shifted -0.68 in x): hinge
  // empty `door_front` at x 1.404, z -1.02, leaf 1.06 wide to z -2.08 (the layout.py door path point is x 4.1, z -1.6).
  // The leaf swings outward over the porch (-100 degrees). Plank deck top 0.54 m to x 3.0, treads 0.36 m to 3.26 and 0.20 m
  // to 3.52, then the garden path.
  'bld.house-a': {
    x: 1.404,
    z: -1.56,
    width: 1.0,
    lane: -1.56,
    inside: 0.5,
    apron: 4.1,
    leaves: [{ node: 'door_front', open: -1.745 }],
    emerge: {
      floor: [
        [1.59, 0.54],
        [1.85, 0.36],
        [2.11, 0.2],
      ],
    },
  },
  // The yard door in the station's flank (assets/bld.police-station: col:lintel between col:entryL and col:entryR). Its leaf
  // rests wide open, flat against the way out: nothing swings, whoever comes steps out of the dark hall.
  'bld.police-station': {
    x: 2.85,
    z: 3,
    width: 2,
    lane: 3,
    inside: 1.2,
    apron: 4.5,
    onCue: true,
    leaves: [],
    emerge: { floor: [] },
  },
  // L8 zoo service-tunnel mouth (assets/kit.zoo-tunnel-mouth, tools/blender/sslib/zoo_tunnel.py): closed steel double door
  // on a street-level masonry bunker, footprint centred on the origin, hinge joints at x 3.05, 1.8 m opening, outward
  // leaves like the clinic annex. The infected wait 1.15 m behind the door in an L-shaped vestibule (partition wall
  // behind them), so the first sight of them is the door opening, never a pop-in on the apron. The layout paves the
  // 2.95 m apron out to the path edge (door plane 3.05 + 2.95 = 6.0).
  'kit.zoo-tunnel-mouth': {
    queuePendingResidents: true,
    x: 3.05,
    z: 0,
    width: 1.8,
    lane: 0,
    inside: 1.9,
    apron: 6,
    leaves: [
      { node: 'door_main', open: -1.31 },
      { node: 'door_main_right', open: 1.31 },
    ],
    emerge: { floor: [] },
  },
};

/** Asset-local (x, z) to world for a placement (same transform as the instanced static view). */
export function placeLocal(
  p: { position: readonly number[]; yaw: number; scale: readonly number[] },
  lx: number,
  lz: number,
  origin: readonly number[] = [0, 0],
): { x: number; z: number } {
  const x = lx * p.scale[0],
    z = lz * p.scale[2],
    c = dCos(p.yaw),
    s = dSin(p.yaw);
  return { x: p.position[0] + origin[0] + x * c + z * s, z: p.position[2] + origin[1] - x * s + z * c };
}

/** Doorway in world space: the point on the door plane, the outward unit normal and the point behind the door. */
export interface Doorway {
  assetId: string;
  door: { x: number; z: number };
  inside: { x: number; z: number };
  /** Straight-out distance from the door plane before the route may turn. */ apron: number;
  out: { x: number; z: number };
  centre: { x: number; z: number };
  width: number;
}
export function doorwayOf(
  p: { assetId: string; position: readonly number[]; yaw: number; scale: readonly number[] },
  origin: readonly number[] = [0, 0],
): Doorway | null {
  const d = buildingDoors[p.assetId];
  if (!d) return null;
  const door = placeLocal(p, d.x, d.lane, origin),
    inside = placeLocal(p, d.inside, d.lane, origin),
    centre = placeLocal(p, d.x, d.z, origin);
  return {
    assetId: p.assetId,
    door,
    inside,
    centre,
    apron: (d.apron - d.x) * p.scale[0],
    out: { x: dCos(p.yaw), z: -dSin(p.yaw) },
    width: d.width * p.scale[2],
  };
}

/** Seconds for a leaf to swing fully open (or shut). */
export const doorSwingS = 0.4;
/** The doorway zone that opens the door: up to 1.1 m behind the door plane, 2.3 m in front (a walker reaches the leaf sweep after the 0.4 s swing), the aperture plus 0.35 m. */
export function doorZone(way: Doorway, p: { x: number; z: number }): boolean {
  const along = (p.x - way.centre.x) * way.out.x + (p.z - way.centre.z) * way.out.z,
    lateral = (p.x - way.centre.x) * -way.out.z + (p.z - way.centre.z) * way.out.x;
  return along > -1.1 && along < 2.3 && Math.abs(lateral) < way.width / 2 + 0.35;
}
/** A body in the door aperture or in the sweep of the outward-swinging leaves (where a shut or swinging leaf would cut it). */
export function inDoorway(way: Doorway, p: { x: number; z: number }, radius = 0.3): boolean {
  const along = (p.x - way.centre.x) * way.out.x + (p.z - way.centre.z) * way.out.z,
    lateral = (p.x - way.centre.x) * -way.out.z + (p.z - way.centre.z) * way.out.x;
  return along > -radius - 0.1 && along < way.width / 2 + radius && Math.abs(lateral) < way.width / 2;
}
