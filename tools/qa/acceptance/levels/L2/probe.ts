/** L2 sim-observer probe: the calm market before the doors, the first two minutes of contact after them, the ambush and
 * cluster sizes and the bridge route's encounter gaps. */
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import type { EntitySnapshot, GameEvent } from '../../../../../src/sim/world/types';
import type { LevelProbe } from '../probe';

const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

export class L2Probe implements LevelProbe {
  private beforeDoors = { samples: 0, nearest: Infinity };
  private releaseFirstTick: number | null = null;
  private maximum = { ambush: 0, cluster: 0 };
  private route = { metres: 0, ticks: 0, discontinuities: 0, maxEncounterGapM: 0 };
  private encounterIds = new Set<number>();
  private routePrevious: { x: number; z: number } | null = null;
  private encounterGap = 0;
  private contact = { ticks: 0, playerAttacks: 0, groupAttacks: 0, firstAttackSeconds: null as number | null };

  calm(world: SimWorld): boolean {
    return world.systems.missions?.state.l2?.phase === 'calm';
  }
  storyPhase(world: SimWorld): string | undefined {
    return world.systems.missions!.state.l2?.phase;
  }
  controllerPhase(world: SimWorld): string | undefined {
    return world.systems.missions!.state.l2?.phase;
  }
  onEvent(world: SimWorld, event: GameEvent): void {
    const m = world.systems.missions?.state;
    if (event.type !== 'infected.attack' || !m?.l2?.doorsOpenAt || event.tick - m.l2.doorsOpenAt > 120 * 60) return;
    if (event.targetId === 1) {
      this.contact.playerAttacks++;
      this.contact.firstAttackSeconds ??= (event.tick - m.l2.doorsOpenAt) / 60;
    } else if (world.entities.get(event.targetId)?.civilian?.ally?.role === 'firefighter') this.contact.groupAttacks++;
  }
  observe(world: SimWorld, alive: EntitySnapshot[]): void {
    const m = world.systems.missions!,
      s = m.state,
      player = world.entities.get(1)!;
    if (!s.l2) return;
    if (s.steps.bridge?.status === 'active' && s.phase === 'playing' && player.health.current > 0) {
      const delta = this.routePrevious ? distance(player.transform, this.routePrevious) : 0;
      this.routePrevious = { x: player.transform.x, z: player.transform.z };
      if (delta > 1) this.route.discontinuities++;
      else {
        this.route.metres += delta;
        this.encounterGap += delta;
      }
      this.route.ticks++;
      const nearby = alive.filter(
        e =>
          !e.hidden &&
          !e.pendingAdmission &&
          !e.emerging &&
          distance(e.transform, player.transform) <= 15 &&
          world.systems.combat!.query.visible(player.transform, e.transform, e.id),
      );
      for (const e of nearby) this.encounterIds.add(e.id);
      this.route.maxEncounterGapM = Math.max(this.route.maxEncounterGapM, this.encounterGap);
      if (nearby.length) this.encounterGap = 0;
    } else this.routePrevious = null;
    this.maximum.ambush = Math.max(this.maximum.ambush, s.l2.ambushIds.length);
    this.maximum.cluster = Math.max(this.maximum.cluster, s.l2.clusterIds.length);
    if (s.l2.doorsOpenAt && world.tick - s.l2.doorsOpenAt <= 120 * 60) this.contact.ticks++;
    if (!s.l2.doorsOpenAt) {
      const door = m.def.anchors['l2-market'];
      if (door) {
        this.beforeDoors.samples++;
        for (const e of alive) this.beforeDoors.nearest = Math.min(this.beforeDoors.nearest, distance(e.transform, door));
      }
    }
    if (s.l2.released && this.releaseFirstTick === null) this.releaseFirstTick = world.tick;
  }
  acceptance() {
    return {
      l2BeforeDoors: { ...this.beforeDoors, nearest: Number.isFinite(this.beforeDoors.nearest) ? this.beforeDoors.nearest : null },
      l2Contact: this.contact,
      l2Maximum: this.maximum,
      l2Route: { ...this.route, encounterIds: [...this.encounterIds] },
      releaseFirstTick: this.releaseFirstTick,
    };
  }
}
