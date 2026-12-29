import { arenaBoss, setArenaBoss } from '../../../../../src/levels/L8/actorState';
import { levelEightPresentation } from '../../../../../src/levels/L8/presentation';
/** L8 sim-observer probe: the sanctuary minute before the breach, the zoo escort route and its follower windows, solo-cage
 * waiting orders, infected sealed in closed pens or enclosures (not threats while sealed), tunnel entrances, monkey
 * descents and roof climbs. */
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../../../src/sim/world/types';
import { NavGrid } from '../../../../../src/sim/nav/NavGrid';
import { l8GateClosed, l8Route, l8EnclosureFootprints, inRect, monkeyRoofDrop, type L8GateContext } from '../../../../../src/levels/L8/data/bosses';
import { l8Of } from '../../../../../src/levels/L8/access';
import { physicalPathEntry } from '../../../accept/census';
import type { LevelProbe, Point, ProbeContext } from '../probe';
import assert from 'node:assert/strict';

/** Guard the L8-only pen and enclosure exclusions used by the shared threat proof. */
export function verifyPenFixtures(): void {
  const arenaStates = (['flamingo', 'lion', 'monkey', 'zebra', 'gorilla', 'elephant'] as const).map(id => ({
    id, phase: id === 'flamingo' || id === 'lion' ? 1 : 0, armed: id === 'flamingo' || id === 'lion',
  }));
  const flamingoContext = { arenas: arenaStates.map(a => (a.id === 'lion' ? { ...a, phase: 0, armed: false } : a)), sealed: false };
  assert(isConfinedInClosedL8Pen({ x: -60, z: -32 }, { arenas: arenaStates, sealed: false }));
  assert(!isConfinedInClosedL8Pen({ x: -40, z: -32 }, { arenas: arenaStates, sealed: false }));
  assert(!isConfinedInClosedL8Pen({ x: 0, z: -32 }, flamingoContext));
  // The pond exit stays open through the whole fight; the pen closes once the party stands in the next one.
  assert(!isConfinedInClosedL8Pen({ x: 0, z: -32 }, { ...flamingoContext, sealed: true }));
  const pondCleared = arenaStates.map(a => (a.id === 'flamingo' ? { ...a, phase: 3, armed: false } : a));
  assert(isConfinedInClosedL8Pen({ x: 0, z: -32 }, { arenas: pondCleared, sealed: false }));
  const penWalls = (gap: boolean) => [
    { x: -60, z: 12, y: 1, halfX: 22, halfZ: 0.3, halfY: 1 },
    { x: -60, z: 52, y: 1, halfX: 22, halfZ: 0.3, halfY: 1 },
    { x: -80, z: 32, y: 1, halfX: 0.3, halfZ: 20, halfY: 1 },
    ...(gap ? [{ x: -40, z: 22, y: 1, halfX: 0.3, halfZ: 10, halfY: 1 }, { x: -40, z: 45, y: 1, halfX: 0.3, halfZ: 7, halfY: 1 }] : [{ x: -40, z: 32, y: 1, halfX: 0.3, halfZ: 20, halfY: 1 }]),
  ];
  const sealed = new NavGrid({ width: 80, depth: 60 }, penWalls(false), 0.65, { x: -60, z: 30 });
  const leaky = new NavGrid({ width: 80, depth: 60 }, penWalls(true), 0.65, { x: -60, z: 30 });
  assert(isSealedInL8Enclosure(sealed, { x: -60, z: 30 }, { x: -30, z: 30 }));
  assert(!isSealedInL8Enclosure(leaky, { x: -60, z: 30 }, { x: -30, z: 30 }));
  assert(!isSealedInL8Enclosure(sealed, { x: -60, z: 30 }, { x: -55, z: 30 }));
  assert(!isSealedInL8Enclosure(sealed, { x: -30, z: 30 }, { x: -20, z: 30 }));
}

/** An escape-step infected inside a pen is not a route threat while both pen doors are shut. */
export function isConfinedInClosedL8Pen(position: { x: number; z: number }, context: L8GateContext): boolean {
  return l8Route.some(
    stage => inRect(position, stage.zone) && l8GateClosed(`${stage.id}.entry`, context) && l8GateClosed(`${stage.id}.exit`, context),
  );
}
/** c1-l8: an authored arena animal waiting in its own enclosure (e.g. the elephant before its yard fight) is physically
 * sealed when its whole body-clear region on `grid` lies inside that enclosure's footprint and does not hold the courier. */
