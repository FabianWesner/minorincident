import { viewProbes } from '../../../presentation/ViewQa';
import { canvasCloth } from './camp';
import { sitHipHeight } from '../../../sim/district/seats';
import { InstancedMesh, Matrix4 } from 'three/webgpu';
import { palette } from '../../../data/palette';
import type { EntitySnapshot, Transform } from '../../../sim/world/types';
import { Sculpt } from '../../../render/props/Sculpt';
import type { LevelViewHost } from '../../../render/levelView';

export const cot = { width: 1.17, length: 2.19, top: 0.96 };
const bodyOrigin = 0.7;
const yawOf = (q: readonly number[]) => Math.atan2(2 * (q[1] * q[3] - q[0] * q[2]), 1 - 2 * (q[1] ** 2 + q[2] ** 2));

// The side-rest pose settles on its local floor, head along +Z.
// A vacated cot folds flat so the evacuation route stays open.
export const restBays = [
  [1.2, -11],
  [-5.7, -8.5],
  [5.8, -8.5],
  [-1.1, -6],
  [-8, -3.5],
] as const;

type World = LevelViewHost['world'];
type Activity = NonNullable<NonNullable<EntitySnapshot['civilian']>['schedule']>[number];

/** Resolve each schedule mark once. The item index survives a prop rebuild
 * in placement order and the actual bench transform can still move. */
export class ShelterMark {
  private activity?: Activity;
  private benchIndex = -1;
  private readonly pose: Transform = { x: 0, y: 0, z: 0, yaw: 0 };
  bay = -1;

  resolve(e: EntitySnapshot, world: World): Transform | undefined {
    const c = e.civilian;
    if (!c || c.state !== 'calm' || !c.story) return;
    const activity = c.schedule?.[c.scheduleStep ?? 0];
    if (!activity) return;
    const items = world.systems.props?.items;
    const anchor = activity.target ?? e.transform;
    if (activity !== this.activity) {
      this.activity = activity;
      this.bay = restBays.findIndex(([x, z]) => Math.hypot(anchor.x - x, anchor.z - z) < 0.6);
      this.benchIndex = -1;
    }
    const pose = this.pose;
    if (c.story.clip === 'death-side' && this.bay >= 0) {
      pose.x = restBays[this.bay][0];
      pose.z = restBays[this.bay][1];
      pose.y = cot.top + bodyOrigin;
      // Whoever lies on his side lies across his heading: this way the head is on the pillow, at +z (cotFrame).
      pose.yaw = Math.PI;
      return pose;
    }
    if (c.story.clip === 'npc-sit' && activity.seat && items) {
      if (items[this.benchIndex]?.id !== activity.seatProp) this.benchIndex = items.findIndex(item => item.id === activity.seatProp);
      const bench = items[this.benchIndex];
      if (!bench) return;
      // The schedule's seat is the bench placement's own seat anchor (seats.ts, at the bench's canonical size); it rides along
      // when the bench body has been pushed off its home pose.
      const { p, q } = bench.pose,
        home = bench.home,
        turn = yawOf(q) - yawOf(home.q),
        dx = activity.seat.x - home.p[0],
        dz = activity.seat.z - home.p[2];
      pose.yaw = yawOf(q);
      pose.x = p[0] + dx * Math.cos(turn) + dz * Math.sin(turn);
      pose.z = p[2] - dx * Math.sin(turn) + dz * Math.cos(turn);
      pose.y = p[1] + (activity.seatLift ?? 0) + sitHipHeight;
      return pose;
    }
    if (activity.seat) return;
    // Keep a nudged stationary talker out of an occupied bed.
    for (const bay of restBays) {
      if (Math.abs(e.transform.x - bay[0]) >= cot.width / 2 + 0.3 || Math.abs(e.transform.z - bay[1]) >= cot.length / 2 + 0.3) continue;
      pose.x = anchor.x;
      pose.z = anchor.z;
      pose.y = e.transform.y;
      pose.yaw = e.transform.yaw;
      return pose;
    }
  }
}

