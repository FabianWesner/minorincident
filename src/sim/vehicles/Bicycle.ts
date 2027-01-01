import type { Vec2 } from '../../core/maths';
import { FIXED_DT } from '../../core/Clock';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { bicycleGeometry as geometry } from '../../data/bicycleGeometry';
import { inside } from '../../content/districts/validate';
import { campaignTuning } from '../../data/campaignTuning';
import { survivor } from '../../data/survivor';
import { bicycleHandling } from '../../data/vehicles';
import type { InputFrame } from '../../core/InputFrame';
import type { NoBikeZone } from '../outbreak/types';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { emitEngine, stopEngine } from './EngineSound';
import { dHypot, dCos, dSin, dAtan2, dAtan, dExp } from '../../core/deterministicMath';
import { infectedTraits } from '../../data/infected';
import { actionTraits } from '../../data/actions/catalog';

/** Serialized bicycle component (lives on the `bicycle` entity, so checkpoints restore it). `heading` is atan2(z, x). */
export interface BicycleState {
  mounted: boolean;
  heading: number;
  speed: number;
  /** Motorbike reuses bicycle contacts and mount rules with independent handling. */
  motorbike?: boolean;
  previousWeaponSelection?: { selectedSide: 'LEFT' | 'RIGHT'; left: number; right: number };
  /** Pedal crank phase and handlebar angle for the view; both derived, never read by the sim. */
  pedal: number;
  steer: number;
  /** Smoothed frame lean in radians; optional for older checkpoints. */
  lean?: number;
  /** Last wheel run-over, for the short presentation bump. */
  squashBumpAt?: number;
  /** Stand-to-mount timer in ticks; mounting re-arms only after the player has left the bicycle. */
  standTicks: number;
  armed: boolean;
  lockUntil: number;
  /**
   * The courier walked into mount range (moved while within it) since she was last out of range or in a story beat. Stand-to-mount
   * counts only a stop after such an approach: standing still where a scene left her (the parcel counter beside the parked bike)
   * must not mount it. Optional for older checkpoints.
   */
  approached?: boolean;
  /** Knocked over by an infected: the tick it fell and the side it lies on (+1/-1, the frame's local +Z/-Z). Cleared on mount. */
  fallen?: { at: number; side: number };
}
const ARCHETYPE = 'veh.courier-bike';
const { speedMs, accelToMs, accelS, mountInteractS } = campaignTuning.bicycle;
const MOUNT_RANGE = 1.5,
  MOTORBIKE_MOUNT_RANGE = 1.7,
  BUMP_RANGE = 1.15;
const MOTORBIKE_RECOVERY_RANGE = 3.1;
/** Short stumble after an infected knocks the rider off (input locked, no damage, no knockback). */
const STUMBLE_TICKS = 18;
/** A knocked-over bike drops right beside the rider: only these rings, never back to an older parking spot. */
const CRASH_RADII = [0.9, 1.1, 1.4, 1.8, 2.4, 3];
const inPolygon = (p: Vec2, poly: readonly Vec2[]): boolean => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    if (poly[i].z > p.z !== poly[j].z > p.z && p.x < ((poly[j].x - poly[i].x) * (p.z - poly[i].z)) / (poly[j].z - poly[i].z) + poly[i].x)
      inside = !inside;
  }
  return inside;
};
/**
 * Courier bicycle (spec 5.10). The rider is the normal survivor capsule: the bicycle only steers the movement intent
 * (heading with a bounded turn radius, 0 to 7 m/s in 1.5 s) and raises the controller speed scale, so walls, props and
 * crowds collide exactly like on foot. It deals no damage; touching an infected stops it and dismounts the rider.
 */