export function isSealedInL8Enclosure(grid: NavGrid, at: { x: number; z: number }, courier: { x: number; z: number }): boolean {
  const pen = l8EnclosureFootprints.find(r => inRect(at, r)),
    start = grid.nearestCell(at.x, at.z);
  if (!pen || start < 0 || grid.blocked[start]) return false;
  const goal = grid.nearestCell(courier.x, courier.z),
    seen = new Uint8Array(grid.width * grid.depth),
    queue = [start];
  seen[start] = 1;
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    if (cell === goal || !inRect({ x: grid.x(cell), z: grid.z(cell) }, pen)) return false;
    const cx = cell % grid.width,
      cz = (cell - cx) / grid.width;
    for (const [nx, nz] of [
      [cx + 1, cz],
      [cx - 1, cz],
      [cx, cz + 1],
      [cx, cz - 1],
    ]) {
      if (nx < 0 || nz < 0 || nx >= grid.width || nz >= grid.depth) continue;
      const next = nz * grid.width + nx;
      if (!seen[next] && !grid.blocked[next]) {
        seen[next] = 1;
        queue.push(next);
      }
    }
  }
  return true;
}

/** The fixed ground point a monkey perched on the primate roof drops to (undefined for any other body or while it climbs). */
export function perchedDropPoint(e: EntitySnapshot): { x: number; z: number } | undefined {
  const boss = arenaBoss(e);
  return boss?.arena === 'monkey' && boss.roof && !boss.traversal ? { x: monkeyRoofDrop.x, z: monkeyRoofDrop.z } : undefined;
}

export class L8Probe implements LevelProbe {
  skipPhysicalPathEntry(_world: SimWorld, e: EntitySnapshot): boolean {
    return !!arenaBoss(e)?.traversal;
  }
  healthBarTraits(e: EntitySnapshot) {
    return {
      hidden: levelEightPresentation.actor?.traits?.(e)?.healthBarHidden,
      mandatory: levelEightPresentation.actor?.traits?.(e)?.healthBarMandatory,
    };
  }
  setupHealthBarFixture(label: string, e: EntitySnapshot): void {
    if (label === 'engaged arena boss')
      setArenaBoss(e, { arena: 'gorilla', slot: 0, engaged: true, exposedUntil: 0, readyAt: 0 });
    else if (label === 'elephant waiting in its arena, player-hit')
      setArenaBoss(e, { arena: 'elephant', slot: 0, engaged: false, exposedUntil: 0, readyAt: 0 });
    else if (label === 'elephant engaged finale boss far/healthy')
      setArenaBoss(e, { arena: 'elephant', slot: 0, engaged: true, exposedUntil: 0, readyAt: 0 });
  }
  readonly escortPath = l8Route.flatMap(stage => {
    const x = (stage.zone.x0 + stage.zone.x1) / 2,
      z = (stage.zone.z0 + stage.zone.z1) / 2;
    return [...stage.nodes, { x, z }, ...(stage.exit ? [{ x: stage.exit.x, z: stage.exit.z }] : [])];
  });
  readonly followerPace = { phase: 'phase/breached', members: 7 };
  readonly exclusionRows = ['step/escape', 'phase/breached'];

  /** Zoo controller state (null on other levels). */
  capture(world: SimWorld) {
    return { l8: structuredClone(l8Of(world.systems.missions!)?.state ?? null) };
  }

