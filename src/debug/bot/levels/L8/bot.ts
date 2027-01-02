import { arenaBoss } from '../../../../levels/L8/actorState';
/** Owns the level's QA input policy, built from the shared walker and combat helpers. */
import type { BotFactory } from '../../contract';
import type { EntitySnapshot } from '../../../../sim/world/types';
import { L8ArenaBot } from './arenaBot';
import { l8BossArenas, l8Route } from '../../../../levels/L8/data/bosses';
import { strikeAt } from '../../../../sim/bot/helpers';
import { emptyInput, type InputFrame } from '../../../../core/InputFrame';
import type { SimWorld } from '../../../../sim/root/SimWorld';
import { Walker } from '../../../../sim/bot/Walker';
import { corpseDetour } from '../../../../sim/steering/corpseDetour';
import { lyingDiscs } from '../../../../levels/L8/arenas/elephantBody';
import { l8Of } from '../../../../levels/L8/access';
import { dHypot } from '../../../../core/deterministicMath';
/** Shared seeded policy: explore, hold the group together, fight only threats on the route, board the APC. */
export class LevelEightBot {
  finished = false;
  /** The dead elephant is longer than the circle that the walker takes for a corpse: it ran against his rump beside the lorry. */
  private readonly walker = new Walker(undefined, body => (body.archetype.endsWith('.elephant') ? lyingDiscs(body, 0.35) : undefined));
  private breachHoldStarted = 0;
  private escapeLeg = 0;
  private tourReturned = false;
  private readonly arenas: L8ArenaBot;
  constructor(
    private readonly w: SimWorld,
    readonly profile = 'complete',
  ) {
    this.arenas = new L8ArenaBot(w);
  }
  sample(): InputFrame {
    const w = this.w,
      m = w.systems.missions!,
      zoo = l8Of(m)!,
      f = emptyInput(),
      player = w.entities.get(1)!;
    this.finished = m.state.phase === 'result' || m.state.phase === 'progression';
    if (this.finished || this.profile === 'idle' || player.health.current <= 0) return f;
    const p = player.transform;
    if (w.systems.vehicles!.active !== null) {
      f.brake = true;
      return f;
    }
    const calm = !zoo.state.breachedAt;
    if (!calm && this.profile === 'threat-passive') {
      this.breachHoldStarted ||= w.tick;
      if (w.tick - this.breachHoldStarted < 60 * 60) return f;
    }
    // After the opening hold the courier walks the group back into the plaza; the doors shut once everyone is inside.
    const unsealed = !calm && !zoo.protecting() && !zoo.state.sealedAt;
    if (!calm && !zoo.protecting() && !unsealed && this.profile === 'complete') {
      const next = zoo.state.arenas.find(a => a.phase !== 3);
      if (next) return this.arenas.sample(next.id);
    }
    if (!calm && !zoo.protecting() && !unsealed && this.profile === 'threat-passive') {
      const next = zoo.state.arenas.find(a => a.phase !== 3);
      if (next) return this.arenas.sample(next.id, 'passive');
    }
    if (!calm && !zoo.protecting()) {
      const arena = zoo.state.arenas.find(a => a.phase !== 3);
      if (arena && this.profile === 'arena-tour') return this.arenas.sample(arena.id);
    }
    const door = zoo.door(),
      car = w.systems.vehicles!.cars.get(zoo.state.carId)!.entity.vehicle!;
    const passengerDoor = w.systems.vehicles!.passengerDoor(zoo.state.carId);
    const boarded = zoo.passengers().every(id => car.passengers?.some(p => p.id === id && p.phase === 'seated'));
    // Cover the rear passenger queue on foot; the APC has no gun. Using the
    // driver's side door as this origin leaves the rear evacuees >10 m away
    // on the redesigned north-facing APC. Board the driver last.
    let target =
      calm || zoo.protecting()
        ? m.def.anchors.arrival
        : m.state.steps.sanctuary.status === 'active'
          ? m.def.anchors['zoo-gate']
          : boarded
            ? door
            : { x: passengerDoor.x - 4, z: passengerDoor.z + 2 };
    if (!calm && !zoo.protecting() && this.profile === 'runner') {
      const priorPensClear = zoo.state.arenas.filter(a => a.id !== 'elephant').every(a => a.phase === 3);
      if (priorPensClear) {
        // The elephant leg starts at the gorilla exit. Follow its authored
        // nodes through the service lane and into the yard.
        const road = l8Route.flatMap(stage => stage.nodes);
        // Cleared pens seal behind the party. A runner first observing this
        // state starts at the final leg instead of seeking the locked plaza.
        if (this.escapeLeg === 0) this.escapeLeg = road.length - l8Route.at(-1)!.nodes.length;
        if (p.x > 85 && p.z > 46) this.escapeLeg = road.length;
        while (this.escapeLeg < road.length && dHypot(p.x - road[this.escapeLeg].x, p.z - road[this.escapeLeg].z) < 2) this.escapeLeg++;
        target = this.escapeLeg < road.length ? road[this.escapeLeg] : { x: 90, z: 60 };
      } else target = p.x < 85 ? { x: 90, z: 60 } : { x: passengerDoor.x - 4, z: passengerDoor.z + 2 };
    }
    if (zoo.protecting()) this.escapeLeg = 0;
    if (unsealed) target = m.def.anchors['central-plaza'];
    else if (!calm && !zoo.protecting() && !boarded && this.profile !== 'runner') {
      // The east service lane is the only way to the yard: walk its route nodes, then the nav takes over inside the yard.
      const road = l8Route.at(-1)!.nodes;
      if (p.x > 85 && p.z > 46) this.escapeLeg = road.length;
      while (this.escapeLeg < road.length && dHypot(p.x - road[this.escapeLeg].x, p.z - road[this.escapeLeg].z) < 2) this.escapeLeg++;
      if (this.escapeLeg < road.length) target = road[this.escapeLeg];
    }
    // The final kill can leave the courier on the far side of the paddock.
    // Rejoin its public entry before waiting for followers held outside the yard.
    const arenaExit = l8BossArenas.at(-1)!.entry;
    if (this.profile === 'arena-tour' && zoo.state.arenas.every(a => a.phase === 3) && dHypot(p.x - arenaExit.x, p.z - arenaExit.z) < 2)
      this.tourReturned = true;
    const returning = this.profile === 'arena-tour' && zoo.state.arenas.every(a => a.phase === 3) && !this.tourReturned;
    if (returning) target = arenaExit;
    if (!calm) this.fireAtNearest(f, player);
    // A boss corpse beside the APC (seed 3: elephant at 88,70) blocks the straight walk to the door; step around it like the group does.
    // The shared corpse-aware walker also plans the approach through the fenced yard.
    if (!calm && boarded) target = corpseDetour(w, player, target)?.[0] ?? target;
    f.move =
      this.walker.step(w, target, calm ? 1 : 0.35, calm ? 'explore' : `apc-${this.escapeLeg}`, !calm && !zoo.protecting() && !unsealed) ??
      f.move;
    if (!calm) {
      const cue = w.systems.infected!.active.find(
        e =>
          e.health.current > 0 &&
          e.infected!.state === 'attack' &&
          (e.infected!.heardTargetId ?? e.infected!.human?.targetId ?? 1) === 1 &&
          dHypot(e.transform.x - p.x, e.transform.z - p.z) < 4,
      );
      if (cue) {
        const b = cue.infected!,
          a = { x: -b.dz, z: b.dx },
          other = { x: b.dz, z: -b.dx };
        f.move = w.solids.sweep(player, a, 2) >= w.solids.sweep(player, other, 2) ? a : other;
      }
    }
    if (!calm && boarded && dHypot(p.x - door.x, p.z - door.z) < 1.8) {
      f.move = { x: 0, z: 0 };
      f.interact = true;
    }
    return f;
  }
  /** Fires the army MG at the nearest engaged infected in view (16 m, line of sight), unless the profile only evades. */
  private fireAtNearest(f: InputFrame, player: EntitySnapshot): void {
    const w = this.w,
      p = player.transform;
    const enemies = w.systems
      .infected!.active.filter(
        e =>
          e.health.current > 0 &&
          (!arenaBoss(e) || arenaBoss(e)!.engaged) &&
          !e.hidden &&
          !e.emerging &&
          !e.infectionRise &&
          dHypot(e.transform.x - p.x, e.transform.z - p.z) < 16 &&
          w.systems.infected!.director.inPlayerView(e.transform, 16, 1, 5) &&
          w.systems.infected!.nav.visible(p, e.transform, 0),
      )
      .sort((a, b) => dHypot(a.transform.x - p.x, a.transform.z - p.z) - dHypot(b.transform.x - p.x, b.transform.z - p.z));
    const enemy = enemies[0];
    if (enemy && this.profile !== 'evade-only' && this.profile !== 'runner') {
      const gun = w.systems.combat!.runner.loadout.activeEntries().find(e => e.id === 'weapon.army-mg');
      if (gun) {
        f.selectedSlot = { side: gun.side, index: gun.index };
        strikeAt(f, enemy, gun.side, p, false);
      }
    }
  }
}

/** Browser/debug factory for this level's supported policies. */
export const qaBot = {
  planner: (world: SimWorld) => new LevelEightBot(world, 'complete'),
  id: 'L8',
  create: ((world, policy) => new LevelEightBot(world, policy)) as BotFactory,
};
