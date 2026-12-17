import { dist, type Vec2 } from '../../core/maths';
import { clearPickupPosition } from '../steering/PickupPlacement';
import { action } from '../../data/actions/catalog';
import type { EntitySnapshot } from '../world/types';
import type { SimWorld } from '../root/SimWorld';
export const pickupKinds = ['medkit', 'soda', 'energy-drink', 'throwable', 'weapon', 'item'] as const;
export type PickupKind = (typeof pickupKinds)[number];
/** `amount`: fixed heal in HP for survivors' medkits (E21: +40). The courier's medkit always heals to full (PO 2026-11-10); a soda heals 15 % of max. */
export interface Pickup {
  kind: Exclude<PickupKind, 'weapon'>;
  item: string | null;
  radius: number;
  collected: boolean;
  amount?: number;
  reservedFor?: number;
  healedIds?: number[];
  /** Held in the corgi's mouth (its entity id): no one else collects it until it is delivered or dropped. */
  carriedBy?: number;
}
/** A pickup held in the corgi's mouth: only while the carrier still names it (a restore that loses one side frees it). */
export function inMouth(world: SimWorld, id: number, p: { carriedBy?: number }): boolean {
  return p.carriedBy !== undefined && world.entities.get(p.carriedBy)?.companion?.carrying?.id === id;
}
/** Collection is a one-shot sim transaction, with health/charge caps and respawn-safe inventory. */
export class Pickups {
  constructor(private readonly world: SimWorld) {}
  spawn(kind: PickupKind, pos: Vec2, item?: string): number {
    if (!pickupKinds.includes(kind) || ![pos.x, pos.z].every(Number.isFinite) || ((kind === 'weapon' || kind === 'item') && !item))
      throw new RangeError('Invalid pickup');
    if (kind === 'weapon') {
      if (!this.world.systems.combat) throw new Error('Weapon pickups require combat');
      return this.world.systems.combat.pickups.spawn(item!, pos);
    }
    pos = clearPickupPosition(this.world, pos);
    const e = this.world.entities.create({
      kind: 'pickup',
      archetype: `pickup.${kind}`,
      faction: 'environment',
      health: { current: 1, max: 1 },
      transform: { ...pos, y: 0.3 + (this.world.systems.districts?.pavingHeight(pos.x, pos.z) ?? 0), yaw: 0 },
      pickup: { kind, item: item ?? null, radius: 0.9, collected: false },
    });
    this.world.spatial.set(e.id, pos.x, pos.z);
    return e.id;
  }
  /** A live follower reserves nearby safe medicine; arbitration uses health fraction, then stable id.
   * Reservation lives on the pickup so checkpoint restores cannot leave a stale external claim. */
  seekSurvivorMedkit(survivor: EntitySnapshot): boolean {
    // PO 2026-11-28 (screenshot: "This one police man with almost no health should pickup the aid kit"): a following
    // squad member below half health also walks to a nearby safe medkit, like a following survivor below 70 %.
    // PO 2026-11-28 ("Let's have this for all survivors and all levels. They pick up aid kits; BUT they are not used
    // then, so the heroine can always also take them (once)"): every following survivor or ally may heal once per kit;
    // the kit stays in the world for the courier.
    const eligible = (e: EntitySnapshot) =>
      !e.hidden &&
      !e.infection &&
      e.health.current > 0 &&
      !e.companion &&
      ((e.civilian?.survivor?.mode === 'follow' && e.health.current / e.health.max < 0.7) ||
        (!!e.civilian?.ally?.follow && e.health.current / e.health.max < 0.5));
    const safe = (e: EntitySnapshot) =>
      !this.world.systems.infected?.active.some(
        o => o.health.current > 0 && !o.hidden && !o.infected?.hidden && dist(o.transform, e.transform) <= 8,
      );
    if (!eligible(survivor) || !safe(survivor)) return false;
    for (const pack of this.world.entities.iterate()) {
      const p = pack.pickup;
      if (
        !p ||
        !('kind' in p) ||
        p.kind !== 'medkit' ||
        p.collected ||
        inMouth(this.world, pack.id, p) ||
        p.healedIds?.includes(survivor.id) ||
        dist(pack.transform, survivor.transform) > 8 ||
        !safe(pack)
      )
        continue;
      let owner = p.reservedFor === undefined ? undefined : this.world.entities.get(p.reservedFor);
      if (!owner || !eligible(owner) || !safe(owner) || dist(owner.transform, pack.transform) > 8) {
        owner = undefined;
        delete p.reservedFor;
        for (const e of this.world.entities.iterate()) {
          if (!eligible(e) || p.healedIds?.includes(e.id) || dist(e.transform, pack.transform) > 8 || !safe(e)) continue;
          if (
            !owner ||
            e.health.current / e.health.max < owner.health.current / owner.health.max ||
            (e.health.current / e.health.max === owner.health.current / owner.health.max && e.id < owner.id)
          )
            owner = e;
        }
        if (owner) p.reservedFor = owner.id;
      }
      if (owner?.id !== survivor.id) continue;
      if (dist(pack.transform, survivor.transform) <= p.radius) {
        survivor.health.current = Math.min(survivor.health.max, survivor.health.current + (p.amount ?? survivor.health.max * 0.5));
        (p.healedIds ??= []).push(survivor.id);
        delete p.reservedFor;
      } else this.world.followers.move(survivor, pack.transform, 3.8, survivor.civilian!, p.radius * 0.75);
      this.world.spatial.set(survivor.id, survivor.transform.x, survivor.transform.z);
      return true;
    }
    return false;
  }
  private collect(id: number, p: Pickup): void {
    p.collected = true;
    delete p.reservedFor;
    this.world.spatial.delete(id);
    const interaction = this.world.entities.get(id)?.interactable;
    if (interaction) {
      interaction.completed = true;
      interaction.enabled = false;
    }
    this.world.events.emit({ type: 'pickup.collected', tick: this.world.tick, id, kind: p.kind, item: p.item });
  }
  /** Whether collecting `p` now changes anything for the courier (health cap, throwable charges). */
  usable(p: Pickup): boolean {
    return this.apply(p, true);
  }
  /** Apply a pickup to the courier under the collection rules; `dryRun` only answers whether it would change anything. */
  private apply(p: Pickup, dryRun = false): boolean {
    const player = this.world.entities.get(1)!;
    if (p.kind === 'medkit' || p.kind === 'soda') {
      if (player.health.current >= player.health.max) return false;
      if (dryRun) return true;
      // PO 2026-11-10 UAT: "I took a health kit ... and got only 50% health instead of full" — a medkit restores the courier to full.
      player.health.current =
        p.kind === 'medkit'
          ? player.health.max
          : Math.min(player.health.max, player.health.current + (p.amount ?? player.health.max * 0.15));
    } else if (p.kind === 'energy-drink') {
      if (!dryRun) player.speedBuff = { multiplier: 1.25, until: this.world.tick + 480 };
    } else if (p.kind === 'item') {
      if (!dryRun) this.world.systems.interactables!.giveItem(p.item!);
    } else {
      const loadout = this.world.systems.combat?.runner.loadout;
      if (!loadout) return false;
      let refilled = false;
      for (const side of ['LEFT', 'RIGHT'] as const)
        for (const slot of loadout.state[side].rack) {
          const def = action(slot.id);
          if (def.category === 'throwable' && (!p.item || p.item === slot.id) && slot.charges < def.charges) {
            refilled = true;
            if (dryRun) return true;
            slot.charges++;
            if (slot.charges === def.charges) slot.nextCharge = 0;
          }
        }
      return refilled;
    }
    return true;
  }
  /** The corgi hands pickup `id` to the courier wherever she stands: applied and collected under the same rules. */
  deliver(id: number): boolean {
    const p = this.world.entities.get(id)?.pickup;
    if (!p || !('kind' in p) || p.collected || this.world.entities.get(1)!.health.current <= 0 || !this.apply(p)) return false;
    delete p.carriedBy;
    this.collect(id, p);
    return true;
  }
  update(): void {
    const player = this.world.entities.get(1)!;
    if (player.health.current <= 0) return;
    for (const e of this.world.entities.iterate()) {
      const p = e.pickup;
      if (
        !p ||
        !('kind' in p) ||
        p.collected ||
        inMouth(this.world, e.id, p) ||
        (player.transform.x - e.transform.x) ** 2 + (player.transform.z - e.transform.z) ** 2 > p.radius ** 2
      )
        continue;
      if (this.apply(p)) this.collect(e.id, p);
    }
  }
}
