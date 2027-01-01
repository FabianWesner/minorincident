import type { Vec2 } from '../../core/maths';
import { action, actionTraits } from '../../data/actions/catalog';
import { minigun, type GunPlacement } from '../../data/minigun';
import { emptyInput, type InputFrame } from '../../core/InputFrame';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { Minigun, type MinigunSnapshot } from './Minigun';
import { Rng } from '../../core/Rng';
import { Status } from '../status/Status';
import { dCos, dSin, dHypot, dAtan2, dTan } from '../../core/deterministicMath';
import { worldFlag } from '../level/worldFlags';

const turnBetween = (from: number, to: number): number => dAtan2(dSin(to - from), dCos(to - from));
const limit = (value: number, most: number): number => Math.max(-most, Math.min(most, value));

interface MountedGunSnapshot extends MinigunSnapshot {
  mounted: boolean;
}
/**
 * E32 §5.7: the player-manned rotary minigun. The mount is an interact press next to the gun (the same key as every device
 * and the same touch button), the gunner then stands on the gun's seat, aims with the usual aim input and fires with either fire button
 * (mouse button, J/K, touch). Leaving frees the hands in one tick and her feet within half a second: the interact press again, or choosing any weapon slot; the interact press leaves the
 * player with the rocket launcher selected and ready, a slot choice with that slot. Death and stuns also drop the player off the gun.
 * `Minigun` owns spin/heat and keeps running while nobody is on the gun, so remounting never resets heat. Rounds are hitscan through
 * the combat `HitQuery`, hurt through `Damage` (so the Mega Alpha's 90% floor and shared stagger cooldown apply untouched) and are
 * announced with `combat.attack`, which the existing tracer, muzzle and noise presentation consumes.
 */
