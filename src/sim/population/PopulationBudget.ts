/**
 * PopulationBudget: the one place for the infected population cap arithmetic. It owns the level cap and its policy
 * (strict: a downed body that will get up keeps its slot; downedExcluded: get-ups are admissions), the weighted living
 * count, the named slot reservations (`reserve(owner, n)` / `release(owner)`: an owner holds exactly n slots for its
 * announced arrivals, and the total is their sum), the slots owned by bitten humans that are turning, and the room
 * left for each kind of admission. It also makes room at a full cap for a turn or an authored arrival (a downed body
 * stays down, or a far idle infected retires). Spawning, safety and queueing stay in SpawnDirector.
 *
 * The rule every admission follows (levels supply only their cap, their share of it and their reservations):
 * - A turning human is an infected-to-be: it owns a slot from the bite until it rises (`pendingTurns`, recounted every
 *   tick over all humans, including civilians in their rising pose). A body the level holds at the cap (holdUntil)
 *   owns nothing until it gets a free slot (`riseRoom`).
 * - An infected of weight w needs a free pool record and room >= w (`admits`); `ordinary` admissions leave every
 *   reservation and every turn free, an owner admitting its announced arrivals (`reserved`) leaves the turns free.
 * - Only the spawn invariant, the chunk wake gate, a riser taking its own slot, and arrivals that a level lets outrank
 *   held turns use the bare `ceiling`.
 */
import { infectedTraits, populationWeight } from '../../data/infected';
import type { SimWorld } from '../world/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { dHypot } from '../../core/deterministicMath';

/** A transformation that still owns its future slot. A body waiting at the cap (holdUntil) does not: announced/authored
 * arrivals outrank it, and it rises only into a slot nobody else is owed. */
export const ownsTurnSlot = (e: EntitySnapshot): boolean =>
  (!!e.infection && !e.infected && e.infection.holdUntil === undefined) || (e.civilian?.state === 'rising' && !e.civilian.risingInfectedId);

/** What the budget needs from the infected system. */
export interface PopulationHost {
  readonly world: SimWorld;
  readonly active: readonly EntitySnapshot[];
  readonly pool: readonly EntitySnapshot[];
  readonly director: { offscreen(position: { x: number; z: number }, floorY?: number): boolean };
  release(e: EntitySnapshot): void;
}

/** Room kinds: `ordinary` admissions leave every reservation and turn free; `reserved` admissions (an owner admitting the
 * arrivals it reserved for) leave only the turns free; `ceiling` is the bare cap (the spawn invariant, chunk wake gate). */
export type RoomKind = 'ordinary' | 'reserved' | 'ceiling';

/** A level's view of the cap for one admission: its own share of the cap (`cap`), and how many reserved slots this
 * admission may draw on (`release`: an owner admitting its own announced arrival). */
export interface RoomShare {
  cap?: number;
  release?: number;
}

export class PopulationBudget {
  /** The level's living cap on the high tier (the low tier halves it unless the level sets its own). */
  levelCap = 200;
  /** A downed infected that will get up keeps its slot, so recoveries cannot push the level past its cap. */
  strict = false;
  /** The level excludes downed/recoverable bodies from its living cap: a get-up is an admission (`recoveryRoom`). */
  downedExcluded = false;
  private readonly holds = new Map<string, number>();
  private total = 0;
  private turns = 0;
  private turnsAt = { tick: -1, epoch: -1 };
  constructor(private readonly host: PopulationHost) {}

  get cap(): number {
    return this.levelCap;
  }
  /** Weighted living infected (a crow flock counts a quarter per bird); strict levels also count recoverable downed bodies. */
  get living(): number {
    const downed = this.strict && !this.downedExcluded;
    let count = 0;
    for (const e of this.host.active)
      if (e.health.current > 0 || (downed && (e.infected?.recoverAt ?? -1) >= 0)) count += populationWeight(e.archetype, e.infected!.birds);
    return count;
  }

