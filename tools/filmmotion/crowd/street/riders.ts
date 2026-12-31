// Who sits in a car, a coach or a carrier: the same film figure that walked up to it, solved on the seat of this picture.
// The game keeps its own seated copy and decides who sits where; only its body is not drawn while ours is.
import { eyeRange, inPicture } from './eyeRange';
import type { View } from '../../../../src/render/View';
import type { Object3D } from 'three';
import { VehicleOccupant } from '../../../../src/render/characters/VehicleOccupant';
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../../src/sim/world/types';
import { coachSeat } from '../../../../src/data/vehicles';
import { shaded } from '../../../filmlab/crowd';
import type { Doll } from '../../page/doll';
import { rides, RidePose, type Cab } from './rides';
import { clamp } from '../../core/math';
import { stir } from './stirs';
import { brother } from './brother';
import { filmed, filmedLook } from './who';

/** The seat each copy was last put on. A coach poses its passengers once, a car in every picture. */
const seats = new Map<VehicleOccupant, { seat: Object3D; driver: boolean; fit: number }>();
const put = VehicleOccupant.prototype.pose, end = VehicleOccupant.prototype.dispose;
VehicleOccupant.prototype.pose = function (seat, wheel, fit, ...rest) {
  put.call(this, seat, wheel, fit, ...rest);
  // Hers is drawn by CharacterView; one without an actor that is no scenery only warms up the shaders.
  if (this.actorId > 1 || this.scenery) seats.set(this, { seat, driver: !!wheel, fit: fit ?? 1 });
};
VehicleOccupant.prototype.dispose = function () { seats.delete(this); end.call(this); };

const drawn = (o: Object3D | null) => { let top = o; for (; o; o = o.parent) { if (!o.visible) return false; top = o; } return !!(top as { isScene?: boolean } | null)?.isScene; };
/** What a roof leaves of the light. */
const roof = 0.55;
/** Nobody of the simulation sits there: just enough of a person to be dressed. */
const sitter = (id: number) => ({ id, health: { current: 1, max: 1 } }) as EntitySnapshot;
/** `calm`: how far it does something of its own, 0 to 1. */
type Rider = { d: Doll; who: string; pose: RidePose; calm: number };
export class Riders {
  readonly all = new Map<number, Rider>();
  private last = 0;
  constructor(private readonly world: SimWorld, private readonly make: (e: EntitySnapshot, who: string) => Doll) {}
  private kind(e: EntitySnapshot): Cab['kind'] {
    for (const [id, car] of this.world.systems.vehicles?.cars ?? []) {
      const v = car.entity.vehicle!;
      if ((e.passengerOf === id || v.driver === e.id || v.passengers?.some(p => p.id === e.id)) && car.physics.def.id in rides) return car.physics.def.id as Cab['kind'];
    }
    return 'coach';
  }
  /** Those near enough, as the next picture shows them. */
  step(alpha: number, view: View, ready: (who: string) => boolean) {
    const range = eyeRange(view), mid = range.mid;
    const now = (this.world.tick + alpha) / 60, dt = Math.min(0.05, now - this.last), sits = new Set<number>();
    this.last = now;
    for (const [copy, { seat, driver, fit: own }] of seats) {
      const e = copy.scenery ? sitter(copy.actorId) : this.world.entities.get(copy.actorId);
      const child = e?.escort?.child && brother(this.world);
      const who = e && e.health.current > 0 && drawn(copy) ? (copy.scenery ? filmedLook(copy.asset, e.id) : child ? 'brother' : filmed(e)) : undefined;
      const { elements: m } = seat.matrixWorld;
      const present = this.all.has(copy.actorId);
      const reach = present && (view.streetLevel || view.playLens) ? range.gone : range.near;
      const near = !!who && ready(who) && (Math.hypot(m[12] - mid.x, m[14] - mid.z) < reach ||
        inPicture(view, m[12], m[13], m[14], !!e?.civilian?.survivor, present));
      copy.model.visible = !near;
      if (!near) continue;
      sits.add(e!.id);
      let r = this.all.get(e!.id);
      const fresh = r?.who !== who;
      if (fresh) { r?.d.dispose(); const d = this.make(e!, who!); if (d.model.areas) d.colours = shaded(d.colours, d.model.areas, roof); this.all.set(e!.id, (r = { d, who: who!, pose: new RidePose(d.skeleton), calm: 1 })); }
      // Between two draws of the same moment nothing moves.
      if (!fresh && dt <= 0) continue;
      const kind = copy.scenery ? 'coach' : this.kind(e!), { d, pose } = r!, { skin, body } = d.figure;
      // On a coach they have time for something of their own, unless they are afraid just now; in a car on the run nobody has.
      r!.calm = clamp(r!.calm + ((e!.feelings?.fear ?? 0) > 0.4 ? -5 : 1) * dt, 0, 1);
      const fit = copy.scenery ? own : kind === 'coach' ? coachSeat.fit : rides[kind].fit, at = pose.cab({ seat, driver, kind, weight: 1, wheel: driver ? seat.parent?.getObjectByName('steeringWheel') : undefined }, fit, kind === 'coach' ? stir(e!.id, now, r!.calm) : undefined);
      skin.local.set(at.local);
      // Hair, clothes and glances go by where the joints are.
      at.world.forEach((q, j) => { for (let k = 0; k < 4; k++) skin.world[j][k] = q[k]; });
      at.place.forEach((p, j) => { for (let k = 0; k < 3; k++) skin.place[j][k] = p[k]; });
      for (let k = 0; k < 3; k++) skin.hip[k] = body.X[k] = at.hip[k];
      d.contactScale = fit;
      d.acting = view.filmShot?.cast.get(e!.id);
      if (fresh) d.empty();
      // Hair and skirts rest where the seat carries them: the wind of the drive stays outside.
      d.shown.life.parts.reset();
      d.keep(dt > 0 ? dt : 1 / 60);
    }
    for (const [id, r] of this.all) if (!sits.has(id)) { r.d.dispose(); this.all.delete(id); }
  }
  dispose() {
    for (const { d } of this.all.values()) d.dispose();
    this.all.clear();
    for (const copy of seats.keys()) copy.model.visible = true;
  }
}