export class MountedGun {
  readonly gun = new Minigun();
  mounted = false;
  /** Unit aim direction on the ground plane (sim axes: x forward, z; yaw = -atan2(z, x)). */
  readonly aim: Vec2;
  /** Barrel pitch in radians, derived from the target under the aimed yaw. */
  elevation = 0;
  private trigger = false;
  /** Where the gunner stood when she mounted: the dismount steps back there (a spot she reached on foot, so it is free). */
  private readonly from = { x: 0, y: 0, z: 0 };
  /** Ticks left of the steps back there; the hands are free already. */
  private away = 0;
  private interactHeld = false;
  private attackId = 1_000_000;
  private readonly origin = { x: 0, y: 0, z: 0 };
  constructor(
    private readonly world: SimWorld,
    readonly placement: GunPlacement,
  ) {
    this.aim = { x: dCos((placement.yaw * Math.PI) / 180), z: -dSin((placement.yaw * Math.PI) / 180) };
  }
  /** Gunner's body-centre height on the ring of boards round the gun. */
  private get seatY(): number {
    return this.placement.y + 0.7 + minigun.stepM;
  }
  /** How near she is to her place behind the grips: 0 from a step away, 1 there. */
  get arrival(): number {
    const p = this.world.entities.get(1)!.transform,
      seat = this.seat();
    return Math.max(0, 1 - dHypot(p.x - seat.x, p.z - seat.z) / minigun.triggerReachM);
  }
  /** Heat as the HUD reads it: 0..1 plus whether the gun is locked out. */
  get heat(): number {
    return this.gun.heat;
  }
  get locked(): boolean {
    return this.gun.locked;
  }
  /** Planar distance from the player to the gun. */
  distance(): number {
    const p = this.world.entities.get(1)!.transform;
    return dHypot(p.x - this.placement.x, p.z - this.placement.z);
  }
  /** The player stands close enough (planar), alive, on foot and free to act. The level owns how she reaches a deck (stair support heights). */
  canMount(): boolean {
    const w = this.world,
      p = w.entities.get(1);
    if (
      !p ||
      p.health.current <= 0 ||
      w.systems.vehicles?.active != null ||
      w.systems.vehicles?.bicycle.riding ||
      w.storyLock ||
      Status.stunned(p, w.tick)
    )
      return false;
    // On the deck, not on the street below it (a deck gun is 3 m up).
    return this.distance() <= minigun.mountRadiusM && Math.abs(p.transform.y - 0.7 - this.placement.y) <= 1.2;
  }
  /** Gunner position for a given aim: behind the pivot, on the deck. */
  private seat(): { x: number; z: number } {
    return { x: this.placement.x - this.aim.x * minigun.seatBackM, z: this.placement.z - this.aim.z * minigun.seatBackM };
  }
  /** Muzzle in world metres for the current aim (sim origin of every round). */
  muzzle(out = { x: 0, y: 0, z: 0 }): { x: number; y: number; z: number } {
    const reach = dCos(this.elevation) * minigun.muzzleForwardM;
    out.x = this.placement.x + this.aim.x * reach;
    out.z = this.placement.z + this.aim.z * reach;
    out.y = this.placement.y + minigun.muzzleHeightM + dSin(this.elevation) * minigun.muzzleForwardM;
    return out;
  }
  /**
   * Input phase, once per tick: handles the mount/dismount presses and returns the frame the rest of the sim sees. While mounted that
   * is an inert frame (no steps, no carried-weapon fire, no click commands); the raw frame carries the trigger and aim.
   */
  intent(raw: InputFrame, frame: InputFrame): InputFrame {
    const w = this.world,
      pressed = raw.interact && !this.interactHeld;
    this.interactHeld = raw.interact;
    if (this.mounted && !this.stillManned()) this.leave(false);
    if (!this.mounted) {
      this.trigger = false;
      if (pressed && !w.systems.interactables?.activeId && this.canMount()) this.mount();
      else return this.stepAway(frame);
    } else if (pressed) {
      this.leave(true);
      return frame;
    } else if (this.leaveByChoice(raw)) {
      this.leave(false);
      return frame;
    }
    // Mounted: aim, trigger, inert frame.
    const aim =
      raw.aim && dHypot(raw.aim.x, raw.aim.z) > 0
        ? raw.aim
        : raw.aimPoint
          ? { x: raw.aimPoint.x - this.placement.x, z: raw.aimPoint.z - this.placement.z }
          : null;
    if (aim) {
      const length = dHypot(aim.x, aim.z);
      if (length > 1e-6) {
        const now = dAtan2(this.aim.z, this.aim.x),
          to = now + limit(turnBetween(now, dAtan2(aim.z, aim.x)), minigun.turnPerS / 60);
        this.aim.x = dCos(to);
        this.aim.z = dSin(to);
      }
    }
    this.trigger = this.arrival > 0 && (raw.left.down || raw.left.held || raw.right.down || raw.right.held);
    w.controls.reset();
    this.pose();
    const inert = emptyInput();
    inert.pause = raw.pause;
    inert.aim = { ...this.aim };
    inert.aimSource = raw.aimSource;
    return inert;
  }
  private stillManned(): boolean {
    const p = this.world.entities.get(1)!;
    return p.health.current > 0 && !Status.stunned(p, this.world.tick) && this.world.systems.vehicles?.active == null;
  }
  /** An explicit weapon choice (number key, wheel, Q, HUD or touch slot) hands the hands back to the carried weapons. */
  private leaveByChoice(raw: InputFrame): boolean {
    return !!raw.selectedSlot || raw.selectedActiveSlot !== undefined || raw.selector !== 0 || !!raw.selectorActive || !!raw.swapLast;
  }
  private mount(): void {
    const w = this.world,
      t = w.entities.get(1)!.transform;
    this.from.x = t.x;
    this.from.y = t.y;
    this.from.z = t.z;
    this.mounted = true;
    this.away = 0;
    w.controls.reset();
    w.events.emit({ type: 'mounted-gun.mounted', tick: w.tick, sourceId: 1, heat: this.gun.heat });
  }
  /** `rocket`: the quick dismount hands the player the rocket launcher, ready. */
  private leave(rocket: boolean): void {
    const w = this.world;
    if (!this.mounted) return;
    this.mounted = false;
    this.trigger = false;
    if (this.stillManned()) this.away = minigun.dismountMaxTicks - 6;
    else this.place(this.from.x, this.from.y, this.from.z);
    w.systems.player?.locomotion.reset();
    if (rocket) this.equipRocket();
    w.events.emit({ type: 'mounted-gun.dismounted', tick: w.tick, sourceId: 1, heat: this.gun.heat, rocket });
  }
  /** Selects the rocket launcher in whichever rack carries it; no swap delay, no cooldown change. Nothing happens without one. */
  equipRocket(): boolean {
    const loadout = this.world.systems.combat?.runner.loadout;
    if (!loadout) return false;
    for (const side of ['LEFT', 'RIGHT'] as const) {
      const index = loadout.state[side].rack.findIndex(s => !!actionTraits(s.id)?.rocket);
      if (index >= 0) {
        loadout.state.selectedSide = side;
        loadout.state[side].index = index;
        loadout.state[side].swapUntil = 0;
        return true;
      }
    }
    return false;
  }
  /** `jump`: no picture may lie between the two places. */
  private place(x: number, y: number, z: number, jump = true): void {
    const w = this.world,
      p = w.entities.get(1)!,
      body = w.physics.playerBody!;
    p.transform.x = x;
    p.transform.z = z;
    p.transform.y = y;
    body.setTranslation({ x, y, z }, true);
    body.setNextKinematicTranslation({ x, y, z });
    w.spatial.set(1, x, z);
    if (jump && w.previousPlayer) Object.assign(w.previousPlayer, { x, y, z });
  }
  /** One tick of her steps round the gun to an angle and a distance from it; never through the gun. */
  private stepRound(angle: number, radius: number, y: number, mps: number): void {
    const { previousPlayer } = this.world,
      t = this.world.entities.get(1)!.transform,
      dx = t.x - this.placement.x,
      dz = t.z - this.placement.z,
      far = dHypot(dx, dz);
    // Nothing else notes where the gunner was a tick ago.
    if (previousPlayer) Object.assign(previousPlayer, t);
    const now = far > 0.05 ? dAtan2(dz, dx) : angle,
      outside = Math.max(far, minigun.seatBackM);
    const to = now + limit(turnBetween(now, angle), mps / outside / 60),
      r = far + limit(radius - far, mps / 60);
    this.place(this.placement.x + dCos(to) * r, t.y + limit(y - t.y, 2.2 / 60), this.placement.z + dSin(to) * r, false);
  }
  /** After the dismount she steps back to where she came from; only her feet are busy. */
  private stepAway(frame: InputFrame): InputFrame {
    if (!this.away) return frame;
    const { from, placement, world } = this,
      t = world.entities.get(1)!.transform;
    if (--this.away && this.stillManned()) {
      const dx = from.x - placement.x,
        dz = from.z - placement.z;
      this.stepRound(dAtan2(dz, dx), dHypot(dx, dz), from.y, 9);
      if (dHypot(t.x - from.x, t.z - from.z) < 0.05 && Math.abs(t.y - from.y) < 0.02) this.away = 0;
    } else this.place(from.x, from.y, from.z);
    world.systems.player?.locomotion.reset();
    return { ...frame, move: { x: 0, z: 0 } };
  }
  /** Brings the gunner behind the grips and keeps her there, facing the gun. */
  private pose(): void {
    const w = this.world,
      p = w.entities.get(1)!;
    this.stepRound(
      dAtan2(-this.aim.z, -this.aim.x),
      minigun.seatBackM,
      this.seatY,
      this.arrival > 0.5 ? minigun.gunnerMps : minigun.boardMps,
    );
    const dx = this.placement.x - p.transform.x,
      dz = this.placement.z - p.transform.z;
    p.transform.yaw = this.arrival > 0.8 ? -dAtan2(this.aim.z, this.aim.x) : -dAtan2(dz, dx);
    w.systems.player?.locomotion.reset();
    w.systems.player?.act('shoot', w.tick, this.gun.spin > 0.05 || this.trigger ? 6 : 2);
  }
  /** Combat phase, once per tick: spin/heat step and the rounds it releases. */
  update(): void {
    const w = this.world,
      rounds = this.gun.step(this.mounted && this.trigger && !worldFlag(w, 'hostilesCalmed'));
    if (!rounds) return;
    const id = ++this.attackId,
      spread = (action(minigun.actionId).spread * Math.PI) / 180,
      angle = dAtan2(this.aim.z, this.aim.x) + (new Rng(w.seed, `mounted-gun:${id}`).next() - 0.5) * spread;
    const pivot = { x: this.placement.x, y: this.placement.y + minigun.muzzleHeightM, z: this.placement.z };
    minigunRound(w, id, pivot, angle, minigun.muzzleForwardM, elevation => {
      this.elevation = elevation;
      return this.muzzle(this.origin);
    });
  }
  snapshot(): MountedGunSnapshot {
    return { ...this.gun.snapshot(), mounted: this.mounted };
  }
  /** Checkpoint reload: heat comes back, the player is not on the gun (the checkpoint position owns where she stands). */
  restore(s: MountedGunSnapshot): void {
    this.gun.restore(s);
    this.away = 0;
    this.mounted = false;
    this.trigger = false;
  }
}

