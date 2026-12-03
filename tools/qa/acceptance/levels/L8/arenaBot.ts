/** Owns the level's QA input policy, built from the shared walker and combat helpers. */
import { emptyInput, type InputFrame } from '../../../../../src/core/InputFrame';
import { l8BossArenas, l8Route, inRect, type L8BossId } from '../../../../../src/levels/L8/data/bosses';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../../../src/sim/world/types';
import { Walker } from '../../../../../src/sim/bot/Walker';
import { strikeAt } from '../../../../../src/sim/bot/helpers';
import { l8Of } from '../../../../../src/levels/L8/access';
import { arenaBoss, carrierTarget } from '../../../../../src/levels/L8/actorState';
import { dHypot } from '../../../../../src/core/deterministicMath';
/** Uses visible windups and ordinary movement/weapon input; there is no damage or mission-state assistance. */
export class L8ArenaBot {
  private readonly walker = new Walker();
  constructor(private readonly w: SimWorld) {}
  sample(id: L8BossId, policy: 'skilled' | 'passive' | 'standing' | 'kite' = 'skilled', mgOnly = false): InputFrame {
    const w = this.w,
      f = emptyInput(),
      p = w.entities.get(1)!,
      zoo = l8Of(w.systems.missions!)!;
    const arena = zoo.state.arenas.find(a => a.id === id)!,
      def = l8BossArenas.find(a => a.id === id)!;
    if (p.health.current <= 0) return f;
    const intruder = this.intruder(p, zoo, policy);
    if (!arena.phase) return this.approachArena(f, p, id, def, intruder);
    if (policy === 'passive') return f;
    const enemies = this.arenaEnemies(arena, id);
    const targets = enemies.filter(e => w.systems.combat!.query.visible(p.transform, e!.transform));
    targets.sort((a, b) => {
      if (id === 'monkey' && arena.phase === 2)
        return (arenaBoss(b)!.slot === 6 ? 1 : 0) - (arenaBoss(a)!.slot === 6 ? 1 : 0);
      return (
        (w.tick < arenaBoss(b)!.exposedUntil ? 1 : 0) - (w.tick < arenaBoss(a)!.exposedUntil ? 1 : 0) ||
        dHypot(a!.transform.x - p.transform.x, a!.transform.z - p.transform.z) -
          dHypot(b!.transform.x - p.transform.x, b!.transform.z - p.transform.z)
      );
    });
    const target = intruder ?? targets[0];
    if (target) {
      const grabbed = policy === 'skilled' && zoo.bosses.swapBlocked();
      const action =
        !mgOnly && grabbed
          ? 'weapon.fire-axe'
          : !mgOnly && intruder && dHypot(intruder.transform.x - p.transform.x, intruder.transform.z - p.transform.z) < 8
            ? 'weapon.shotgun'
            : 'weapon.army-mg';
      const choice =
        w.systems.combat!.runner.loadout.activeEntries().find(e => e.id === action) ??
        w.systems.combat!.runner.loadout.activeEntries().find(e => e.id === 'weapon.army-mg');
      if (choice) {
        f.selectedSlot = { side: choice.side, index: choice.index };
        strikeAt(f, target, choice.side, p.transform, false);
        if (grabbed) f[choice.side === 'LEFT' ? 'left' : 'right'].down = true;
      }
    }
    if (policy === 'standing') return f;
    if (policy === 'kite') {
      const dx = p.transform.x - def.centre.x,
        dz = p.transform.z - def.centre.z,
        d = dHypot(dx, dz) || 1;
      f.move = { x: -dz / d + (dx / d) * (10 - d) * 0.12, z: dx / d + (dz / d) * (10 - d) * 0.12 };
      return f;
    }
    const tells = enemies.filter(e => e!.infected!.specialAttack?.stage === 'telegraph' || e!.infected!.specialAttack?.stage === 'active');
    const dangerous = tells.find(e => {
      const a = e!.infected!.specialAttack!;
      if (a.stage === 'recovery') return false;
      const dx = p.transform.x - a.area.x,
        dz = p.transform.z - a.area.z,
        cross = Math.abs(dx * a.area.dz - dz * a.area.dx),
        along = dx * a.area.dx + dz * a.area.dz;
      return ['gorilla.roar', 'gorilla.pound', 'elephant.swipe'].includes(a.move)
        ? dHypot(dx, dz) < a.area.radius + 1
        : cross < a.area.radius + (id === 'elephant' ? 2.5 : 1.2) && along > -2;
    });
    if (dangerous) {
      const a = dangerous.infected!.specialAttack!,
        dx = p.transform.x - a.area.x,
        dz = p.transform.z - a.area.z;
      if (['gorilla.roar', 'gorilla.pound', 'elephant.swipe'].includes(a.move)) {
        const d = dHypot(dx, dz) || 1;
        f.move = { x: dx / d, z: dz / d };
      } else {
        const sign = dx * -a.area.dz + dz * a.area.dx >= 0 ? 1 : -1,
          first = { x: -a.area.dz * sign, z: a.area.dx * sign },
          other = { x: -first.x, z: -first.z };
        const room = id === 'elephant' ? 6 : 3;
        f.move = w.solids.sweep(p, first, room) >= w.solids.sweep(p, other, room) ? first : other;
      }
    } else if (!intruder && dHypot(p.transform.x - def.centre.x, p.transform.z - def.centre.z) > def.radius - 5) {
      f.move = this.walker.step(w, def.centre, def.radius - 6, `arena-${id}-inside`) ?? f.move;
    } else if (target) {
      const dx = target.transform.x - p.transform.x,
        dz = target.transform.z - p.transform.z,
        d = dHypot(dx, dz) || 1;
      if (d > 12 || d < 5) f.move = { x: (dx / d) * (d > 12 ? 1 : -1), z: (dz / d) * (d > 12 ? 1 : -1) };
    } else {
      const hidden = enemies.sort(
        (a, b) =>
          dHypot(a!.transform.x - p.transform.x, a!.transform.z - p.transform.z) -
          dHypot(b!.transform.x - p.transform.x, b!.transform.z - p.transform.z),
      )[0];
      f.move = this.walker.step(w, hidden?.transform ?? def.centre, hidden ? 2 : 6, `arena-${id}-find-${hidden?.id ?? 0}`) ?? f.move;
    }
    return f;
  }
  /** A close intruder (6 m, or 22 m when it holds a group member) the skilled tour clears before resuming the animal. */
  private intruder(p: EntitySnapshot, zoo: NonNullable<ReturnType<typeof l8Of>>, policy: string): EntitySnapshot | undefined {
    const w = this.w;
    // The real tour keeps the tunnel cohort; clear a close intruder with the campaign shotgun before resuming the animal.
    const group = zoo
      .roster()
      .map(id => w.entities.get(id))
      .filter(e => e && !e.infected && !e.infection && e.health.current > 0);
    return policy === 'skilled'
      ? w.systems
          .infected!.active.filter(
            e =>
              e.health.current > 0 &&
              !arenaBoss(e) &&
              !carrierTarget(e) &&
              !e.hidden &&
              !e.emerging &&
              !e.infectionRise &&
              (dHypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z) < 6 ||
                (dHypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z) < 22 &&
                  group.some(
                    member =>
                      (member!.civilian?.state === 'grabbed' && member!.civilian.attacker === e.id) ||
                      e.infected!.human?.biteTargetId === member!.id,
                  ))) &&
              w.systems.combat!.query.visible(p.transform, e.transform),
          )
          .sort(
            (a, b) =>
              dHypot(a.transform.x - p.transform.x, a.transform.z - p.transform.z) -
              dHypot(b.transform.x - p.transform.x, b.transform.z - p.transform.z),
          )[0]
      : undefined;
  }
  /** Before the fight: walk to the arena (around fallen animals), clearing an intruder with the shotgun or the MG. */
  private approachArena(
    f: InputFrame,
    p: EntitySnapshot,
    id: L8BossId,
    def: (typeof l8BossArenas)[number],
    intruder: EntitySnapshot | undefined,
  ): InputFrame {
    const w = this.w;
    const stage = l8Route.find(stage => stage.id === id)!;
    const inside = inRect(p.transform, stage.zone);
    const marker = w.systems.missions!.state.marker;
    const approach = marker === 'l8-route' ? w.systems.missions!.def.anchors[marker] : def.entry;
    // Fallen zoo animals remain solid; plan a route around them when leaving a previous arena.
    f.move = this.walker.step(w, inside ? def.centre : approach, inside ? 5 : 0.75, `arena-${id}-${inside}`, true) ?? f.move;
    if (intruder) {
      const gun =
        w.systems.combat!.runner.loadout.activeEntries().find(e => e.id === 'weapon.shotgun') ??
        w.systems.combat!.runner.loadout.activeEntries().find(e => e.id === 'weapon.army-mg');
      if (gun) {
        f.selectedSlot = { side: gun.side, index: gun.index };
        strikeAt(f, intruder, gun.side, p.transform, false);
      }
    }
    return f;
  }
  /** The live animals of the arena (the lion's and the monkey leader's phase-one holdouts excluded). */
  private arenaEnemies(arena: NonNullable<ReturnType<typeof l8Of>>['state']['arenas'][number], id: L8BossId) {
    const w = this.w;
    return arena.ids
      .map(id => w.entities.get(id))
      .filter(
        e =>
          e?.infected &&
          e.health.current > 0 &&
          !e.infectionRise &&
          !(
            arena.phase === 1 &&
            ((id === 'lion' && arenaBoss(e)?.slot === 1) || (id === 'monkey' && arenaBoss(e)?.slot === 6))
          ),
      );
  }
}
