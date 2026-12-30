import { vulnerable } from '../targeting/vulnerable';
import type { Vec2 } from '../../core/maths';
import { clearPickupPosition } from '../steering/PickupPlacement';
import { allyState } from '../npc/types';
import { armedCivilians, armyAllies } from '../../data/allyRoster';
import type { EntitySnapshot } from '../world/types';
import { action } from '../../data/actions/catalog';
import type { SimWorld } from '../root/SimWorld';
import { dHypot } from '../../core/deterministicMath';
import { inMouth } from '../npc/carrying';
/** Level-owned pickup entity. A dropped item arms only after the player leaves it, preventing swap loops. */
export class Pickups {
  constructor(private readonly world: SimWorld) {}
  spawn(
    actionId: string,
    position: Vec2,
    dropped = false,
    options: { retain?: boolean; interactTicks?: number; surfaceY?: number; survivorOnly?: boolean; reachM?: number } = {},
  ): number {
    action(actionId);
    if (!Number.isFinite(position.x) || !Number.isFinite(position.z)) throw new RangeError('Invalid pickup position');
    const support = this.world.systems.districts?.groundHeight(position.x, position.z) ?? 0;
    if (!dropped && (options.surfaceY === undefined || Math.abs(options.surfaceY - support) < 0.05)) {
      position = clearPickupPosition(this.world, position);
      options = { ...options, surfaceY: this.world.systems.districts?.groundHeight(position.x, position.z) ?? 0 };
    }
    const entity = this.world.entities.create({
      kind: 'pickup',
      archetype: actionId,
      faction: 'neutral',
      health: { current: 1, max: 1 },
      transform: { x: position.x, y: (options.surfaceY ?? 0) + 0.15, z: position.z, yaw: 0 },
      pickup: { actionId, armed: !dropped, ...(dropped ? { dropped: true } : {}), ...options },
    });
    this.world.spatial.set(entity.id, position.x, position.z);
    return entity.id;
  }
  /** perf: the store's weapon pickups in store order, re-read whenever the store's membership changes (a ground weapon
   * is always its own entity, created with its pickup; the scan below still checks every field live).
   * Invariant: `pickup.actionId` only ever appears on an entity as it enters the store (`spawn` here); no code adds it to
   * a resident entity (other `pickup` writes are items, props or the corgi's carry id, never `actionId`). A writer that
   * gives a resident entity an `actionId` must bump `store.revision`. Proof: tests/engine/sim-speed-equivalence.test.ts
   * ("Pickups: the cached weapon-pickup list equals a store scan ..."). */
  private weapons: { revision: number; items: EntitySnapshot[] } | null = null;
  private weaponPickups(): EntitySnapshot[] {
    const store = this.world.entities;
    if (!this.weapons || this.weapons.revision !== store.revision) {
      const items: EntitySnapshot[] = [];
      for (const item of store.iterate()) if (item.pickup && 'actionId' in item.pickup) items.push(item);
      this.weapons = { revision: store.revision, items };
    }
    return this.weapons.items;
  }
  /** One ground firearm per living follower. Mission/courier pickups and discarded courier weapons remain reserved. */
  armSurvivor(e: EntitySnapshot): boolean {
    const c = e.civilian;
    // The reach is plain distance: a level that does not arm survivors leaves it at 0, which reaches only an item underfoot.
    const reachM = this.world.rules.civilians.survivorPickupM;
    if (
      !c?.survivor ||
      vulnerable(e) ||
      c.survivor.mode !== 'follow' ||
      c.ally ||
      e.hidden ||
      e.infection ||
      e.health.current <= 0 ||
      !['calm', 'alarmed', 'flee', 'hide'].includes(c.state)
    )
      return false;
    for (const item of this.weaponPickups()) {
      const p = item.pickup;
      if (
        !p ||
        !('actionId' in p) ||
        !p.armed ||
        p.dropped ||
        inMouth(this.world, item.id, p) ||
        p.retain ||
        p.interactTicks ||
        action(p.actionId).category !== 'ranged' ||
        action(p.actionId).rocket
      )
        continue;
      if (
        dHypot(e.transform.x - item.transform.x, e.transform.z - item.transform.z) > reachM ||
        Math.abs(e.transform.y - 0.7 - (p.surfaceY ?? 0)) > 0.6 ||
        !this.world.systems.infected!.nav.visible(e.transform, item.transform, 0.2)
      )
        continue;
      const arms = action(p.actionId).armedCivilian;
      const weapon = arms?.handProp ?? 'rifle';
      const gun = arms ? armedCivilians[arms.gun] : armyAllies.rifle;
      c.ally = { ...allyState('civilian'), actionId: p.actionId, weapon, gun: { ...gun, rangeM: action(p.actionId).range }, engaged: true };
      if (e.appearance) e.appearance.handProp = weapon;
      c.story = null;
      c.survivor.cover = false;
      this.world.entities.remove(item.id);
      this.world.spatial.delete(item.id);
      return true;
    }
    return false;
  }
  update(): void {
    const player = this.world.entities.get(1)!;
    if (player.health.current <= 0) return;
    for (const entity of this.world.entities.iterate()) {
      const pickup = entity.pickup;
      if (!pickup || !('actionId' in pickup) || pickup.survivorOnly || inMouth(this.world, entity.id, pickup)) continue;
      const distance = dHypot(player.transform.x - entity.transform.x, player.transform.z - entity.transform.z);
      if (!pickup.armed) {
        if (distance > 0.8) pickup.armed = true;
        continue;
      }
      // A shelf behind a rail can't be stood next to: a clicked shelf pickup is reachable from 2.2 m.
      // PO 10-31 ("It worked when I pressed E, but this is a surprise for the user. You should just take it when I come
      // close to it"): authored weapon pickups are taken on approach, no E, click or standing still needed.
      const reach = pickup.reachM ?? (!pickup.interactTicks ? 0.6 : (pickup.surfaceY ?? 0) > 0 ? 2.2 : 1.5);
      if (distance > reach) {
        if (pickup.interactTicks) pickup.progress = 0;
        continue;
      }
      this.take(entity, pickup);
    }
  }
  /** The corgi hands weapon pickup `id` to the courier wherever she stands (same loadout rules as walking over it). */
  deliver(id: number): boolean {
    const entity = this.world.entities.get(id),
      pickup = entity?.pickup;
    if (!entity || !pickup || !('actionId' in pickup) || pickup.survivorOnly || this.world.entities.get(1)!.health.current <= 0)
      return false;
    delete pickup.carriedBy;
    this.take(entity, pickup);
    return true;
  }
  private take(entity: EntitySnapshot, pickup: Extract<NonNullable<EntitySnapshot['pickup']>, { actionId: string }>): void {
    const combat = this.world.systems.combat!,
      side = pickup.retain ? 'RIGHT' : combat.runner.loadout.state.selectedSide;
    const loadout = combat.runner.loadout;
    let replaced: string | null = null;
    if (pickup.retain) {
      const rack = loadout.state[side];
      let index = rack.rack.findIndex(s => s.id === pickup.actionId);
      if (index < 0) {
        combat.rackCapacity = Math.max(combat.rackCapacity, rack.rack.length + 1);
        index = rack.rack.length;
        loadout.collect(side, pickup.actionId, true);
        // A bomb replaces the carried bomb in place, so the new slot is not always the last one.
        index = rack.rack.findIndex(s => s.id === pickup.actionId);
      }
      combat.runner.loadout.state.selectedSide = side;
      combat.runner.loadout.state[side].index = index;
      const campaign = this.world.systems.progression?.campaign;
      if (campaign) {
        if (!campaign.ownedActions.includes(pickup.actionId)) campaign.ownedActions.push(pickup.actionId);
        campaign.racks = { LEFT: loadout.state.LEFT.rack.map(slot => slot.id), RIGHT: loadout.state.RIGHT.rack.map(slot => slot.id) };
      }
    } else {
      const previousLength = loadout.state[side].rack.length;
      replaced = loadout.collect(side, pickup.actionId);
      combat.rackCapacity = Math.max(combat.rackCapacity, loadout.state[side].rack.length);
      if (loadout.state[side].rack.length === previousLength && loadout.state[side].rack.some(slot => slot.id === pickup.actionId)) {
        const owned = loadout.state[side].rack.find(slot => slot.id === pickup.actionId)!;
        const def = action(owned.id);
        owned.charges = def.charges;
        owned.magazine = def.magazine;
        owned.nextCharge = 0;
        owned.reloadUntil = 0;
      }
    }
    delete combat.runner.running[side];
    this.world.entities.remove(entity.id);
    this.world.spatial.delete(entity.id);
    if (replaced) this.spawn(replaced, entity.transform, true);
    this.world.events.emit({
      type: 'pickup.collected',
      tick: this.world.tick,
      sourceId: 1,
      pickupId: entity.id,
      side,
      actionId: pickup.actionId,
      replaced,
    });
  }
}
