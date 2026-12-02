/** APC boarders and hull contact ledgers, including durability costs for infected and obstacles. */
import { apcDurability, apcFloor } from '../../data/vehicles';
import { infectedTraits } from '../../data/infected';
import { sideOf } from '../../core/agent';
import { keyedId } from '../world/AgentKeys';
import { dCos, dSin, dHypot, dAtan2 } from '../../core/deterministicMath';
import { Status } from '../status/Status';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { Vehicles } from './Vehicles';
import type { Car, VehicleState } from './types';

export class ApcContacts {
  private readonly infectedNeighbors: number[] = [];
  private readonly hullAttackers: EntitySnapshot[] = [];
  constructor(
    private readonly world: SimWorld,
    private readonly vehicles: Vehicles,
    private readonly controls: { operable(car: Car): boolean; release(car: Car): void; squashBump(car: Car): void },
  ) {}
  /** E31: every active infected contact costs durability, with independent aware hull attacks. */
  infected(car: Car): void {
    if (!this.controls.operable(car)) return;
    const tuning = apcDurability,
      tick = this.world.tick,
      p = car.entity.transform,
      speed = car.physics.speed;
    const state = car.entity.vehicle!;
    const livingOccupant = (id: number) => {
      const e = this.world.entities.get(id);
      return !!e && e.health.current > 0 && !e.infected;
    };
    const occupied =
      (state.driver !== null && livingOccupant(state.driver)) ||
      state.passengers?.some(p => p.phase === 'seated' && livingOccupant(p.id)) === true;
    const boarders = (state.apcBoarders ??= {});
    const boarderTypes = ['infected.runner', 'infected.sprinter', 'infected.crawler', 'infected.dog', 'infected.lion'];
    const boarderLimit = car.entity.health.current <= car.entity.health.max * 0.25 ? 8 : 6;
    // A quick steering snap, a hull scrape, or the handbrake throws attackers
    // clear. Boarders stay visibly attached while they climb before biting.
    const throwingBoarders = (speed > 2 && Math.abs(car.physics.body.angvel().y) > 0.35) || (car.physics.intent.handbrake && speed > 2);
    if (throwingBoarders) this.controls.release(car);
    const ledger = (car.entity.vehicle!.apcContacts ??= { sequence: 0, infected: {} });
    const c = dCos(p.yaw),
      s = dSin(p.yaw);
    // Spatial broad phase stays local even when the crossing owns many distant entities.
    this.world.spatial.query(
      { x: p.x, z: p.z, r: dHypot(car.physics.def.length / 2, car.physics.def.width / 2) + tuning.surroundReach + speed / 60 },
      this.infectedNeighbors,
    );
    this.hullAttackers.length = 0;
    const a: ApcTick = {
      car,
      tuning,
      tick,
      p,
      speed,
      state,
      occupied,
      boarders,
      boarderTypes,
      boarderLimit,
      throwingBoarders,
      ledger,
      c,
      s,
    };
    let quadrants = 0;
    for (const id of this.infectedNeighbors) {
      if (!this.controls.operable(car)) break;
      quadrants |= this.apcNeighbor(a, id);
    }
    this.apcClimbers(a);
    let quadrantCount = 0;
    for (let bits = quadrants; bits; bits >>= 1) quadrantCount += bits & 1;
    const attackable =
      speed < tuning.stoppedSpeed || (this.hullAttackers.length >= tuning.surroundCount && quadrantCount >= tuning.surroundQuadrants);
    this.apcRearm(a, attackable);
    if (!attackable) return;
    this.apcAttacks(a);
  }
  /** One infected near the APC: boarding, ram/contact billing and the hull-attack candidacy; returns its quadrant bit (0 if none). */
  private apcNeighbor(a: ApcTick, id: number): number {
    const { car, tuning, tick, p, occupied, c, s } = a;
    const target = this.world.entities.get(id)!;
    // A body in flight (thrown, or a leaper mid-pounce) is not on the road: no ram, contact or grab until it lands.
    if (
      target.kind !== 'infected' ||
      target.hidden ||
      target.infected?.hidden ||
      target.infected?.thrownBy !== undefined ||
      (target.health.current <= 0 && (target.infected?.recoverAt ?? -1) < 0)
    )
      return 0;
    const distance = car.physics.hullDistance(target.transform.x, target.transform.z),
      radius = target.combat?.radius ?? 0.4;
    const dx = target.transform.x - p.x,
      dz = target.transform.z - p.z;
    this.apcTryBoard(a, target, distance, radius, dx, dz);
    if (target.attachedTo === car.entity.id) return 0;
    if (distance <= radius + 0.002) this.apcRam(a, target, dx, dz);
    const brain = target.infected;
    const aware = brain && ['alerted', 'chase', 'attack', 'attracted', 'bite'].includes(brain.state);
    // Awareness of a nearby human is not an order to attack an empty hull.
    // Keep contact damage, but direct attacks pursue the vehicle's occupants.
    if (
      !occupied ||
      target.health.current <= 0 ||
      !aware ||
      Status.stunned(target, tick) ||
      distance > tuning.surroundReach ||
      !this.world.systems.combat?.query.visible(target.transform, p)
    )
      return 0;
    this.hullAttackers.push(target);
    return 1 << ((dx * c - dz * s >= 0 ? 1 : 0) + (dx * s + dz * c >= 0 ? 2 : 0));
  }
  /** An infected alongside an occupied armoured floor climbs on (limited boarders, spaced, never while the APC throws them off). */
  private apcTryBoard(a: ApcTick, target: EntitySnapshot, distance: number, radius: number, dx: number, dz: number): void {
    const { car, tick, state, occupied, boarders, boarderTypes, boarderLimit, throwingBoarders, ledger, c, s } = a;
    const id = target.id;
    const alongside =
      Math.abs(dx * s + dz * c) >= car.physics.def.width / 2 - 0.2 && Math.abs(dx * c - dz * s) < car.physics.def.length / 2 - 0.4;
    if (
      state.floor &&
      occupied &&
      alongside &&
      !target.attachedTo &&
      target.health.current > 0 &&
      !Status.stunned(target, tick) &&
      !throwingBoarders &&
      boarderTypes.includes(target.archetype) &&
      distance <= radius + 0.2 &&
      state.attached.length < boarderLimit &&
      tick >= (state.nextBoardAt ?? 0)
    ) {
      state.attached.push(target.id);
      target.attachedTo = car.entity.id;
      if (state.boardSpacing) state.nextBoardAt = tick + state.boardSpacing;
      boarders[target.id] = { startedAt: tick, nextHit: tick + 180, side: dx * s + dz * c >= 0 ? 1 : -1 };
      const contact = (ledger.infected[id] ??= { contactId: null, separatedAt: null, windupAt: null, attackId: null, cooldownUntil: 0 });
      if (contact.contactId === null) {
        contact.contactId = ++ledger.sequence;
        this.apcHit(car, target, 'contact', contact.contactId, null);
      }
      this.world.events.emit({ type: 'vehicle.grabbed', tick, sourceId: car.entity.id, targetId: target.id });
    }
  }
  /** Exact hull contact: ram timer, sideways nudge, contact billing, the forward rolling floor and E09 mass damage. */
  private apcRam(a: ApcTick, target: EntitySnapshot, dx: number, dz: number): void {
    const { car, tick, p, speed, state, occupied, ledger, c, s } = a;
    const id = target.id;
    let contact = ledger.infected[id];
    if (car.entity.vehicle!.driver !== null && car.physics.intent.throttle > 0 && !car.physics.intent.brake)
      state.ramImpactUntil = tick + 300;
    // Clear living bodies and persistent corpses sideways every overlap tick; damage knockback is one-shot and can be
    // obstructed by a shoulder-to-shoulder horde, while this swept nudge lets the APC keep a lane through the pile.
    const pushSide = dx * s + dz * c >= 0 ? 1 : -1;
    const resistantBody = !!infectedTraits(target.archetype)?.vehicleResistant;
    const runOverContact =
      occupied &&
      (speed > 0.25 || (car.physics.intent.throttle !== 0 && !car.physics.intent.brake)) &&
      target.health.current > 0 &&
      !resistantBody;
    if (!runOverContact) this.world.knockback.apply(target, { x: s * pushSide, z: c * pushSide }, 0.12);
    contact ??= ledger.infected[id] = { contactId: null, separatedAt: null, windupAt: null, attackId: null, cooldownUntil: 0 };
    contact.separatedAt = null;
    if (contact.contactId === null) {
      contact.contactId = ++ledger.sequence;
      this.apcHit(car, target, 'contact', contact.contactId, null);
    }
    // A battering ram cannot be pinned by overlapping bodies. Keep a forward rolling floor while throttle is held;
    // the ordinary drivetrain still controls acceleration, braking and steering outside contact.
    if (car.physics.intent.throttle > 0 && !car.physics.intent.brake) {
      const velocity = car.physics.body.linvel(),
        rollingFloor = Math.min(car.physics.def.topSpeed * 0.9, car.physics.def.topSpeed * car.physics.speedCap);
      if (speed < rollingFloor) car.physics.body.setLinvel({ x: c * rollingFloor, y: velocity.y, z: -s * rollingFloor }, true);
    }
    // E09 mass damage is independent of contact billing, so accelerating through an overlap still rams.
    if ((speed >= 4 || runOverContact) && this.controls.operable(car) && tick >= (car.hits.get(id) ?? 0)) {
      car.hits.set(id, tick + 60);
      const runOver = runOverContact;
      if (runOver) this.controls.squashBump(car);
      this.world.systems.combat?.damage.apply({
        attackId: contact.contactId!,
        actionId: car.entity.archetype,
        sourceId: car.entity.id,
        targetId: id,
        origin: p,
        direction: { x: s * pushSide, z: c * pushSide },
        base: Math.max(speed, 4) * 30 * car.physics.def.ramStrength,
        multiplier: 1,
        type: 'vehicle',
        knockback: runOver ? 0 : infectedTraits(target.archetype)?.bracesRam ? 5 : 3,
        stagger: 0.5,
        ...(runOver ? { permanent: true } : {}),
      });
      if (runOver && target.health.current <= 0) {
        target.squashed = true;
        target.corpse = true;
        target.transform.y = (this.world.systems.districts?.groundHeight(target.transform.x, target.transform.z) ?? 0) + 0.7;
        if (target.combat?.reaction) target.combat.reaction.groundDeath = true;
      }
    }
  }
  /** Boarders climb the hull side by slot and bite the occupants once a second after the climb. */
  private apcClimbers(a: ApcTick): void {
    const { car, tick, p, state, occupied, boarders } = a;
    for (let i = state.attached.length - 1; i >= 0; i--) {
      const id = state.attached[i],
        target = this.world.entities.get(id),
        climb = boarders[id];
      if (!target || !climb || target.health.current <= 0) {
        if (target) delete target.attachedTo;
        state.attached.splice(i, 1);
        delete boarders[id];
        continue;
      }
      const side = climb.side ?? sideOf(keyedId(this.world.entities, id)),
        slot = Math.floor(i / 2),
        localX = -car.physics.def.length * 0.25 + slot * 0.65;
      target.transform.x = p.x + dCos(p.yaw) * localX + dSin(p.yaw) * side * (car.physics.def.width / 2 + 0.12);
      target.transform.z = p.z - dSin(p.yaw) * localX + dCos(p.yaw) * side * (car.physics.def.width / 2 + 0.12);
      target.transform.y = p.y + 0.1 + 0.7 * Math.min(1, (tick - climb.startedAt) / 180);
      this.world.spatial.set(id, target.transform.x, target.transform.z);
      target.transform.yaw = -dAtan2(p.z - target.transform.z, p.x - target.transform.x);
      target.infected!.state = 'attack';
      if (tick < climb.startedAt + 180 || tick >= climb.nextHit - 36) target.infected!.until = climb.nextHit;
      target.combat!.attacking = tick >= climb.nextHit - 36;
      if (occupied && tick >= climb.nextHit) {
        const player = this.world.entities.get(1)!;
        // Hatch boarders bypassed Damage.apply, so the god cheat (and the inspection ghost) did not protect the courier.
        if (player.health.current > 0 && !player.hidden && !this.world.systems.combat?.damage.god && !this.world.debug.inspectionGhost)
          this.world.systems.player?.damage(10, tick, true);
        climb.nextHit = tick + 60;
      }
    }
  }
  /** Re-arms contacts only after a full separation window, including targets outside the broad phase. */
  private apcRearm(a: ApcTick, attackable: boolean): void {
    const { car, tuning, tick, ledger } = a;
    for (const key of Object.keys(ledger.infected)) {
      const id = Number(key),
        contact = ledger.infected[id],
        target = this.world.entities.get(id);
      if (!target || target.kind !== 'infected' || (target.health.current <= 0 && (target.infected?.recoverAt ?? -1) < 0)) {
        delete ledger.infected[id];
        continue;
      }
      const gap = car.physics.hullDistance(target.transform.x, target.transform.z) - (target.combat?.radius ?? 0.4);
      if (gap >= tuning.separation) {
        contact.separatedAt ??= tick;
        if (tick - contact.separatedAt >= tuning.separationTicks) contact.contactId = null;
      } else contact.separatedAt = null;
      if (!attackable || !this.hullAttackers.includes(target) || gap + (target.combat?.radius ?? 0.4) > tuning.reach) {
        contact.windupAt = contact.attackId = null;
        if (contact.contactId === null && tick >= contact.cooldownUntil) delete ledger.infected[id];
      }
    }
  }
  /** Hull attacks of a surrounded or stopped APC: wind-up, then the hit. */
  private apcAttacks(a: ApcTick): void {
    const { car, tuning, tick, ledger } = a;
    for (const target of this.hullAttackers) {
      if (!this.controls.operable(car)) break;
      if (car.physics.hullDistance(target.transform.x, target.transform.z) > tuning.reach) continue;
      const contact = (ledger.infected[target.id] ??= {
        contactId: null,
        separatedAt: null,
        windupAt: null,
        attackId: null,
        cooldownUntil: 0,
      });
      if (contact.windupAt === null && tick >= contact.cooldownUntil) {
        contact.windupAt = tick;
        contact.attackId = ++ledger.sequence;
        this.world.events.emit({
          type: 'vehicle.attack-windup',
          tick,
          sourceId: car.entity.id,
          targetId: target.id,
          attackId: contact.attackId,
          hitAt: tick + tuning.windupTicks,
        });
      }
      if (contact.windupAt !== null && tick - contact.windupAt >= tuning.windupTicks) {
        this.apcHit(car, target, 'attack', null, contact.attackId);
        contact.windupAt = contact.attackId = null;
        contact.cooldownUntil = tick + tuning.cooldownTicks;
      }
    }
  }
  /** Obstacle and wreck contact onsets cost 10 durability each, with the infected separation rule; aliases of one wreck bill once. */
  floorContacts(car: Car): void {
    const p = car.entity.transform,
      def = car.physics.def,
      c = dCos(p.yaw),
      s = dSin(p.yaw);
    const ledger = (car.entity.vehicle!.apcContacts ??= { sequence: 0, infected: {} });
    const book = (ledger.obstacles ??= {});
    const seen = new Set<number>();
    const note = (id: number, gap: number): void => {
      seen.add(id);
      let entry = book[id];
      if (gap <= apcFloor.obstacleContactGap) {
        entry ??= book[id] = { contactId: null, separatedAt: null };
        entry.separatedAt = null;
        if (entry.contactId === null) {
          entry.contactId = ++ledger.sequence;
          this.apcHit(car, { id }, 'obstacle', entry.contactId, null);
          if (car.physics.speed > 3 && car.entity.vehicle!.attached.length) this.controls.release(car);
        }
      } else if (entry && gap >= apcDurability.separation) {
        entry.separatedAt ??= this.world.tick;
        if (this.world.tick - entry.separatedAt >= apcDurability.separationTicks) delete book[id];
      } else if (entry) entry.separatedAt = null;
    };
    // Axis-aligned prop/wreck box against the oriented hull, as in impacts(); the gap is the larger per-axis clearance.
    const boxGap = (x: number, z: number, halfX: number, halfZ: number): number => {
      const dx = x - p.x,
        dz = z - p.z,
        lx = dx * c - dz * s,
        lz = dx * s + dz * c;
      const hx = Math.abs(c) * halfX + Math.abs(s) * halfZ,
        hz = Math.abs(s) * halfX + Math.abs(c) * halfZ;
      return Math.max(Math.abs(lx) - (def.length / 2 + hx), Math.abs(lz) - (def.width / 2 + hz));
    };
    for (const item of this.vehicles.obstacles.items) {
      if ((item.broken && !book[item.entity.id]) || item.airborne) continue;
      note(item.entity.id, item.broken ? Infinity : boxGap(item.entity.transform.x, item.entity.transform.z, item.halfX, item.halfZ));
    }
    for (const wall of this.world.systems.interactables?.walls ?? []) {
      const entity = wall.entityId === undefined ? undefined : this.world.entities.get(wall.entityId);
      if (
        entity?.destructible &&
        entity.health.current > 0 &&
        ['fence', 'crate', 'cone', 'barricade', 'trash-can', 'mailbox'].includes(entity.destructible.kind)
      )
        note(entity.id, boxGap(entity.transform.x, entity.transform.z, wall.halfX, wall.halfZ));
    }
    for (const [id, boxes] of this.vehicles.wrecks) {
      let gap = Infinity;
      for (const b of boxes) gap = Math.min(gap, boxGap(b.x, b.z, b.halfX, b.halfZ));
      note(id, gap);
    }
    // Parked or abandoned cars are wrecks too: sample the hull outline against their chassis.
    for (const other of this.vehicles.cars.values()) {
      if (other === car) continue;
      if (this.world.systems.missions?.controller?.vehicles?.scriptedRam?.(other.entity.id)) continue; // The chase owns its 40-point ram, once.
      let gap = Infinity;
      for (const [lx, lz] of [
        [0, 0],
        [1, 0],
        [-1, 0],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        const wx = p.x + (c * lx * def.length) / 2 + (s * lz * def.width) / 2,
          wz = p.z - (s * lx * def.length) / 2 + (c * lz * def.width) / 2;
        gap = Math.min(gap, other.physics.hullDistance(wx, wz));
      }
      note(other.entity.id, gap);
    }
    for (const key of Object.keys(book)) if (!seen.has(Number(key))) delete book[Number(key)];
  }
  private apcHit(
    car: Car,
    target: Pick<EntitySnapshot, 'id'>,
    source: 'contact' | 'attack' | 'obstacle',
    contactId: number | null,
    attackId: number | null,
  ): void {
    const before = car.entity.health.current;
    const actor = this.world.entities.get(target.id),
      contact = source === 'contact';
    if (contact && actor?.infected && (actor.health.current > 0 || (actor.infected.recoverAt ?? -1) >= 0)) {
      const resistant = !!infectedTraits(actor.archetype)?.vehicleResistant;
      const moving = car.physics.speed > 0.25 || (car.physics.intent.throttle !== 0 && !car.physics.intent.brake);
      this.world.events.emit({
        type: 'vehicle.infected-hit',
        tick: this.world.tick,
        sourceId: car.entity.id,
        targetId: target.id,
        position: { ...actor.transform },
        runOver: car.entity.vehicle!.driver !== null && moving && !resistant,
      });
    }
    const impact = contact ? infectedTraits(actor?.archetype)?.hullImpact : undefined;
    const heavy = impact === 'heavy' || impact === 'elephant';
    const bloated = impact === 'burst';
    const amount =
      source === 'attack'
        ? apcDurability.attackDamage
        : heavy
          ? impact === 'elephant'
            ? apcDurability.elephantImpactDamage
            : apcDurability.heavyImpactDamage
          : bloated
            ? apcDurability.heavyImpactDamage
            : contact
              ? 0
              : apcDurability.contactDamage;
    this.vehicles.damage(car.entity.id, amount);
    // On the bridge run (evacuation done) heavies cost durability but never stop the hull, so the approach cannot become a stall wall.
    if (bloated) {
      this.controls.release(car);
      this.world.systems.combat?.damage.apply({
        attackId: this.world.tick,
        actionId: 'vehicle.military-apc',
        sourceId: car.entity.id,
        targetId: target.id,
        origin: car.entity.transform,
        direction: { x: 1, z: 0 },
        base: actor!.health.max,
        multiplier: 1,
        type: 'vehicle',
        knockback: 0,
        stagger: 0,
      });
    }
    this.world.events.emit({
      type: 'vehicle.durability-hit',
      tick: this.world.tick,
      sourceId: car.entity.id,
      targetId: target.id,
      source,
      contactId,
      attackId,
      before,
      after: car.entity.health.current,
    });
  }
}

/** One APC tick's infected-contact state (`Vehicles.apcInfected`): the hull pose, occupancy, boarders and the contact ledger. */
interface ApcTick {
  car: Car;
  tuning: typeof apcDurability;
  tick: number;
  p: EntitySnapshot['transform'];
  speed: number;
  state: VehicleState;
  occupied: boolean;
  boarders: NonNullable<VehicleState['apcBoarders']>;
  boarderTypes: string[];
  boarderLimit: number;
  throwingBoarders: boolean | undefined;
  ledger: NonNullable<VehicleState['apcContacts']>;
  c: number;
  s: number;
}

/** A body forcibly relocated off the hull releases both sides of its attachment ledger. */
export function detachApcBoarder(world: SimWorld, entity: EntitySnapshot): void {
  if (entity.attachedTo === undefined) return;
  const vehicle = world.entities.get(entity.attachedTo)?.vehicle;
  if (!vehicle) return;
  vehicle.attached = vehicle.attached.filter(id => id !== entity.id);
  if (vehicle.apcBoarders) delete vehicle.apcBoarders[entity.id];
  delete entity.attachedTo;
  entity.transform.y = (world.systems.districts?.groundHeight(entity.transform.x, entity.transform.z) ?? 0) + 0.7;
}