export class Bicycle {
  private claimedAt = -Infinity;
  readonly noBikeZones: NoBikeZone[] = [];
  /** Points where an empty-handed rider dismounts and parks the bike in view (the parcel stop: the parcel is carried afterwards). */
  readonly parkPoints: { x: number; z: number; radius: number; spot?: Vec2 }[] = [];
  private mountedInPark = false;
  private id = -1;
  private lastOutside: Vec2 = { x: 0, z: 0 };
  private navPose = '';
  private readonly zombieHits = new Map<number, number>();
  constructor(private readonly world: SimWorld) {
    world.events.on('combat.hit', event => {
      if (event.type !== 'combat.hit' || event.targetId !== 1) return;
      const attacker = world.entities.get(event.sourceId);
      const heavyHit = !!infectedTraits(attacker?.archetype)?.unseatsRider;
      if (!heavyHit || event.amount < 20) return;
      const bike = this.entity,
        player = world.entities.get(1);
      if (bike?.bicycle?.motorbike && bike.bicycle.mounted && player) this.knockOff(bike, player);
    });
  }
  /** Creates the bicycle at `pos`; the integrator/mission calls this once per level (anchor `bike-start`). */
  spawn(pos: Vec2, heading = 0, pavement = true, exactSpot = false): number {
    const state: BicycleState = {
      mounted: false,
      heading,
      speed: 0,
      pedal: 0,
      steer: 0,
      lean: 0,
      standTicks: 0,
      armed: true,
      lockUntil: 0,
    };
    const parking = exactSpot
      ? { ...pos, heading }
      : this.parkingSpot(pos.x, pos.z, heading, [0, 0.6, 1.2, 1.8, 2.4, 3, 4, 5, 6, 8], pavement);
    if (!parking) throw new Error('No clear pavement for courier bicycle');
    const spot = parking;
    heading = parking.heading;
    state.heading = heading;
    const e = this.world.entities.create({
      kind: 'bicycle',
      archetype: ARCHETYPE,
      faction: 'environment',
      transform: { x: spot.x, y: this.world.systems.districts?.pavingHeight(spot.x, spot.z) ?? 0, z: spot.z, yaw: -heading },
      health: { current: 1, max: 1 },
      bicycle: state,
    });
    this.id = e.id;
    this.postPhysics();
    return e.id;
  }
  /** Creates the reusable motorbike using the bicycle's persistent ride/contact state. */
  spawnMotorbike(pos: Vec2, heading = 0): number {
    const id = this.spawn(pos, heading, false, true),
      e = this.world.entities.get(id)!;
    e.archetype = 'veh.courier-motorbike';
    e.bicycle!.motorbike = true;
    return id;
  }
  get entity(): EntitySnapshot | undefined {
    let e = this.world.entities.get(this.id);
    if (!e?.bicycle) {
      e = undefined;
      for (const c of this.world.entities.iterate())
        if (c.bicycle) {
          e = c;
          this.id = c.id;
          break;
        }
    }
    return e;
  }
  get riding(): boolean {
    return this.entity?.bicycle?.mounted === true;
  }
  canInteract(): boolean {
    const bike = this.entity,
      player = this.world.entities.get(1);
    if (!bike?.bicycle || !player || player.health.current <= 0) return false;
    if (bike.bicycle.mounted) return true;
    const d = dHypot(player.transform.x - bike.transform.x, player.transform.z - bike.transform.z);
    const recovery =
      bike.bicycle.motorbike &&
      bike.bicycle.fallen &&
      d <= MOTORBIKE_RECOVERY_RANGE &&
      this.reachable(player.transform.x, player.transform.z, bike.transform.x, bike.transform.z, true);
    const mountRange = bike.bicycle.motorbike ? MOTORBIKE_MOUNT_RANGE : MOUNT_RANGE;
    return (
      this.world.tick >= bike.bicycle.lockUntil &&
      (d <= mountRange || !!recovery) &&
      !this.atNoBikeZone(bike.transform) &&
      !this.inNoBikeZone(player.transform)
    );
  }
  /** Controller speed scale (7.5 m/s over the 4.5 m/s run); 1 on foot. */
  get speedScale(): number {
    const bike = this.entity?.bicycle;
    return this.riding ? (speedMs * (bike?.motorbike ? 1.25 : 1)) / survivor.speed : 1;
  }
  addNoBikeZone(zone: NoBikeZone): void {
    this.noBikeZones.push(zone);
  }
  inNoBikeZone(p: Vec2): boolean {
    return this.noBikeZones.some(z => inPolygon(p, z.polygon));
  }
  /** Inside a zone or within `margin` metres of its edge (a fence on the border stops the rider just outside it). */
  atNoBikeZone(p: Vec2, margin = 0.6): boolean {
    return this.noBikeZones.some(
      z =>
        inPolygon(p, z.polygon) ||
        z.polygon.some((a, i) => {
          const b = z.polygon[(i + 1) % z.polygon.length],
            dx = b.x - a.x,
            dz = b.z - a.z,
            t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
          return dHypot(p.x - a.x - t * dx, p.z - a.z - t * dz) <= margin;
        }),
    );
  }
  /** Applies the bicycle to this tick's effective input. Returns the same frame when nothing changes. */
  filter(frame: InputFrame): InputFrame {
    const bike = this.entity,
      b = bike?.bicycle,
      player = this.world.entities.get(1);
    if (!bike || !b || !player) return frame;
    // Story beats supply an idle input while the courier receives/signs. That
    // pause must not become a stand-to-mount request or let a mounted bike coast.
    if (this.world.storyLock) {
      b.standTicks = 0;
      b.approached = false;
      b.speed = 0;
      return frame;
    }
    const alive = player.health.current > 0 && player.survivor?.diedAt === null;
    if (!b.mounted) return this.parked(frame, bike, b, player, alive);
    if (!alive) {
      this.dismount(bike, player);
      return frame;
    }
    // Interact priority: an objective or device in reach takes the press; dismount only if nothing else does.
    const claimed = this.world.systems.missions?.interactionAvailable() || this.world.systems.interactables?.activeId != null;
    if (claimed) this.claimedAt = this.world.tick;
    // A ring that just completed by standing in it (stand-to-interact) still owns a late `E` for 1.5 s:
    // the press the player meant for the counter must not also drop them off the bicycle (QA1-01).
    if (frame.interact && !claimed && this.world.tick - this.claimedAt > 90) {
      this.dismount(bike, player);
      return { ...frame, interact: false };
    }
    // The bicycle falls on contact. The motorbike falls on a hard infected hit;
    // in either case the frame remains beside the courier for remounting.
    if (!b.motorbike)
      for (const e of this.world.entities.iterate()) {
        if (!e.infected || e.health.current <= 0 || e.hidden || e.infected.hidden) continue;
        if (dHypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) <= BUMP_RANGE) {
          this.knockOff(bike, player);
          return frame;
        }
      }
    if (this.atNoBikeZone(player.transform)) {
      this.dismount(bike, player, this.lastOutside);
      return frame;
    }
    if (b.motorbike && this.world.tick % 6 === 0) emitEngine(this.world, bike.id, Math.abs(b.speed), true);
    // Arriving at the parcel stop without the parcel: she hops off and the bike is parked visibly right there.
    const park = this.parkPoints.find(p => dHypot(p.x - player.transform.x, p.z - player.transform.z) <= p.radius);
    const inPark = !!park;
    if (!inPark) this.mountedInPark = false;
    else if (!this.mountedInPark && !player.survivor?.carrying) {
      this.dismount(bike, player);
      // The parcel stop has a clear curb spot beside the counter approach, within remount reach after hand-over.
      if (park?.spot && this.clearAt(park.spot.x, park.spot.z, Math.PI / 2)) {
        Object.assign(bike.transform, park.spot, {
          y: this.world.systems.districts?.pavingHeight(park.spot.x, park.spot.z) ?? 0,
          yaw: -Math.PI / 2,
        });
        b.heading = Math.PI / 2;
      }
      return frame;
    }
    this.lastOutside = { x: player.transform.x, z: player.transform.z };
    // Speed actually achieved last tick: walls and props stop the bicycle.
    const loco = this.world.systems.player!.locomotion,
      actual = dHypot(loco.displacement.x, loco.displacement.z) / FIXED_DT;
    // A high-speed impact is a sudden loss of forward travel into a solid.
    // Scraping or an ordinary infected hit alone does not eject the rider.
    if (b.motorbike && Math.abs(b.speed) >= 6 && actual < Math.abs(b.speed) * 0.35 && this.crashed(b, player)) {
      this.knockOff(bike, player);
      return frame;
    }
    if (actual < Math.abs(b.speed) * 0.5) b.speed = Math.sign(b.speed) * actual;
    if (b.motorbike && Math.abs(b.speed) > 0.25) this.runOver(bike, b, player);
    const m = this.pedal(frame, b);
    // The bicycle disables attacks; the motorcycle permits only a carried handgun.
    const off = { down: false, held: false, up: false };
    const weapon = player.weapons;
    const { aim, handgunSide } = this.riderAim(frame, b, weapon);
    const next: InputFrame = {
      ...frame,
      aim,
      move: { x: dCos(b.heading) * m, z: dSin(b.heading) * m },
      left: handgunSide === 'LEFT' ? frame.left : off,
      right: handgunSide === 'RIGHT' ? frame.right : off,
      selector: 0,
      selectedSlot: undefined,
      selectedActiveSlot: undefined,
      selectedWeaponKey: undefined,
      selectedLegacyWeaponKey: undefined,
      selectedPositionWeaponKey: undefined,
      swapLast: undefined,
      interact: !!claimed && frame.interact,
    };
    delete next.navigation; // the bicycle has its own acceleration and turning model
    return next;
  }
  /** A parked frame: wedged bikes step out near the courier; stand-to-mount or `E` mounts it. */
  private parked(frame: InputFrame, bike: EntitySnapshot, b: BicycleState, player: EntitySnapshot, alive: boolean): InputFrame {
    b.speed = 0;
    const d = dHypot(player.transform.x - bike.transform.x, player.transform.z - bike.transform.z);
    if (d > 2) b.armed = true;
    // Wedged bike (under an awning, inside props): when the courier is close, it steps out to the nearest clear spot.
    // Solids only: a bike left (or knocked over) on the road is not wedged and must not hop onto the sidewalk.
    if (d <= 3 && this.world.tick % 20 === 0 && !this.clearAt(bike.transform.x, bike.transform.z, -bike.transform.yaw, false, false)) {
      const spot =
        this.clearSpot(player.transform.x, player.transform.z, -bike.transform.yaw) ??
        this.clearSpot(player.transform.x, player.transform.z, -bike.transform.yaw, CRASH_RADII, false, false);
      if (spot) {
        Object.assign(bike.transform, spot, { y: this.world.systems.districts?.pavingHeight(spot.x, spot.z) ?? 0 });
      }
    }
    const still = dHypot(frame.move.x, frame.move.z) < 0.05;
    // Stand-to-mount is "walk up to the bike and stop", never "stay where you already were".
    const mountRange = b.motorbike ? MOTORBIKE_MOUNT_RANGE : MOUNT_RANGE;
    b.approached = d <= mountRange && (b.approached === true || !still);
    // At the parcel stop the courier waits for the parcel, rather than immediately auto-mounting the parked bike.
    const waitingAtDepot =
      !player.survivor?.carrying && this.parkPoints.some(p => dHypot(p.x - player.transform.x, p.z - player.transform.z) <= p.radius);
    b.standTicks = d <= mountRange && still && b.armed && b.approached && !waitingAtDepot ? b.standTicks + 1 : 0;
    const free = alive && this.canInteract() && !this.world.systems.vehicles?.active;
    if (free && !this.world.systems.missions?.interactionAvailable() && (frame.interact || b.standTicks >= mountInteractS * 60))
      return this.mount(frame, bike, b, player, d, mountRange);
    return frame;
  }
  /** Mounts on level pavement (fallen bikes where they lie), seats the courier and selects the motorbike handgun. */
  private mount(
    frame: InputFrame,
    bike: EntitySnapshot,
    b: BicycleState,
    player: EntitySnapshot,
    d: number,
    mountRange: number,
  ): InputFrame {
    // Mount the entire frame on level pavement, including its forward saddle offset.
    // Prefer the parked heading; the rider's old facing can put the cargo box into a rack hoop.
    b.heading = -bike.transform.yaw;
    // A bike that fell on the road is picked up where it lies (any clear level ground close by, not 8 m away on the
    // sidewalk); a parked one keeps the pavement-first search, with close-by road ground only as the last resort.
    const near = [0, 0.3, 0.6, 0.9, 1.2, 1.6, 2.2, 3],
      wide = [0, 0.3, 0.6, 0.9, 1.2, 1.6, 2.2, 3, 4, 6, 8];
    const origin = b.motorbike && b.fallen && d > mountRange ? bike.transform : player.transform;
    const accessible = (p: Vec2) =>
      this.reachable(player.transform.x, player.transform.z, p.x, p.z, !!(b.motorbike && b.fallen && d > mountRange));
    const spot = b.fallen
      ? (this.clearSpot(origin.x, origin.z, b.heading, near, true, false, accessible) ??
        this.clearSpot(origin.x, origin.z, b.heading, wide, true, true, accessible))
      : (this.clearSpot(player.transform.x, player.transform.z, b.heading, wide, true) ??
        this.clearSpot(player.transform.x, player.transform.z, b.heading, near, true, false));
    if (!spot) return frame;
    const mountedInPark = this.parkPoints.some(p => dHypot(p.x - player.transform.x, p.z - player.transform.z) <= p.radius);
    Object.assign(player.transform, spot, {
      y: (this.world.systems.districts?.pavingHeight(spot.x, spot.z) ?? 0) + survivor.height / 2 + 0.02,
      yaw: -b.heading,
    });
    this.world.physics.playerBody?.setTranslation(player.transform, true);
    this.world.systems.player?.locomotion.reset();
    this.world.controls.reset();
    this.world.spatial.set(1, spot.x, spot.z);
    b.mounted = true;
    b.standTicks = 0;
    b.approached = false;
    delete b.fallen;
    player.riding = bike.id;
    if (b.motorbike && player.weapons) {
      const w = player.weapons,
        found = (['LEFT', 'RIGHT'] as const)
          .flatMap(side => w[side].rack.map((slot, index) => ({ side, index, id: slot.id })))
          .find(slot => !!actionTraits(slot.id)?.motorbike);
      if (found) {
        b.previousWeaponSelection = { selectedSide: w.selectedSide, left: w.LEFT.index, right: w.RIGHT.index };
        w[found.side].index = found.index;
        w.selectedSide = found.side;
      }
    }
    if (b.motorbike) this.boardCorgi(bike, player);
    this.lastOutside = { x: player.transform.x, z: player.transform.z };
    this.mountedInPark = mountedInPark;
    return { ...frame, interact: false };
  }
  /** A motorbike impact: a solid within reach ahead (two ray heights) after a sudden loss of forward travel. */
  private crashed(b: BicycleState, player: EntitySnapshot): boolean {
    const direction = { x: dCos(b.heading) * Math.sign(b.speed), y: 0, z: dSin(b.heading) * Math.sign(b.speed) };
    const flags = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS | RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC;
    const solid = [0.35, 0.9].some(y =>
      this.world.physics.world!.castRay(
        new RAPIER.Ray(
          {
            x: player.transform.x,
            y: (this.world.systems.districts?.groundHeight(player.transform.x, player.transform.z) ?? 0) + y,
            z: player.transform.z,
          },
          direction,
        ),
        survivor.radius + 0.2,
        true,
        flags,
        undefined,
        this.world.physics.playerCollider ?? undefined,
      ),
    );
    return solid;
  }
  /** A moving motorbike runs over (or knocks back) the infected in bump range, once a second each. */
  private runOver(bike: EntitySnapshot, b: BicycleState, player: EntitySnapshot): void {
    for (const infected of this.world.entities.iterate()) {
      if (
        !infected.infected ||
        infected.health.current <= 0 ||
        infected.corpse ||
        infected.hidden ||
        infected.infected.hidden ||
        this.world.tick < (this.zombieHits.get(infected.id) ?? 0)
      )
        continue;
      if (dHypot(infected.transform.x - player.transform.x, infected.transform.z - player.transform.z) > BUMP_RANGE) continue;
      this.zombieHits.set(infected.id, this.world.tick + 60);
      const resistant = !!infectedTraits(infected.archetype)?.vehicleResistant,
        runOver = Math.abs(b.speed) >= 4 && !resistant;
      const direction = { x: dCos(b.heading) * Math.sign(b.speed), z: dSin(b.heading) * Math.sign(b.speed) };
      this.world.events.emit({
        type: 'vehicle.infected-hit',
        tick: this.world.tick,
        sourceId: bike.id,
        targetId: infected.id,
        position: { ...infected.transform },
        runOver,
      });
      if (runOver) b.squashBumpAt = this.world.tick;
      this.world.systems.combat?.damage.apply({
        attackId: this.world.tick,
        actionId: bike.archetype,
        sourceId: bike.id,
        targetId: infected.id,
        origin: bike.transform,
        direction,
        base: Math.max(1, Math.abs(b.speed) * 30),
        multiplier: 1,
        type: 'vehicle',
        knockback: runOver ? 0 : 1,
        stagger: 0.5,
        ...(runOver ? { permanent: true } : {}),
      });
      if (runOver && infected.health.current <= 0) {
        infected.squashed = true;
        infected.corpse = true;
        infected.transform.y = (this.world.systems.districts?.groundHeight(infected.transform.x, infected.transform.z) ?? 0) + 0.7;
        if (infected.combat?.reaction) infected.combat.reaction.groundDeath = true;
      }
    }
  }
  /** Bicycle kinematics (steering shrinks with speed, heading changes by speed / radius, ramped speed, lean, pedal cadence); returns the speed fraction. */
  private pedal(frame: InputFrame, b: BicycleState): number {
    // Bicycle kinematics: the steering angle shrinks with speed (turn radius 1.6 m crawling, 6 m flat out), the heading changes by
    // speed / radius, so the bike never pivots on the spot; speed ramps (0 to 7 m/s in 1.5 s), brakes hard, coasts gently.
    const maxSpeed = b.motorbike ? speedMs * 1.25 : speedMs;
    const want = frame.drive ? Math.abs(frame.drive.throttle) : Math.min(1, dHypot(frame.move.x, frame.move.z)),
      r = Math.abs(b.speed) / maxSpeed;
    let target = 0,
      steerTarget = 0;
    if (frame.drive) {
      steerTarget = Math.max(-1, Math.min(1, -frame.drive.steer)); // drive.steer > 0 is the vehicle's left; the bicycle heading grows clockwise (right)
      // S brakes forward motion before reversing; A/D steer relative to the bicycle.
      const throttle = Math.max(-1, Math.min(1, frame.drive.throttle));
      target = throttle < 0 ? bicycleHandling.reverseMs * throttle : maxSpeed * throttle;
    } else if (want > 0) {
      const desired = dAtan2(frame.move.z, frame.move.x),
        err = dAtan2(dSin(desired - b.heading), dCos(desired - b.heading));
      steerTarget = Math.max(-1, Math.min(1, err / 0.7));
      // Sharp turns shed speed; a turn straight behind slows to a crawl before swinging round.
      target = maxSpeed * want * Math.max(0.3, Math.sqrt(dCos(Math.min(Math.abs(err), Math.PI / 2))));
    }
    b.steer += (steerTarget - b.steer) * Math.min(1, bicycleHandling.steeringResponse * FIXED_DT);
    const turnScale = b.motorbike ? 1.08 : 1;
    const radius = (bicycleHandling.slowTurnRadius + (bicycleHandling.fastTurnRadius - bicycleHandling.slowTurnRadius) * r) * turnScale;
    // At an obstacle, the rider can still walk the front wheel round to pull away.
    // Using only achieved speed here locks the heading forever when the capsule is stopped.
    const steeringSpeed = want > 0 ? Math.sign(b.speed || target) * Math.max(Math.abs(b.speed), 0.8) : b.speed;
    const turnRate = (b.steer * steeringSpeed) / radius;
    b.heading += turnRate * FIXED_DT;
    const accel = (accelToMs / accelS) * (b.motorbike ? 1.25 : 1),
      braking = b.speed * target < 0 || Math.abs(target) < Math.abs(b.speed);
    const change = (braking ? (want > 0 ? 9 : 3) : accel) * FIXED_DT;
    b.speed += Math.max(-change, Math.min(change, target - b.speed));
    this.lean(b, turnRate);
    if (want > 0) b.pedal += b.speed * FIXED_DT * 1.8; // cadence follows speed; freewheeling while coasting
    return b.speed / maxSpeed;
  }
  /** The motorcycle permits only a carried handgun, aimed within 100 degrees of the heading. */
  private riderAim(
    frame: InputFrame,
    b: BicycleState,
    weapon: EntitySnapshot['weapons'],
  ): { aim: InputFrame['aim']; handgunSide: 'LEFT' | 'RIGHT' | undefined } {
    const handgunSide =
      b.motorbike && weapon
        ? (['LEFT', 'RIGHT'] as const).find(side => !!actionTraits(weapon[side].rack[weapon[side].index]?.id ?? '')?.motorbike)
        : undefined;
    let aim = frame.aim;
    if (b.motorbike && handgunSide && aim && dHypot(aim.x, aim.z) > 0.01) {
      const angle = dAtan2(aim.z, aim.x),
        delta = dAtan2(dSin(angle - b.heading), dCos(angle - b.heading));
      const limited = Math.max((-100 * Math.PI) / 180, Math.min((100 * Math.PI) / 180, delta));
      aim = { x: dCos(b.heading + limited), z: dSin(b.heading + limited) };
    }
    return { aim, handgunSide };
  }
  /**
   * The rider's capsule is only 0.3 m round, but the frame reaches 0.85 m ahead of her, so a hydrant or post stopped the
   * capsule with the prop inside the front cargo box. After physics, a ridden frame that overlaps a solid is walked back along
   * its own axis (the way it came, or out of a prop it turned into) to the first clear pose and stops there. A frame that
   * cannot be cleared within 1.2 m (a bad spawn) is left alone, so the rider is never trapped.
   */
  private clearFrame(b: BicycleState, p: { x: number; z: number }): void {
    const body = this.world.physics.playerBody;
    if (!this.world.physics.world || !body) return;
    // The entity transform is copied from the body only later in the tick; the body holds this tick's pose.
    const at = body.translation();
    p.x = at.x;
    p.z = at.z;
    if (this.frameFree(p.x, p.z, b.heading)) return;
    const fx = dCos(b.heading),
      fz = dSin(b.heading);
    for (const dir of [Math.sign(b.speed) || 1, -(Math.sign(b.speed) || 1)])
      for (let d = 0.03; d <= 1.2; d += 0.03) {
        const x = p.x - fx * d * dir,
          z = p.z - fz * d * dir;
        if (!this.frameFree(x, z, b.heading)) continue;
        p.x = x;
        p.z = z;
        b.speed = 0;
        body.setTranslation({ x, y: at.y, z }, true);
        const loco = this.world.systems.player?.locomotion;
        if (loco) {
          loco.velocity.x = loco.velocity.z = 0;
        }
        return;
      }
  }
  private lean(b: BicycleState, turnRate: number): void {
    const target = Math.max(-bicycleHandling.maxLean, Math.min(bicycleHandling.maxLean, dAtan((b.speed * turnRate) / 9.81)));
    b.lean = (b.lean ?? 0) + (target - (b.lean ?? 0)) * (1 - dExp(-bicycleHandling.leanResponse * FIXED_DT));
  }
  /** Keeps the parked/ridden bicycle on the rider after physics. */
  postPhysics(): void {
    const bike = this.entity,
      b = bike?.bicycle,
      player = this.world.entities.get(1);
    if (!bike || !b || !player) return;
    // QA2-01: the parked bicycle is solid for the rider's capsule (three circles along the frame), so pushes such
    // as the lab blast can never leave the courier standing inside it.
    if (this.world.systems.player) {
      const yaw = bike.transform.yaw,
        fx = dCos(yaw),
        fz = -dSin(yaw);
      this.world.systems.player.locomotion.props = b.mounted
        ? []
        : [-0.6, 0.1, 0.7].map(along => ({
            transform: { x: bike.transform.x + fx * along, z: bike.transform.z + fz * along },
            radius: 0.3,
          }));
    }
    if (b.mounted) this.clearFrame(b, player.transform);
    if (b.mounted) {
      Object.assign(bike.transform, {
        x: player.transform.x,
        y: this.world.systems.districts?.pavingHeight(player.transform.x, player.transform.z) ?? 0,
        z: player.transform.z,
        yaw: -b.heading,
      });
      player.transform.yaw = bike.transform.yaw;
      player.riding = bike.id;
      if (b.motorbike) this.placeCorgi(bike);
    } else delete player.riding;
    // Route around parked frames too: destination clearance alone cannot stop a route
    // crossing a bike and fighting its push-out on the way to an otherwise free click.
    const nav = this.world.systems.infected?.nav,
      t = bike.transform,
      key = b.mounted ? 'mounted' : `${t.x}:${t.z}:${t.yaw}`;
    if (nav && key !== this.navPose) {
      const fx = dCos(t.yaw),
        fz = -dSin(t.yaw);
      nav.setBlocker(
        bike.id,
        {
          x: t.x + fx * 0.05,
          z: t.z + fz * 0.05,
          y: t.y + 0.4,
          halfX: Math.abs(fx) * 0.65 + 0.3,
          halfZ: Math.abs(fz) * 0.65 + 0.3,
          halfY: 0.4,
        },
        !b.mounted,
      );
      this.navPose = key;
    }
  }
  /** Full toy-scale box versus Rapier solids on level ground, plus (with `pavement`) wheel/frame margins inside one pavement polygon. */
  clearAt(x: number, z: number, heading: number, mounted = false, pavement = true): boolean {
    if (this.atNoBikeZone({ x, z })) return false;
    const nav = this.world.systems.infected?.nav;
    const fx = dCos(heading),
      fz = dSin(heading);
    const offset = mounted ? geometry.mountOffset : 0,
      ground = this.world.systems.districts?.pavingHeight(x, z) ?? 0;
    const samples = [
      geometry.minX - geometry.edgeClearance,
      geometry.rearWheel,
      0,
      geometry.frontWheel,
      geometry.maxX + geometry.edgeClearance,
    ].flatMap(a =>
      [-geometry.halfWidth - geometry.edgeClearance, 0, geometry.halfWidth + geometry.edgeClearance].map(side => ({
        x: x + fx * (a + offset) - fz * side,
        z: z + fz * (a + offset) + fx * side,
      })),
    );
    if (samples.some(p => this.inNoBikeZone(p))) return false;
    if (nav && (!nav.clear(x, z, survivor.radius + 0.1, false, this.id) || samples.some(p => !nav.clear(p.x, p.z, 0.05, false, this.id))))
      return false;
    const districts = this.world.systems.districts;
    if (
      districts &&
      ((pavement &&
        !districts.districts.some(d =>
          d.layout.surfaces.some(
            s => s.surface === 'tile' && samples.every(p => inside([p.x - d.origin[0], p.z - d.origin[1]], s.polygon)),
          ),
        )) ||
        samples.some(p => Math.abs(districts.pavingHeight(p.x, p.z) - ground) > 0.001))
    )
      return false;
    return this.frameFree(x, z, heading, offset);
  }
  /** The toy-scale frame box (plus 3 cm) overlaps no Rapier solid. */
  private frameFree(x: number, z: number, heading: number, offset = 0): boolean {
    const fx = dCos(heading),
      fz = dSin(heading),
      ground = this.world.systems.districts?.pavingHeight(x, z) ?? 0;
    const centre = (geometry.minX + geometry.maxX) / 2 + offset;
    const shape = new RAPIER.Cuboid((geometry.maxX - geometry.minX) / 2 + 0.03, geometry.height / 2, geometry.halfWidth + 0.03);
    return !this.world.physics.world!.intersectionWithShape(
      { x: x + fx * centre, y: ground + 0.01 + geometry.height / 2, z: z + fz * centre },
      { x: 0, y: dSin(-heading / 2), z: 0, w: dCos(heading / 2) },
      shape,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      this.world.physics.playerCollider!,
      undefined,
      collider => !this.world.systems.props?.rammed(collider),
    );
  }
  /** Search outward for a level, clear frame; wider rings reach pavement when dismounting in the street. */
  clearSpot(
    px: number,
    pz: number,
    heading: number,
    radii: readonly number[] = [0.9, 1.2, 1.4, 2, 3, 4, 5, 6, 8],
    mounted = false,
    pavement = true,
    accept?: (spot: Vec2) => boolean,
  ): Vec2 | null {
    for (const radius of radii)
      for (let i = 0; i < 8; i++) {
        // left of the rider first, then right, behind, ahead
        const a =
          heading +
          Math.PI / 2 +
          [0, Math.PI, Math.PI / 2, -Math.PI / 2, Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4][i];
        const x = px + dCos(a) * radius,
          z = pz + dSin(a) * radius;
        if (
          this.clearAt(x, z, heading, mounted, pavement) &&
          !this.inNoBikeZone({ x, z }) &&
          this.reachable(px, pz, x, z) &&
          (!accept || accept({ x, z }))
        )
          return { x, z };
      }
    return null;
  }
  /**
   * The spot is on the rider's side of every solid: no wall, fence or prop between her and it. A clear, level frame
   * alone is not enough; a ring search 3 m out from the gravel strip south of the fire station found free grass
   * behind the 0.27 m privacy fence (PO 10-22: "the bike is now on the other side of the fence").
   */
  private reachable(px: number, pz: number, x: number, z: number, includeBodies = false): boolean {
    const dx = x - px,
      dz = z - pz,
      d = dHypot(dx, dz),
      physics = this.world.physics.world;
    if (d < 0.05 || !physics) return true;
    const ground = this.world.systems.districts?.pavingHeight(px, pz) ?? 0,
      dir = { x: dx / d, y: 0, z: dz / d };
    const flags =
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS |
      (includeBodies ? 0 : RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC | RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC);
    // Knee and handlebar height: kerbs and low lips stay crossable, fences, railings and walls do not.
    return [0.35, 0.9].every(
      h =>
        !physics.castRay(
          new RAPIER.Ray({ x: px, y: ground + h, z: pz }, dir),
          d,
          true,
          flags,
          undefined,
          this.world.physics.playerCollider ?? undefined,
        ),
    );
  }
  private parkingSpot(
    x: number,
    z: number,
    heading: number,
    radii: readonly number[] = [0.9, 1.2, 1.4, 2, 3, 4, 5, 6, 8],
    pavement = true,
  ): (Vec2 & { heading: number }) | null {
    // Try the same orientations as the final fallback while still searching
    // beside the rider. Two diagonal-only headings can miss the narrow clear
    // strip along a fence and force the fallback frame onto the courier.
    for (const radius of radii)
      for (const direction of [heading, heading + Math.PI / 2, heading + Math.PI / 4, heading - Math.PI / 4]) {
        const fx = dCos(direction),
          fz = dSin(direction),
          margin = survivor.radius + 0.1;
        // Every candidate on the ring is tried: rejecting the ring on its first clear spot pushed the search outward,
        // past the nearest clear spots on the rider's side, until it reached ground behind a fence.
        const spot = this.clearSpot(x, z, direction, [radius], false, pavement, candidate => {
          // Installing the parked frame's nav blocker must leave the dismounted rider a clear start.
          // A safe frame behind the rider can still overlap their capsule and trap every routed step.
          const rider = this.world.entities.get(1)?.transform;
          if (
            rider &&
            Math.abs(rider.x - candidate.x - fx * 0.05) < Math.abs(fx) * 0.65 + 0.3 + margin &&
            Math.abs(rider.z - candidate.z - fz * 0.05) < Math.abs(fz) * 0.65 + 0.3 + margin
          )
            return false;
          return !this.sealsNoBikeEntrance(candidate, direction, { x, z });
        });
        if (spot) return { ...spot, heading: direction };
      }
    return null;
  }
  /**
   * A frame parked in a gate or doorway blocks the 0.5 m nav grid for the rider navigation route (a 3 m fence gap minus the
   * frame and the capsule clearance leaves only a diagonal squeeze the grid's 4-neighbour routes cannot use), so every far
   * click from inside the yard routes to the fence and the courier walks back and forth (lab forecourt, 10-09).
   * True when a no-bike zone the rider just left is routable from her without the frame but not with it.
   */
  private sealsNoBikeEntrance(spot: Vec2, heading: number, from: Vec2): boolean {
    const nav = this.world.systems.infected?.nav;
    if (!nav || this.inNoBikeZone(from)) return false;
    const fx = dCos(heading),
      fz = dSin(heading);
    const wall = {
      x: spot.x + fx * 0.05,
      z: spot.z + fz * 0.05,
      y: 0.4,
      halfX: Math.abs(fx) * 0.65 + 0.3,
      halfZ: Math.abs(fz) * 0.65 + 0.3,
      halfY: 0.4,
    };
    const start = nav.nearestCell(from.x, from.z, survivor.radius),
      route: number[] = [];
    for (const zone of this.noBikeZones) {
      const xs = zone.polygon.map(q => q.x),
        zs = zone.polygon.map(q => q.z),
        inside: number[] = [];
      if (
        dHypot(
          Math.max(Math.min(...xs) - from.x, 0, from.x - Math.max(...xs)),
          Math.max(Math.min(...zs) - from.z, 0, from.z - Math.max(...zs)),
        ) > 3.5
      )
        continue;
      // Walkable cells inside the zone (the lab yard is mostly its clinic annex: only a strip beside the fence is open).
      for (let ix = Math.min(...xs) + 0.75; ix < Math.max(...xs); ix += 1.5)
        for (let iz = Math.min(...zs) + 0.75; iz < Math.max(...zs); iz += 1.5) {
          const cell = nav.cell(ix, iz);
          if (cell >= 0 && !nav.blocked[cell] && inPolygon({ x: ix, z: iz }, zone.polygon)) inside.push(cell);
        }
      const reachable = start < 0 ? [] : inside.filter(cell => nav.path(start, cell, route, 200000));
      if (!reachable.length) continue; // not routable anyway: nothing to protect
      nav.setBlocker(this.id, wall, true);
      const open = reachable.some(cell => nav.path(start, cell, route, 200000));
      nav.setBlocker(this.id, wall, false);
      if (!open) return true;
    }
    return false;
  }
  /**
   * Parks beside the rider: on level pavement when there is some in reach, else on any clear level ground nearby, else
   * exactly where she got off. Never back to an older parking spot: that teleport read as the bike vanishing (PO 10-08).
   */
  private boardCorgi(bike: EntitySnapshot, player: EntitySnapshot): void {
    const dog = [...this.world.entities.iterate()].find(e => e.companion);
    if (!dog) return;
    dog.passengerOf = bike.id;
    this.placeCorgi(bike);
    dog.companion!.riding = true;
    dog.companion!.state = 'follow';
    Object.assign(dog.transform, { y: player.transform.y, yaw: bike.transform.yaw });
  }
  private placeCorgi(bike: EntitySnapshot): void {
    const dog = [...this.world.entities.iterate()].find(e => e.companion && e.passengerOf === bike.id);
    if (!dog || !bike.bicycle) return;
    const h = bike.bicycle.heading,
      side = 0.69,
      along = 0.126;
    Object.assign(dog.transform, {
      x: bike.transform.x + dCos(h) * along - dSin(h) * side,
      y: bike.transform.y + 0.12,
      z: bike.transform.z + dSin(h) * along + dCos(h) * side,
      yaw: bike.transform.yaw,
    });
    this.world.spatial.set(dog.id, dog.transform.x, dog.transform.z);
  }
  private unboardCorgi(bike: EntitySnapshot): void {
    const dog = [...this.world.entities.iterate()].find(e => e.companion && e.passengerOf === bike.id);
    if (!dog) return;
    delete dog.passengerOf;
    delete dog.companion!.riding;
    const h = bike.bicycle!.heading,
      side = 1.05;
    Object.assign(dog.transform, {
      x: bike.transform.x - dSin(h) * side,
      z: bike.transform.z + dCos(h) * side,
      yaw: bike.transform.yaw,
    });
    dog.transform.y =
      this.world.systems.districts?.groundBelow(dog.transform.x, dog.transform.z, bike.transform.y + 0.5) ?? bike.transform.y;
    this.world.spatial.set(dog.id, dog.transform.x, dog.transform.z);
  }
  /** Steps the rider off and parks the bike beside her (`E`, death, no-bike zone; scripted scenes needing her on foot). */
  dismount(bike: EntitySnapshot, player: EntitySnapshot, at?: Vec2, crash = false): void {
    const b = bike.bicycle!;
    b.mounted = false;
    b.speed = 0;
    b.steer = 0;
    b.lean = 0;
    b.armed = false;
    b.lockUntil = this.world.tick + 18;
    if (b.motorbike) stopEngine(this.world, bike.id);
    if (b.motorbike) this.unboardCorgi(bike);
    if (b.motorbike && player.weapons && b.previousWeaponSelection) {
      // The rack can be replaced while she rides (a checkpoint restore or a mission loadout): an index
      // from the old rack would select nothing and crash the next input, so it only returns when it still exists.
      const w = player.weapons,
        saved = b.previousWeaponSelection,
        valid = (side: 'LEFT' | 'RIGHT', index: number) => (index === -1 ? side === 'LEFT' : index >= 0 && index < w[side].rack.length);
      if (valid('LEFT', saved.left)) w.LEFT.index = saved.left;
      if (valid('RIGHT', saved.right)) w.RIGHT.index = saved.right;
      if (valid('LEFT', saved.left) && valid('RIGHT', saved.right)) w.selectedSide = saved.selectedSide;
      delete b.previousWeaponSelection;
    }
    delete player.riding;
    const x = at?.x ?? player.transform.x,
      z = at?.z ?? player.transform.z;
    const spot = crash
      ? (this.parkingSpot(x, z, b.heading, CRASH_RADII, false) ?? this.crashSpot(x, z, b.heading))
      : (this.parkingSpot(x, z, b.heading) ?? this.parkingSpot(x, z, b.heading, CRASH_RADII, false));
    // Last resort, exactly where she got off: turn the frame until it clears every solid. Kept on her old heading, a
    // diagonal frame in the pocket between the fire-station curb and the fence poked through the fence and its push-out
    // circles shoved the courier to the far side.
    const turns = [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4].map(t => b.heading + t);
    const turned = spot ? null : (turns.find(h => this.clearAt(x, z, h, false, false)) ?? turns.find(h => this.frameFree(x, z, h)));
    const p = spot ?? { x, z, heading: turned ?? b.heading };
    b.heading = p.heading;
    Object.assign(bike.transform, { x: p.x, z: p.z, y: this.world.systems.districts?.pavingHeight(p.x, p.z) ?? 0, yaw: -b.heading });
    this.world.systems.player!.locomotion.reset();
  }
  /** Crowded street: any spot beside the rider whose frame is free of solids, even on a kerb or touching her capsule. */
  private crashSpot(x: number, z: number, heading: number): (Vec2 & { heading: number }) | null {
    const nav = this.world.systems.infected?.nav;
    for (const radius of CRASH_RADII)
      for (let i = 0; i < 8; i++) {
        const a = heading + Math.PI / 2 + (i * Math.PI) / 4,
          px = x + dCos(a) * radius,
          pz = z + dSin(a) * radius;
        if (!this.inNoBikeZone({ x: px, z: pz }) && (!nav || nav.clear(px, pz, 0.3, false, this.id)) && this.reachable(x, z, px, pz))
          return { x: px, z: pz, heading };
      }
    return null;
  }
  /** An infected bumps the rider: she stumbles off and the bike tips over on the side away from her. */
  private knockOff(bike: EntitySnapshot, player: EntitySnapshot): void {
    this.dismount(bike, player, undefined, true);
    const t = bike.transform,
      side = (player.transform.x - t.x) * dSin(t.yaw) + (player.transform.z - t.z) * dCos(t.yaw);
    bike.bicycle!.fallen = { at: this.world.tick, side: side > 0 ? -1 : 1 };
    if (player.combat) player.combat.staggerUntil = Math.max(player.combat.staggerUntil, this.world.tick + STUMBLE_TICKS);
  }
}

/** Test-only seam: the same Bicycle typed with its private members exposed, so tests can drive them directly.
 * Production code must not import it (eslint: `testInternals` imports are allowed in tests/ only). */
export const testInternals = (target: Bicycle) =>
  target as unknown as { mountedInPark: Bicycle['mountedInPark']; lastOutside: Bicycle['lastOutside'] };