  /** Active records outside the living count (downed bodies waiting to rise or be cleared). */
  get downedRecords(): number {
    return Math.max(0, this.host.active.length - this.living);
  }

  // ---- Named reservations
  /** Every owner's held slots together. */
  get reserved(): number {
    return this.total;
  }
  /** Slots `owner` holds now. */
  held(owner: string): number {
    return this.holds.get(owner) ?? 0;
  }
  /** `owner` holds exactly `n` slots from now on (0 releases them). */
  reserve(owner: string, n: number): void {
    this.total += n - this.held(owner);
    if (n) this.holds.set(owner, n);
    else this.holds.delete(owner);
  }
  /** `owner` gives every held slot back. */
  release(owner: string): void {
    this.reserve(owner, 0);
  }
  /** Runs `admit` while `owner` holds `n` fewer slots (its own arrivals take them), then restores its hold. */
  admitting<T>(owner: string, n: number, admit: () => T): T {
    const held = this.held(owner);
    this.reserve(owner, Math.max(0, held - n));
    try {
      return admit();
    } finally {
      this.reserve(owner, held);
    }
  }

  // ---- Turning humans
  /** Humans that own a turn slot now, `except` one victim. */
  turning(except?: EntitySnapshot): number {
    let n = 0;
    for (const e of this.host.world.entities.iterate()) if (e !== except && ownsTurnSlot(e)) n++;
    return n;
  }
  /** Slots owned by turning humans, counted once per tick (and again after a restore). */
  get pendingTurns(): number {
    const { tick, entities } = this.host.world;
    if (this.turnsAt.tick !== tick || this.turnsAt.epoch !== entities.restoreEpoch) this.syncTurning();
    return this.turns;
  }
  private syncTurning(): number {
    this.turnsAt = { tick: this.host.world.tick, epoch: this.host.world.entities.restoreEpoch };
    return (this.turns = this.turning());
  }

