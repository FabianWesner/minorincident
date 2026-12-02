import type { Vec2 } from '../../core/maths';
import { clearPickupPosition } from '../steering/PickupPlacement';
import { action } from '../../data/actions/catalog';
import type { EntitySnapshot } from '../world/types';
import type { SimWorld } from '../root/SimWorld';
import { dHypot } from '../../core/deterministicMath';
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
    const distance = (a: EntitySnapshot, b: EntitySnapshot) => dHypot(a.transform.x - b.transform.x, a.transform.z - b.transform.z);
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
      !this.world.systems.infected?.active.some(o => o.health.current > 0 && !o.hidden && !o.infected?.hidden && distance(o, e) <= 8);
    if (!eligible(survivor) || !safe(survivor)) return false;
    for (const pack of this.world.entities.iterate()) {
      const p = pack.pickup;
      if (
        !p ||
        !('kind' in p) ||
        p.kind !== 'medkit' ||
        p.collected ||
        p.healedIds?.includes(survivor.id) ||
        distance(pack, survivor) > 8 ||
        !safe(pack)
      )
        continue;
      let owner = p.reservedFor === undefined ? undefined : this.world.entities.get(p.reservedFor);
      if (!owner || !eligible(owner) || !safe(owner) || distance(owner, pack) > 8) {
        owner = undefined;
        delete p.reservedFor;
        for (const e of this.world.entities.iterate()) {
          if (!eligible(e) || p.healedIds?.includes(e.id) || distance(e, pack) > 8 || !safe(e)) continue;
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
      if (distance(pack, survivor) <= p.radius) {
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
  update(): void {
    const player = this.world.entities.get(1)!;
    if (player.health.current <= 0) return;
    for (const e of this.world.entities.iterate()) {
      const p = e.pickup;
      if (
        !p ||
        !('kind' in p) ||
        p.collected ||
        (player.transform.x - e.transform.x) ** 2 + (player.transform.z - e.transform.z) ** 2 > p.radius ** 2
      )
        continue;
      if (p.kind === 'medkit' || p.kind === 'soda') {
        if (player.health.current >= player.health.max) continue;
        // PO 2026-11-10 UAT: "I took a health kit ... and got only 50% health instead of full" — a medkit restores the courier to full.
        player.health.current =
          p.kind === 'medkit'
            ? player.health.max
            : Math.min(player.health.max, player.health.current + (p.amount ?? player.health.max * 0.15));
      } else if (p.kind === 'energy-drink') player.speedBuff = { multiplier: 1.25, until: this.world.tick + 480 };
      else if (p.kind === 'item') this.world.systems.interactables!.giveItem(p.item!);
      else {
        const loadout = this.world.systems.combat?.runner.loadout;
        if (!loadout) continue;
        let refilled = false;
        for (const side of ['LEFT', 'RIGHT'] as const)
          for (const slot of loadout.state[side].rack) {
            const def = action(slot.id);
            if (def.category === 'throwable' && (!p.item || p.item === slot.id) && slot.charges < def.charges) {
              slot.charges++;
              if (slot.charges === def.charges) slot.nextCharge = 0;
              refilled = true;
            }
          }
        if (!refilled) continue;
      }
      this.collect(e.id, p);
    }
  }
}
