import { type Object3D, Quaternion, Vector3 } from 'three';
import type { Placement } from '../../content/districts/types';
import { bicycleGeometry } from '../../data/bicycleGeometry';
import { assetView } from '../../assets/viewTraits';
import { ease } from '../characters/motion/pose';

type Position = { x: number; y: number; z: number; yaw: number };
type Cargo = { top: Vector3; parcel: Object3D; model: Object3D; lean: Object3D };
const initial = { x: 0, y: 0, z: 0, yaw: 0 };

/**
 * The sim moves the bike out of the way on the dismount tick. Present the
 * change across the rider's 24-frame transfer instead. Keep the final point
 * live so riding away during the blend doesn't cause a second jump.
 */
export class BikeTransfer {
  private readonly fences: { north: number; south: number; west: number; east: number }[] = [];
  private readonly drawn = { ...initial };
  private readonly pose = { ...initial };
  private readonly from = { ...initial };
  private mounted = false;
  private since = -Infinity;
  private last = -Infinity;
  private atSeat = 0;
  seat = 0;

  constructor(placements: readonly Pick<Placement, 'assetId' | 'visualAabb'>[] = []) {
    for (const { assetId, visualAabb: { min, max } } of placements) {
      const lip = assetView(assetId)?.border?.paving;
      if (lip) this.fences.push({ north: min[2] - lip, south: max[2] + lip, west: min[0], east: max[0] });
    }
  }

  /** The Fence rails run east-west. At a stop the player capsule can
   * fit closer to a fence than the projecting front wheel. Hold the
   * tyre on the paving, letting the contact solver move the saddle,
   * grips and parcel with it. Keep the unadjusted pose for reversals. */
  private clearPickets() {
    const { x, z, yaw } = this.pose;
    const forward = -Math.sin(yaw);
    if (!this.seat || !this.fences.length) return this.pose;
    const reach = bicycleGeometry.maxX + bicycleGeometry.mountOffset * this.seat;
    const nose = x + reach * Math.cos(yaw);
    const depth = reach * Math.abs(forward);
    let setback = 0;
    for (const fence of this.fences) {
      const gap = forward > 0 ? fence.north - z : z - fence.south;
      if (gap <= 0 || gap >= depth) continue;
      const end = Math.max(fence.west - nose, nose - fence.east);
      setback = Math.max(setback, (depth - gap) * ease(0.52, 0.08, end) * ease(0, 0.4, gap));
    }
    if (!setback) return this.pose;
    Object.assign(this.drawn, this.pose);
    this.drawn.z -= Math.sign(forward) * Math.min(0.59, setback) * ease(0, 0.55, this.seat);
    return this.drawn;
  }

  frame(target: Position, riding: boolean, tick: number, fallen: boolean) {
    if (fallen || tick < this.last || tick - this.last > 24) {
      this.mounted = riding;
      this.since = -Infinity;
    }
    if (this.mounted !== riding) {
      this.mounted = riding;
      this.since = tick;
      Object.assign(this.from, this.pose);
      this.atSeat = this.seat;
    }
    this.last = tick;
    const t = ease(0, 24, tick - this.since);
    this.seat = this.atSeat * (1 - t) + (riding ? t : 0);
    if (t === 1) {
      Object.assign(this.pose, target);
      return this.clearPickets();
    }
    const { x, y, z, yaw } = this.from;
    this.pose.x = x + (target.x - x) * t;
    this.pose.y = y + (target.y - y) * t;
    this.pose.z = z + (target.z - z) * t;
    this.pose.yaw = yaw + Math.atan2(Math.sin(target.yaw - yaw), Math.cos(target.yaw - yaw)) * t;
    return this.clearPickets();
  }

  private readonly hand = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly point = new Vector3();
  private handKnown = false;

  /** Preserve one visible carton as ownership changes. The courier box
   * pivots about its centre, the rack box about the underside. */
  carry(held: Object3D | null, { parcel, top, model, lean }: Cargo) {
    if (held?.visible) {
      held.getWorldPosition(this.hand);
      held.getWorldQuaternion(this.rotation);
      this.handKnown = true;
    }
    if (!held || (!held.visible && !parcel.visible)) {
      this.handKnown = false;
      return;
    }
    const lid = this.mounted ? ease(0, 0.79, this.seat) : ease(0.06, 0.95, this.seat);
    parcel.visible = this.mounted || lid > 0;
    if (!parcel.visible) return;
    held.visible = false;
    parcel.scale.setScalar(1);
    parcel.position.copy(top).x += model.position.x;
    parcel.quaternion.identity();
    if (lid === 1 || !this.handKnown) return;
    const local = lean.worldToLocal(this.point.copy(this.hand));
    local.y -= 0.12;
    parcel.position.lerp(local, 1 - lid);
    parcel.position.y += 0.58 * lid * (1 - lid);
    lean.getWorldQuaternion(parcel.quaternion).invert().multiply(this.rotation);
    parcel.quaternion.slerp(identity, lid);
  }
}
const identity = new Quaternion();
