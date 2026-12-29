import type { SimWorld } from '../root/SimWorld';
import { civilianRoles, type NpcTable } from '../../data/npcs';
import { Traffic } from './Traffic';
import { Companion } from './Companion';
import { Escorts } from './Escorts';
import { Civilians } from './Civilians';
import { EventBus } from '../../core/EventBus';
import { ClaimPoint } from '../core/ClaimPoint';
export interface AllyOrdersEvent {
  type: 'ally.orders.preparing';
  tick: number;
  actorId: number;
  inFormation: boolean;
  shooter: boolean;
}
/** E08 composition and reused E07 navigation. Public authoring hooks are also headless test hooks. */
export class Npcs {
  /** Observations inside the shared NPC tick, before its movement decisions resolve. */
  readonly events = new EventBus<{
    type:
      | 'ally.travel.ready'
      | 'civilian.hidden'
      | 'civilian.ready'
      | 'civilian.sheltered'
      | 'civilian.noticing'
      | 'actor.grounding'
      | 'ally.preparing'
      | 'ally.aiming';
    tick: number;
    actorId: number;
  }>(event => ({ ...event }));
  readonly orderEvents = new EventBus<AllyOrdersEvent>(event => ({ ...event }));
  private readonly allyOrders = new ClaimPoint<number>();
  /** Let an owner complete its authored order before ordinary shared orders. */
  observeAllyOrders(actorId: number, inFormation: boolean, shooter: boolean): boolean {
    return (
      this.allyOrders.ask(actorId, () =>
        this.orderEvents.emit({ type: 'ally.orders.preparing', tick: this.world.tick, actorId, inFormation, shooter }),
      ) === true
    );
  }
  /** The owner completed its authored order for this preparation point. */
  completeAllyOrders(actorId: number): void {
    this.allyOrders.claim(actorId);
  }
  private readonly allyFacing = new ClaimPoint<number>();
  /** The actor's current aim/formation owner supplied its facing for this preparation point. */
  holdFacing(actorId: number): void {
    this.allyFacing.claim(actorId);
  }
  prepareAllyFacing(actorId: number, tick: number): boolean {
    return this.allyFacing.ask(actorId, () => this.events.emit({ type: 'ally.preparing', tick, actorId })) === true;
  }
  prepareAimFacing(actorId: number, tick: number): boolean {
    return this.allyFacing.ask(actorId, () => this.events.emit({ type: 'ally.aiming', tick, actorId })) === true;
  }
  private readonly grounding = new ClaimPoint<number>();
  /** An actor owner supplied this tick's supported pose before ordinary ground snapping. */
  holdGrounding(actorId: number): void {
    this.grounding.claim(actorId);
  }
  prepareGrounding(actorId: number, tick: number): boolean {
    return this.grounding.ask(actorId, () => this.events.emit({ type: 'actor.grounding', tick, actorId })) === true;
  }
  readonly civilians: Civilians;
  readonly companion: Companion;
  readonly escorts: Escorts;
  readonly traffic: Traffic;
  private ambientTarget = 0;
  constructor(readonly world: SimWorld) {
    this.civilians = new Civilians(world);
    this.companion = new Companion(world);
    this.escorts = new Escorts(world);
    this.traffic = new Traffic(world);
  }
  /** Place collision-safe rectangular routines from authored navigation, never inside buildings. */
  populate(count: number, offscreen = false): void {
    const nav = this.world.systems.infected!.nav;
    let placed = 0;
    for (let z = nav.center.z - nav.ground.depth / 2 + 3; z < nav.center.z + nav.ground.depth / 2 - 6 && placed < count; z += 6) {
      for (let x = nav.center.x - nav.ground.width / 2 + 3; x < nav.center.x + nav.ground.width / 2 - 6 && placed < count; x += 6) {
        const points = [
          { x, z },
          { x: x + 3, z },
          { x: x + 3, z: z + 3 },
          { x, z: z + 3 },
        ];
        if (offscreen && !this.world.systems.infected!.director.offscreen(points[0])) continue;
        if (!points.every((p, i) => nav.visible(p, points[(i + 1) % 4], 0.65))) continue;
        const role = civilianRoles[placed % civilianRoles.length];
        const id = this.civilians.spawn(role.role, points[0], { waypoints: points, ambient: true });
        if (role.routine === 'walk-dog')
          this.civilians.spawn('dog', points[0], { pet: 'dog', owner: id, ambient: true, waypoints: [points[0]] });
        placed++;
      }
    }
    if (!offscreen && placed !== count) throw new Error('Insufficient safe civilian routines');
  }
  /** Per-level campaign authoring entry point; pets are separate. */
  configure(table: NpcTable, count = Math.round(table.density)): void {
    this.civilians.table = table;
    this.world.systems.infected!.population.levelCap = table.cap;
    this.ambientTarget = count;
    this.populate(Math.floor(count));
  }
  /** Checkpoint restoration rebinds E07's pooled brains (entity timers were rebased by `rebaseEntity`). */
  restore(): void {
    const ai = this.world.systems.infected!;
    for (const e of ai.active) ai.pool.push(e);
    ai.active.length = 0;
    ai.director.queue.length = 0;
    for (const e of this.world.entities.iterate()) {
      if (e.infected && !e.corpse) {
        ai.pool.pop();
        ai.active.push(e);
      }
    }
    this.civilians.restore();
    this.civilians.outbreak?.restore();
  }
  /** Stop density maintenance (owns its population through the outbreak layer). */
  setAmbient(count: number): void {
    this.ambientTarget = count;
  }
  private density(): void {
    if (!this.ambientTarget || this.world.tick % 60 !== 0) return;
    // Fractional low-tier targets (e.g. 3.6) alternate counts over ten seconds, preserving the average.
    const floor = Math.floor(this.ambientTarget),
      fraction = this.ambientTarget - floor;
    const desired = floor + Number(fraction > 0 && this.world.tick % 600 >= Math.round((1 - fraction) * 600));
    let count = 0;
    for (const e of this.world.entities.iterate())
      if (e.civilian?.ambient && !e.civilian.pet && !e.hidden && e.civilian.state !== 'finished') count++;
    // Density and quality cap future arrivals; existing people keep their IDs.
    if (count < desired) this.populate(desired - count, true);
  }
  update(): void {
    this.density();
    this.world.followers.observeCourier();
    this.civilians.update();
    this.world.followers.update();
    this.traffic.update();
  }
}