function cotFrame() {
  const s = new Sculpt(6);
  const { navy, backpackTeal, bandage, brass } = palette;
  const x = 0,
    z = 0;
  for (const side of [-1, 1]) {
    const rail = x + (side * cot.width) / 2;
    s.box(navy, [rail, cot.top - 0.09, z], [0.06, 0.07, cot.length]);
    for (const end of [-1, 1]) s.box(navy, [rail, 0.74, z + end * 0.85], [0.055, 0.28, 0.065]);
  }
  s.box(bandage, [x, cot.top - 0.105, z], [cot.width, 0.11, cot.length], 0.04);
  s.box(backpackTeal, [x, cot.top - 0.03, z], [cot.width, 0.06, cot.length], 0.024);
  for (const end of [-1, 1]) s.box(brass, [x, cot.top + 0.002, z + end * 0.99], [cot.width - 0.03, 0.006, 0.04]);
  // Pillow, folded foot blanket, piping and the folding trestles.
  s.box(bandage, [x, cot.top + 0.035, 0.82], [0.86, 0.09, 0.36], 0.044);
  s.box(navy, [x, cot.top + 0.014, -0.75], [cot.width, 0.034, 0.44], 0.016);
  for (const side of [-1, 1]) {
    const rail = (side * cot.width) / 2;
    s.rod(bandage, [rail, cot.top - 0.025, -1.06], [rail, cot.top - 0.025, 1.06], 0.014);
    s.box(bandage, [x, cot.top + 0.034, -0.75 + side * 0.13], [cot.width, 0.01, 0.035]);
    for (const slope of [-1, 1]) s.rod(brass, [rail, hallFloor, -0.77 * slope], [rail, cot.top - 0.11, 0.77 * slope], 0.022);
  }
  return s.geometry();
}

const hallFloor = 0.6;
const foldedScale = 0.05;

export class ShelterBeds {
  private readonly marks = new Map<number, ShelterMark>();
  private readonly poses = new Map<number, Transform>();
  private readonly matrix = new Matrix4();
  private readonly beds = restBays.map(() => ({ id: 0, foldAt: -Infinity, height: 0 }));
  private tick = -1;
  readonly mesh;

  constructor(private host: LevelViewHost) {
    this.mesh = new InstancedMesh(cotFrame(), host.materials!.shaded(canvasCloth()), restBays.length);
    this.mesh.name = 'ShelterBeds';
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.update();
  }

  update() {
    const world = this.host.world;
    const actors = world.systems.missions?.state.l6?.survivors;
    if (world.tick < this.tick) for (const bed of this.beds) {
      bed.id = 0;
      bed.foldAt = -Infinity;
    }
    this.tick = world.tick;
    let occupied = 0;
    for (let i = 0; actors && i < actors.length; i++) {
      const actor = actors[i];
      const entity = actor.status === 'shelter' && world.entities.get(actor.id);
      if (!entity) {
        this.poses.delete(actor.id);
        continue;
      }
      let mark = this.marks.get(actor.id);
      if (!mark) {
        mark = new ShelterMark();
        this.marks.set(actor.id, mark);
      }
      const pose = mark.resolve(entity, world);
      if (!pose) {
        this.poses.delete(actor.id);
        continue;
      }
      this.poses.set(actor.id, pose);
      if (entity.civilian?.story?.clip === 'death-side' && mark.bay >= 0) {
        occupied |= 1 << mark.bay;
        this.beds[mark.bay].id = actor.id;
      }
    }
    this.host.npcs()?.setStagedPoses(this.poses);
    let changed = false;
    for (let index = 0; index < restBays.length; index++) {
      const [x, z] = restBays[index];
      const bed = this.beds[index];
      // The simulation releases everybody together. Each drawn body rolls up and gets to its feet in its own time.
      if (occupied & (1 << index)) bed.foldAt = Infinity;
      else if (bed.id && !viewProbes.figures?.seated?.(bed.id)) {
        bed.foldAt = world.tick;
        bed.id = 0;
      }
      const t = Math.min(1, Math.max(0, (world.tick - bed.foldAt) / 24));
      const height = 1 - (1 - foldedScale) * t * t * (3 - 2 * t);
      if (bed.height === height) continue;
      bed.height = height;
      changed = true;
      this.mesh.setMatrixAt(index, this.matrix.makeScale(1, height, 1).setPosition(x, hallFloor * (1 - height), z));
    }
    if (!changed) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.computeBoundingSphere();
  }
}
