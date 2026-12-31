/**
 * Status effects (burning, toxic, stunned, pinned, slowed ...) on an entity's combat state: application, stacking,
 * ticking damage, water zones and the speed factor that locomotion reads. Combat, hazards and locomotion use it.
 */
import { infectedTraits } from '../../data/infected';
import { actionTicks, type StatusDef, type StatusKind } from '../../data/actions/schema';
import type { EntitySnapshot } from '../world/types';
import type { SimWorld } from '../root/SimWorld';
import { dHypot } from '../../core/deterministicMath';
export interface StatusState {
  attackId?: number;
  kind: StatusKind;
  stacks: number;
  expires: number;
  nextDot: number;
  nextSpread?: number;
  spreadLeft?: number;
  caughtFrom?: number;
  def: StatusDef;
  sourceId: number;
  actionId: string;
}
export const groundBurn: StatusDef = { kind: 'burning', duration: 4, maxStacks: 1, dps: 35, slow: 0 };
interface WaterZone {
  x: number;
  z: number;
  radius: number;
}
/** Same-kind applications refresh duration and cap stacks; water removes burning before its DoT. */
export class Status {
  readonly water: WaterZone[] = [];
  constructor(private readonly world: SimWorld) {}
  apply(
    target: EntitySnapshot,
    def: StatusDef,
    sourceId: number,
    actionId: string,
    attackId = 0,
    ignition?: { caughtFrom?: number; groundContact?: boolean },
  ): void {
    if (!target.combat || target.health.current <= 0 || (!!infectedTraits(target.archetype)?.toxicImmune && def.kind === 'toxic')) return;
    if (this.world.systems.infected?.prepareStatusApplication(target.id, def, sourceId, actionId, attackId)) return;
    const statuses = target.combat.statuses,
      existing = statuses.find(status => status.kind === def.kind);
    // A ground fire samples the step just travelled. Count that first tick even if
    // panic carries the victim out before the next hazard pulse. Shift both ends
    // of the interval so the burn still integrates to exactly duration × DPS.
    const caughtFrom = ignition?.caughtFrom;
    const contact = !!ignition?.groundContact && target.faction === 'infected';
    const start = this.world.tick - Number(contact);
    const ignited = def.kind === 'burning' && def.dps > 0 && (!existing || existing.def.dps === 0);
    if (existing) {
      existing.stacks = Math.min(def.maxStacks, existing.stacks + 1);
      existing.expires = start + actionTicks(def.duration);
      if (def.kind === 'burning' && def.dps > existing.def.dps) {
        existing.def = def;
        existing.sourceId = sourceId;
        existing.actionId = actionId;
        existing.attackId = attackId;
      }
    } else
      statuses.push({
        attackId,
        kind: def.kind,
        stacks: 1,
        expires: start + actionTicks(def.duration),
        nextDot: start + 60,
        ...(def.kind === 'burning' ? { nextSpread: this.world.tick + 6, spreadLeft: caughtFrom ? 0 : 2, caughtFrom } : {}),
        def,
        sourceId,
        actionId,
      });
    if (ignited) this.world.systems.infected?.interruptForFire(target);
    const pin = target.body?.lodged?.pin;
    if (pin && def.kind === 'pinned') pin.until = this.world.tick + actionTicks(def.duration);
    if (def.kind === 'stunned') {
      target.combat.attacking = false;
    }
  }
  /** Ends one kind of effect on somebody at once. */
  end(target: EntitySnapshot, kind: StatusState['kind']): void {
    const statuses = target.combat?.statuses ?? [],
      i = statuses.findIndex(status => status.kind === kind);
    if (i >= 0) statuses.splice(i, 1);
  }
  update(): void {
    for (const entity of this.world.entities.iterate()) {
      const statuses = entity.combat?.statuses;
      if (!statuses) continue;
      for (let i = statuses.length - 1; i >= 0; i--) {
        const status = statuses[i];
        if (
          entity.health.current <= 0 ||
          (status.kind === 'burning' &&
            this.water.some(zone => (entity.transform.x - zone.x) ** 2 + (entity.transform.z - zone.z) ** 2 <= zone.radius ** 2))
        ) {
          statuses.splice(i, 1);
          continue;
        }
        // Include the final second, then remove at expiry; subsecond tails integrate exactly.
        const intervalEnd = Math.min(status.nextDot, status.expires);
        if (this.world.tick >= intervalEnd && status.def.dps > 0) {
          const duration = (intervalEnd - (status.nextDot - 60)) / 60;
          this.world.systems.combat!.damage.apply({
            attackId: status.attackId ?? 0,
            actionId: status.actionId,
            sourceId: status.sourceId,
            targetId: entity.id,
            origin: entity.transform,
            direction: { x: 0, z: 0 },
            base: status.def.dps * status.stacks * duration,
            multiplier: 1,
            type: 'status',
            permanent: status.kind === 'burning',
            fire: status.kind === 'burning',
            knockback: 0,
            stagger: 0,
          });
          status.nextDot += 60;
        }
        if (
          status.kind === 'burning' &&
          status.def.dps > 0 &&
          entity.health.current > 0 &&
          this.world.tick < status.expires &&
          status.spreadLeft &&
          this.world.tick >= (status.nextSpread ?? Infinity)
        ) {
          status.nextSpread = this.world.tick + 6;
          for (const other of this.world.entities.iterate()) {
            if (
              other.id === entity.id ||
              other.faction !== 'infected' ||
              other.health.current <= 0 ||
              !other.combat ||
              other.combat.statuses.some(s => s.kind === 'burning')
            )
              continue;
            if (
              dHypot(other.transform.x - entity.transform.x, other.transform.z - entity.transform.z) <= 1 &&
              !this.water.some(w => dHypot(other.transform.x - w.x, other.transform.z - w.z) <= w.radius) &&
              this.world.systems.combat!.query.visible(entity.transform, other.transform, other.id)
            ) {
              this.apply(other, status.def, status.sourceId, status.actionId, status.attackId, { caughtFrom: entity.id });
              if (!other.combat.statuses.some(s => s.kind === 'burning')) continue;
              status.spreadLeft--;
              this.world.systems.combat!.damage.apply({
                attackId: status.attackId ?? 0,
                actionId: status.actionId,
                sourceId: status.sourceId,
                targetId: other.id,
                origin: entity.transform,
                direction: { x: 0, z: 0 },
                base: status.def.dps / 2,
                multiplier: 1,
                type: 'status',
                permanent: true,
                fire: true,
                knockback: 0,
                stagger: 0,
              });
              break;
            }
          }
        }
        if (this.world.tick >= status.expires) statuses.splice(i, 1);
      }
    }
  }
  static stunned(entity: EntitySnapshot, tick: number): boolean {
    return (
      (entity.combat?.staggerUntil ?? 0) > tick ||
      !!entity.combat?.statuses.some(status => status.kind === 'stunned' && status.expires > tick)
    );
  }
  static speed(entity: EntitySnapshot): number {
    let scale = 1;
    for (const status of entity.combat?.statuses ?? [])
      if (status.kind === 'pinned' && status.expires > 0) scale = 0;
      else if (status.kind === 'slowed' || status.kind === 'toxic') scale = Math.min(scale, 1 - status.def.slow);
    return scale;
  }
}