  // ---- Room
  /** Free slots for an admission of `kind` (may be negative at an over-full cap), within `share` of the cap. */
  room(kind: RoomKind = 'ordinary', share?: RoomShare): number {
    const cap = share?.cap ?? this.cap;
    if (kind === 'ceiling') return cap - this.living;
    const reserved = kind === 'ordinary' ? Math.max(0, this.total - (share?.release ?? 0)) : 0;
    return cap - reserved - this.pendingTurns - this.living;
  }
  /** An infected of `weight` may be admitted now: a free pool record and room for its weight. */
  admits(weight = 1, kind: RoomKind = 'ordinary', share?: RoomShare): boolean {
    return this.host.pool.length > 0 && this.room(kind, share) >= weight;
  }
  /** A group of `n` ordinary-weight infected may be admitted together (n pool records, room for n). */
  admitsGroup(n: number, kind: RoomKind = 'ordinary', share?: RoomShare): boolean {
    return this.host.pool.length >= n && this.room(kind, share) >= n;
  }
  /** Living weight over the room of `kind` (0 when within it): what a trim must retire. */
  excess(kind: RoomKind = 'ordinary', share?: RoomShare): number {
    return Math.max(0, -this.room(kind, share));
  }
  /** A rising body under `downedExcluded` is an admission: it needs a free living slot and the level's character headroom. */
  recoveryRoom(): boolean {
    if (this.living + this.pendingTurns >= this.cap) return false;
    // Leave one character slot uncommitted so another same-tick admission cannot overlap a rising body at the ceiling.
    const cap = (this.host.world.rules.director.characterCaps ?? Infinity) - (this.downedExcluded ? 1 : 0);
    let characters = 0;
    for (const e of this.host.world.entities.iterate())
      if (
        e.health.current > 0 &&
        !e.corpse &&
        (e.id === 1 || e.infected || e.companion || (e.civilian && !e.civilian.pet && !e.civilian.zooAnimal)) &&
        ++characters >= cap
      )
        return false;
    return true;
  }
  /** After a get-up adds a living body under `downedExcluded`, keep living + reserved + pending turns within the cap
   * (the newest holds shrink first) until the owners recompute their outstanding cohorts. */
  clampReserved(): void {
    let excess = this.total - Math.min(this.total, Math.max(0, this.cap - this.living - this.pendingTurns));
    for (const owner of [...this.holds.keys()].reverse()) {
      if (excess <= 0) break;
      const take = Math.min(excess, this.held(owner));
      this.reserve(owner, this.held(owner) - take);
      excess -= take;
    }
  }
  /** A bitten human may rise when a slot is free; announced arrivals keep their reservations (the level's `turnReserve`
   * may narrow them for this victim). Unless `check`, a full cap first makes room for it. */
  riseRoom(victim: EntitySnapshot, check = false): boolean {
    const reserved = this.host.world.hooks.infected?.turnReserve?.(this.host.world, victim, this.total) ?? this.total;
    if (!this.host.pool.length) return false;
    // Other transformations already own their future slot (living + reserved + pending turns stay within the cap).
    const count = this.living + this.turning(victim);
    const limit = this.cap - reserved;
    if (count < limit) return true;
    if (check) return false;
    if (count - 1 < limit && this.yieldDownedSlot()) return true;
    return count <= limit && this.retireFar();
  }
  /** A free slot for an authored arrival at a full cap: a downed body stays down, else an idle off-screen infected retires. */
  makeRoom(): boolean {
    return this.yieldDownedSlot() || this.retireFar();
  }
  /** On strict levels the ordinary downed body that would get up last stays down for good (corpses persist) and its slot
   * goes to the newcomer; the living count and the cap are unchanged. A level may keep its recovering horde. */
  private yieldDownedSlot(): boolean {
    if (!this.strict || this.downedExcluded || this.host.world.hooks.infected?.keepsDownedHorde?.(this.host.world)) return false;
    let pick: EntitySnapshot | undefined;
    for (const a of this.host.active) {
      const b = a.infected;
      if (
        !b ||
        a.health.current > 0 ||
        b.recoverAt < 0 ||
        b.arenaBoss ||
        b.pursuit ||
        b.scripted ||
        a.emerging ||
        !!infectedTraits(a.archetype)?.alpha
      )
        continue;
      if (!pick || b.recoverAt > pick.infected!.recoverAt) pick = a;
    }
    if (!pick) return false;
    pick.infected!.recoverAt = -1;
    return true;
  }
  /** Where the level allows it, the farthest idle off-screen infected (not hunting anyone, over 30 m away) retires. */
  private retireFar(): boolean {
    const world = this.host.world;
    let pick: EntitySnapshot | undefined;
    if (!world.hooks.infected?.retiresFarInfected?.(world)) return false;
    const player = world.entities.get(1)?.transform;
    if (!player) return false;
    let far = 0;
    for (const a of this.host.active) {
      const b = a.infected,
        d = player ? dHypot(a.transform.x - player.x, a.transform.z - player.z) : 0;
      if (
        !b ||
        a.health.current <= 0 ||
        a.hidden ||
        a.emerging ||
        a.corpse ||
        a.pendingAdmission ||
        b.scripted ||
        b.arenaBoss ||
        b.pursuit ||
        b.specialAttack ||
        a.combat?.attacking ||
        !!infectedTraits(a.archetype)?.alpha ||
        ['chase', 'attack', 'bite', 'grab'].includes(b.state) ||
        ['chase', 'bite'].includes(b.human?.mode ?? '') ||
        d <= 30 ||
        d <= far ||
        !this.host.director.offscreen(a.transform, a.transform.y - 0.7)
      )
        continue;
      far = d;
      pick = a;
    }
    if (!pick) return false;
    this.host.release(pick);
    return true;
  }
}