  calm(world: SimWorld): boolean {
    return !l8Of(world.systems.missions)?.state.breachedAt;
  }
  storyPhase(world: SimWorld): string | undefined {
    return l8Of(world.systems.missions!)?.state.breachedAt ? 'breached' : 'sanctuary';
  }
  controllerPhase(world: SimWorld): string | undefined {
    const l8 = l8Of(world.systems.missions!)!;
    return world.systems.vehicles?.active === l8.state.carId ? 'boarding' : l8.state.breachedAt ? 'breached' : 'sanctuary';
  }
  followerWindow(world: SimWorld): string {
    const l8 = l8Of(world.systems.missions!)!;
    return l8.protecting()
      ? 'protect'
      : world.systems.vehicles!.active !== null
        ? 'aboard'
        : l8.boarding()
          ? 'boarding'
          : `escort/${l8.state.arenas.find(a => a.phase !== 3)?.id ?? 'apc-approach'}`;
  }
  /** Solo-cage orders deliberately hold the party outside the active animal gate; counted for audit visibility. */
  arenaWait(world: SimWorld, e: EntitySnapshot): boolean {
    const active = l8Of(world.systems.missions!)!.state.arenas.find(arena => arena.phase === 1 || arena.phase === 2);
    if (!active) return false;
    if (e.companion?.arenaWait || e.civilian?.survivor?.arenaWait || e.civilian?.ally?.arenaWait) return true;
    // PO 2026-12-16 (lane/l8-arenas-2): armed soldiers follow her into the running cage fight and hold a firing spot behind
    // her (zoo/boarding.ts waitSlot). Holding that spot while she dodges is fighting, not escort walking, like the arena wait.
    const ally = e.civilian?.ally,
      stage = l8Route.find(r => r.id === active.id);
    return !!(ally?.role === 'soldier' && ally.gun && stage && inRect(e.transform, stage.zone));
  }
  /** The escape-escort window begins at the breach; the deliberate sanctuary minute is outside its pace/wait denominator. */
  followerExcluded(world: SimWorld): boolean {
    return !l8Of(world.systems.missions!)?.state.breachedAt;
  }
  /** Orchestrator rule 2026-11-12: infected confined inside intentionally closed arena pens are not unreachable threats,
   * in any post-breach census (escape step or breach phase); only those, and only while their pen gates are closed. */
  censusExclusions(ctx: ProbeContext, alive: EntitySnapshot[], activeKeys: readonly string[]): Set<string> {
    const w = ctx.world,
      player = w.entities.get(1)!;
    const gate = activeKeys.some(key => this.exclusionRows.includes(key))
      ? { arenas: l8Of(w.systems.missions!)!.state.arenas, sealed: !!l8Of(w.systems.missions!)!.state.sealedAt }
      : undefined;
    if (!gate) return new Set();
    // c1-l8: the same census also leaves out an authored arena animal that is physically sealed in its own enclosure
    // (body-clear region inside the footprint, courier outside it), e.g. the elephant before its yard fight.
    const arenaAnimals = new Set(l8Of(w.systems.missions!)!.state.arenas.flatMap(a => a.ids));
    // While the courier is sealed in a boss pen (entry armed and exit shut, the PO's arena design), a body outside that
    // pen is confined away from her the same way a body sealed inside a pen is confined away from a courier outside it.
    const courierPen = isConfinedInClosedL8Pen(player.transform, gate)
      ? l8Route.find(stage => inRect(player.transform, stage.zone))
      : undefined;
    return new Set(
      alive
        .filter(
          e =>
            isConfinedInClosedL8Pen(e.transform, gate) ||
            (!!courierPen && !inRect(e.transform, courierPen.zone)) ||
            (arenaAnimals.has(e.id) &&
              isSealedInL8Enclosure(
                ctx.paths.bodyGrid(w.systems.infected!.navigation.grid(e.transform), e.combat?.radius ?? 0.35),
                e.transform,
                player.transform,
              )),
        )
        .map(e => ctx.identity(e)),
    );
  }
  authoredRoute(world: SimWorld, e: EntitySnapshot): { authored: Point[]; entrance?: { ox: number; oz: number } } {
    const authored: Point[] = [];
    // Orchestrator decision 2026-12-14 (g-l8-globals round 5, L8-06 seed 1): perching on the primate roof is a designed
    // mechanic and the monkey comes down at one fixed drop point to attack. A perched roof harasser is measured from that
    // drop point, so it counts only when the drop point itself has a reasonable path to her. This corrects where the body
    // is measured from (a roof cell has no ground path), not the target.
    const perched = perchedDropPoint(e);
    if (perched) return { authored, entrance: { ox: perched.x, oz: perched.z } };
    // Keep entrance actors in the denominator. Their native path is the
    // authored tunnel walk followed by ordinary navigation from its exit.
    const entrance = e.emerging
      ? l8Of(world.systems.missions!)?.state.outlets.find(outlet => outlet.walking?.some(q => q.id === e.id))
      : undefined;
    // Monkeys physically drop back to the public doorway when the courier leaves.
    // Count only the descent currently owned by the live controller, including its full remaining leg.
    const descent = arenaBoss(e)?.traversal;
    if (descent && !descent.roof) authored.push(descent.to);
    if (!authored.length && !entrance) {
      const entry = physicalPathEntry(world, e, world.systems.infected!.navigation.grid(e.transform), entity => this.skipPhysicalPathEntry(world, entity));
      if (entry) authored.push(entry);
    }
    return { authored, entrance };
  }
  /** The primate roof harassers sampled mid-way up their scripted climb are airborne, not ground bodies with a path to
   * measure; on the roof and on the way down they count as before (the descent above). Orchestrator decision 2026-12-14
   * (g-l8-globals round 6, L8-06 seed 3): a flamingo in flight (its fly-home arc) is airborne the same way; once it lands
   * it counts as before. */
  skipBoundedSample(e: EntitySnapshot): boolean {
    const traversal = arenaBoss(e)?.traversal;
    return !!traversal?.roof || (arenaBoss(e)?.arena === 'flamingo' && !!traversal?.flight);
  }
}