/**
 * One rotary-minigun round (`weapon.rotary-minigun`) shared by the manned deck gun and a vehicle-mounted gun: the barrel pitches onto
 * the first body on the bearing, then the round is a hitscan from the muzzle through `HitQuery`, a destruction strike, the
 * `combat.attack` announcement (tracer, muzzle flash) with one noise per two rounds, and the hit through `Damage`.
 * `muzzleAt` receives the elevation and returns the muzzle in world metres. Returns the target hit, if any.
 */
export function minigunRound(
  w: SimWorld,
  id: number,
  pivot: { x: number; y: number; z: number },
  angle: number,
  forwardM: number,
  muzzleAt: (elevation: number) => { x: number; y: number; z: number },
  excluded?: ReadonlySet<number>,
): EntitySnapshot | null {
  const def = action(minigun.actionId),
    combat = w.systems.combat;
  if (!combat) return null;
  const direction = { x: dCos(angle), y: 0, z: dSin(angle) },
    p = w.entities.get(1)!;
  const aimed = combat.query.ray(1, pivot, direction, def.range + forwardM, excluded, true);
  const elevation = aimed ? dAtan2(aimed.transform.y - pivot.y, dHypot(aimed.transform.x - pivot.x, aimed.transform.z - pivot.z)) : 0;
  direction.y = dTan(elevation);
  const muzzle = muzzleAt(elevation),
    target = combat.query.ray(1, muzzle, direction, def.range, excluded);
  const reach = target
    ? Math.max(0, dHypot(target.transform.x - muzzle.x, target.transform.z - muzzle.z) - (target.combat?.radius ?? 0.4))
    : def.range;
  combat.scenery.ray(def.id, muzzle, direction, Math.min(reach, combat.query.clearDistance(muzzle, direction, reach) + 0.6));
  if (w.systems.destruction?.strike(def.id, def.damage * (p.combat?.damageMultiplier ?? 1), muzzle, direction, reach)) return null;
  w.events.emit({
    type: 'combat.attack',
    tick: w.tick,
    attackId: id,
    actionId: def.id,
    combo: 0,
    sourceId: 1,
    side: 'LEFT',
    position: { x: muzzle.x, y: muzzle.y, z: muzzle.z, yaw: -angle },
    direction,
  });
  // One audible report per two rounds: the noise service plays one voice per event.
  if (id % 2 === 0) combat.effects.noise({ x: muzzle.x, z: muzzle.z }, def.noiseRadius, 'weapon.machine-gun', 1, 'ranged');
  if (!target) return null;
  const dx = target.transform.x - muzzle.x,
    dz = target.transform.z - muzzle.z,
    distance = dHypot(dx, dz) || 1;
  combat.damage.apply({
    attackId: id,
    actionId: def.id,
    sourceId: 1,
    targetId: target.id,
    origin: { x: muzzle.x, z: muzzle.z },
    direction: { x: dx / distance, z: dz / distance },
    base: def.damage,
    multiplier: p.combat?.damageMultiplier ?? 1,
    type: 'bullet',
    radius: def.range,
    spread: def.spread,
    knockback: def.knockback,
    stagger: def.stagger,
  });
  return target;
}
