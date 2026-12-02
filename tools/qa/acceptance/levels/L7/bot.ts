/** Owns the level's QA input policy, built from the shared walker and combat helpers. */
import type { BotFactory } from '../botContract';
import { strikeAt } from '../../../../../src/debug/bot/helpers';
import { emptyInput, type InputFrame } from '../../../../../src/core/InputFrame';
import { l7Rocket } from '../../../../../src/levels/L7/data';
import { l7CorridorAnchors } from '../../../../../src/levels/L7/corridor';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import { Walker } from '../../../../../src/debug/bot/Walker';
import { solidLargeCorpse } from '../../../../../src/sim/world/SolidRegistry';
import { l7DepartureOf, l7EncountersOf } from '../../../../../src/levels/L7/services';
import { dHypot } from '../../../../../src/core/deterministicMath';

const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => dHypot(a.x - b.x, a.z - b.z);

/** Shared L7 completion policy: pickup, road route, visible threats, group and bus. */
export class LevelSevenBot {
  private readonly walker = new Walker();
  // Walk around the inherited parked school bus south of the crater, with room for the full party.
  private readonly route = [
    { x: 88, z: 15 },
    { x: 88, z: 46 },
    { x: -30, z: 47 },
    { x: -36, z: 47 },
    { x: -36, z: 41.7 },
    { x: -50, z: 41.7 },
    { x: -50, z: 47 },
    { x: l7CorridorAnchors['l7-bus-boarding'].position[0], z: l7CorridorAnchors['l7-bus-boarding'].position[2] },
  ];
  private waypoint = 0;
  private avoidCorpses = false;
  private closeCombat = false;
  finished = false;
  constructor(
    private readonly w: SimWorld,
    readonly profile = 'complete',
  ) {}
  sample(): InputFrame {
    const w = this.w,
      p = w.entities.get(1)!,
      f = emptyInput();
    this.finished =
      l7DepartureOf(w)?.state.phase === 'done' ||
      w.systems.missions?.state.phase === 'result' ||
      w.systems.missions?.state.phase === 'progression';
    if (this.finished || w.storyLock || this.profile === 'idle' || p.health.current <= 0) return f;
    const blocker = w.solids.blockingBody(1);
    if (blocker && solidLargeCorpse(blocker)) this.avoidCorpses = true;
    const pickup = l7EncountersOf(w)!.state.started
      ? undefined
      : [...w.entities.iterate()].find(e => e.pickup && 'actionId' in e.pickup && e.pickup.actionId === l7Rocket.action);
    // Walk each corner through normal navigation. A body can occupy its exact
    // point, so accept a body-width approach before advancing the route.
    if (
      !pickup &&
      this.waypoint < this.route.length - 1 &&
      distance(p.transform, this.route[this.waypoint]) < (this.waypoint >= 3 ? 1.8 : 2)
    )
      this.waypoint++;
    const goal = pickup?.transform ?? this.route[this.waypoint];
    if (!this.avoidCorpses && !pickup && this.waypoint >= 3 && w.systems.infected!.nav.visible(p.transform, goal, 0.35)) {
      const dx = goal.x - p.transform.x,
        dz = goal.z - p.transform.z,
        d = dHypot(dx, dz);
      if (d > 0.2) f.move = { x: dx / d, z: dz / d };
    } else
      f.move =
        this.walker.step(
          w,
          goal,
          pickup ? 0.5 : this.waypoint >= 3 ? 0.2 : 1,
          `${pickup ? 'pickup' : 'bus'}-${this.waypoint}`,
          this.avoidCorpses,
          false,
        ) ?? f.move;
    if (pickup && distance(p.transform, goal) < 1.45) {
      f.move = { x: 0, z: 0 };
      f.interact = true;
    }
    const rocket = p.weapons!.RIGHT.rack.findIndex(s => s.id === l7Rocket.action);
    if (rocket >= 0) f.selectedSlot = { side: 'RIGHT', index: rocket };
    const enemies = w.systems
      .infected!.active.filter(
        e =>
          e.health.current > 0 &&
          !e.hidden &&
          !e.emerging &&
          !e.infectionRise &&
          distance(e.transform, p.transform) < 24 &&
          w.systems.infected!.nav.visible(p.transform, e.transform, 0),
      )
      .sort((a, b) => distance(a.transform, p.transform) - distance(b.transform, p.transform));
    if (enemies[0] && this.profile !== 'evade-only') {
      const nearest = distance(enemies[0].transform, p.transform);
      if (nearest < 6) this.closeCombat = true;
      else if (nearest > 9) this.closeCombat = false;
      // The authored L7 start carries the MG, not the L6 shotgun.
      const backup = p.weapons!.RIGHT.rack.findIndex(s => s.id === 'weapon.army-mg');
      const axe = p.weapons!.LEFT.rack.findIndex(s => s.id === 'weapon.fire-axe');
      // Use the carried crowd counter when surrounded. All attacks still use
      // ordinary input, weapon timing, cover and live collision.
      const surrounded = enemies.filter(e => distance(e.transform, p.transform) <= 2.5).length >= 3;
      if (surrounded && axe >= 0 && this.profile !== 'typical') {
        f.selectedSlot = { side: 'LEFT', index: axe };
        strikeAt(f, enemies[0], 'LEFT', p.transform, false);
      } else {
        if (this.closeCombat && backup >= 0) f.selectedSlot = { side: 'RIGHT', index: backup };
        strikeAt(f, enemies[0], 'RIGHT', p.transform, false);
      }
    }
    // Keep walking the marked route; followers use their catch-up route and
    // the boarding queue owns any remaining recovery at the destination.
    return f;
  }
}

/** Browser/debug factory for this level's supported policies. */
export const qaBot = { id: 'L7', create: ((world, policy) => new LevelSevenBot(world, policy)) as BotFactory };
