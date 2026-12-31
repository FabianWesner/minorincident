import { Group, type Object3D } from 'three';
import { buildingDoors } from '../../../data/buildingDoors';
import type { DistrictView } from '../../../render/DistrictView';
import { box, disc, honey, bone, sea } from '../../../render/district/signCanvas';
import { reflection, shop } from './shopSigns';

type Brush = CanvasRenderingContext2D;

/** The decals live on the swinging leaves, not on the doorway. Read the
 * actual per-instance rotation written by DistrictMechanisms after posing.
 * Both buildings have a single placement. Only the depot is open at bind. */
export class DoorPrint extends Group {
  private reference?: Object3D;
  private readonly leaf;
  constructor(
    private readonly asset: string,
    index: number,
    x: number,
  ) {
    super();
    const door = buildingDoors[asset];
    this.leaf = door.leaves[index];
    this.position.set(x, 0, door.x);
  }
  follow(district: DistrictView) {
    if (!this.reference)
      district.eachPlacement(this.asset, ref => {
        this.reference = ref;
      });
    const applied = this.reference?.userData.doorYaw?.[this.leaf.node] as number | undefined;
    this.rotation.y = (applied ?? 0) - (this.leaf.closed ?? 0);
  }
}

/** Light from the sorting shelves behind the gold pinstripe transom. */
export function sortingRoom(c: Brush) {
  shop(c, true);
  const gold = honey;
  const rim = sea;
  for (const x of [13, 614]) {
    box(c, x, 0, 13, 768, rim);
    box(c, x, 0, 3, 768, gold);
  }
  for (const y of [15, 178, 749]) {
    box(c, 0, y, 640, 17, rim);
    box(c, 0, y, 640, 3, gold);
  }
  for (const x of [174, 458]) box(c, x, 0, 8, 178, rim);
  box(c, 0, 495, 640, 107, '#143643e0');
  box(c, 0, 502, 640, 4, gold);
  box(c, 0, 592, 640, 4, gold);
  c.fillStyle = bone;
  c.font = 'bold 43px Georgia, serif';
  c.fillText('S U N S E T   P A R C E L', 344, 551, 448);
}

/** Two halves of a single illuminated hall, split at the push bars.
 * The notice and pull are real geometry in front of this film. */
export function reception(side: number) {
  return (c: Brush) => {
    const glass = c.createLinearGradient(0, 0, 0, 960);
    for (const [stop, ink] of [
      [0, '#15557b'],
      [0.19, '#92ddf6'],
      [0.43, '#ecffff'],
      [0.69, '#63bbd0'],
      [1, '#204360'],
    ] as const)
      glass.addColorStop(stop, ink);
    c.fillStyle = glass;
    c.fillRect(0, 0, 384, 960);
    c.save();
    if (side > 0) {
      c.translate(384, 0);
      c.scale(-1, 1);
    }
    // Perspective bands from the suspended ceiling and an inset room.
    for (const [y, w, h] of [
      [42, 278, 38],
      [119, 204, 23],
      [168, 138, 12],
    ]) {
      box(c, 345 - w, y, w, h, '#efffff', 7);
      box(c, 352 - w, y + h, w, 5, '#529dc6');
    }
    for (const x of [13, 59, 272]) box(c, x, 204, 14, 574, '#2589aa76');
    box(c, 92, 267, 140, 436, '#a2e8e4');
    for (let j = 0; j < 5; j++) box(c, 6, 625 + j * 47, 219, 39, '#1a6c87a1', 4);
    box(c, 0, 855, 384, 11, '#8cd7df91');
    c.restore();
    for (const y of [438, 457, 541]) box(c, 0, y, 384, y === 457 ? 74 : 7, '#ecfff4c9');
    for (const x of [67, 192, 317]) {
      disc(c, x, 493, 24, '#298094');
      box(c, x - 5, 478, 10, 30, '#dcfff6');
      box(c, x - 15, 488, 30, 10, '#dcfff6');
    }
    reflection(c);
  };
}

/** The lit hall behind the open leaves: the wall the doors look at, with the desk before it. */
export function hall(c: Brush) {
  const wall = c.createLinearGradient(0, 0, 0, 480);
  for (const [stop, ink] of [
    [0, '#63bbd0'],
    [0.3, '#dffaf8'],
    [0.75, '#a2e8e4'],
    [1, '#3f8fa8'],
  ] as const)
    wall.addColorStop(stop, ink);
  c.fillStyle = wall;
  c.fillRect(0, 0, 1024, 480);
  for (const x of [90, 330, 590, 830]) {
    box(c, x, 26, 104, 15, '#ffffff', 6);
    box(c, x + 6, 43, 92, 4, '#529dc6');
  }
  // Two ward doors with round windows, cabinets, and the desk with the cross.
  for (const x of [150, 760]) {
    box(c, x, 150, 116, 300, '#2589aa');
    box(c, x + 8, 158, 100, 292, '#63bbd0');
    disc(c, x + 58, 232, 24, '#ecffff');
  }
  for (let i = 0; i < 4; i++) box(c, 322 + i * 98, 118, 88, 92, i % 2 ? '#8cd7df' : '#7ac6d6', 5);
  box(c, 346, 322, 332, 128, '#298094', 9);
  box(c, 336, 310, 352, 16, '#ecfff4', 5);
  disc(c, 512, 388, 33, '#dcfff6');
  box(c, 505, 367, 14, 42, '#298094');
  box(c, 491, 381, 42, 14, '#298094');
  box(c, 0, 450, 1024, 30, '#1a6c87');
}
