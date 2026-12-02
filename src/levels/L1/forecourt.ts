/**
 * The garage forecourt while the courier picks up the bat (the L1 `beforeInfectedTick` and `drivesActor` hooks): only the
 * nearest pursuers keep her, the rest (and the garage-house residents) wait behind the garage. Also the respawn pause of
 * the human brain. The per-tick forecourt state is recomputed from live positions every tick and is never saved.
 */
import { phaseOf } from '../../core/agent';
import { keyed } from '../../sim/world/AgentKeys';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import type { InfectedState } from '../../sim/ai/types';
import type { HumanBrain } from '../../sim/ai/Search';
import type { InfectedSystem } from '../../sim/ai/infected/InfectedSystem';
import { endBite } from '../../sim/ai/infected/bites';
import { steerHuman } from '../../sim/ai/infected/routing';
import { look } from '../../sim/ai/infected/humanSearch';
import { place } from '../../sim/ai/infected/bodies';
import { l1v2 } from './data';
import { dHypot } from '../../core/deterministicMath';

type Forecourt = { at: { x: number; z: number } | null; readonly pursuers: Set<number> };
const forecourts = new WeakMap<InfectedSystem, Forecourt>();
function forecourtOf(sys: InfectedSystem): Forecourt {
  let state = forecourts.get(sys);
  if (!state) forecourts.set(sys, (state = { at: null, pursuers: new Set() }));
  return state;
}

/** The human brain's L1 take-overs: respawn's cleared ring lasts for the full pause (forecourt diversion and noticing
 *  another human must not replace that pause with a new approach), then the forecourt diversion. */
export function forecourtHumanBrain(world: SimWorld, e: EntitySnapshot): boolean {
  const sys = world.systems.infected!,
    b = e.infected!,
    brain = b.human!,
    tick = world.tick;
  if (brain.ignoreId === 1 && tick < brain.ignoreUntil && tick < brain.pauseUntil) {
    look(sys, e, brain);
    return true;
  }
  return divertFromForecourt(sys, e, b, brain);
}

/** L1: while the courier is at the garage (bat pickup) only the nearest `maxPursuers` infected may pursue her.
 * Recomputed from live positions every tick (also after a checkpoint restore); the rest are handled in `divertFromForecourt`.
 * Beyond the garage radius everyone resumes normal pursuit and combat. */
export function prepareForecourt(sys: InfectedSystem, player: { x: number; z: number }): void {
  const state = forecourtOf(sys);
  state.at = null;
  state.pursuers.clear();
  if (sys.world.scenario !== 'L1') return;
  const district = sys.world.systems.districts?.districts[0],
    anchor = district?.layout.anchors['garage-door']?.position;
  if (!district || !anchor) return;
  const garage = { x: anchor[0] + district.origin[0], z: anchor[2] + district.origin[1] };
  if (dHypot(player.x - garage.x, player.z - garage.z) > l1v2.forecourt.playerRadiusM) return;
  state.at = garage;
  const cfg = l1v2.forecourt;
  const nearby = sys.active.filter(
    e =>
      e.health.current > 0 &&
      e.infected?.human &&
      !e.emerging &&
      !e.infectionRise &&
      dHypot(e.transform.x - garage.x, e.transform.z - garage.z) < cfg.divertRadiusM,
  );
  nearby.sort(
    (a, b) =>
      dHypot(a.transform.x - player.x, a.transform.z - player.z) - dHypot(b.transform.x - player.x, b.transform.z - player.z) ||
      a.id - b.id,
  );
  for (const e of nearby.slice(0, cfg.maxPursuers)) state.pursuers.add(e.id);
}
/** L1: the excess lose the courier while she is at the bat; those already on their way wait `holdM` behind the garage, away
 * from her route to the fire station. Everyone notices her normally again once she is beyond `playerRadiusM`. */
export function divertFromForecourt(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, brain: HumanBrain): boolean {
  const state = forecourtOf(sys),
    garage = state.at,
    cfg = l1v2.forecourt;
  if (!garage || state.pursuers.has(e.id)) return false;
  const houseIds = sys.world.systems.missions?.state.l1?.house?.ids,
    residentIndex = houseIds?.indexOf(e.id) ?? -1;
  const resident = residentIndex >= 0;
  const away = dHypot(e.transform.x - garage.x, e.transform.z - garage.z);
  if (!resident && away >= cfg.divertRadiusM) return false;
  // Keep systemic street fights. Only courier pursuit and approaches into the apron are rerouted.
  if (!resident && brain.targetId > 1 && (brain.mode === 'chase' || brain.mode === 'bite') && away > cfg.playerRadiusM) return false;
  const tick = sys.world.tick;
  brain.ignoreId = 1;
  brain.ignoreUntil = tick + 90;
  if (!resident && brain.mode === 'wander') return false;
  if (resident && brain.mode === 'bite') endBite(sys, e, b, brain, false);
  brain.targetId = 0;
  brain.cueUntil = 0;
  brain.biteTargetId = 0;
  brain.looking = false;
  brain.pauseUntil = 0;
  b.targetId = 0;
  b.grabUntil = 0;
  e.combat!.attacking = false;
  const station = sys.world.systems.missions?.def.anchors['fire-bay-trigger'];
  const bx = station ? garage.x - station.x : 1,
    bz = station ? garage.z - station.z : 0,
    bl = dHypot(bx, bz) || 1;
  // Each resident needs its own waiting place: modulo slots stacked up to
  // three bodies on one goal and separation pushed them inside the hold line.
  const side = (resident ? residentIndex - (l1v2.house.count - 1) / 2 : phaseOf(keyed(e), 7) - 3) * 2.5;
  let cell = sys.nav.nearestCell(
    garage.x + (bx / bl) * cfg.holdM - (bz / bl) * side,
    garage.z + (bz / bl) * cfg.holdM + (bx / bl) * side,
    e.combat!.radius,
  );
  if (resident) {
    // Leave room for the arrival tolerance and nav-cell snap so the actual
    // waiting body stays at least holdM back, including two-body separation.
    const margin = 0.5 + sys.nav.cellSize + e.combat!.radius * 2;
    for (let hold = cfg.holdM + margin; hold < cfg.divertRadiusM; hold += 0.5) {
      cell = sys.nav.nearestCell(
        garage.x + (bx / bl) * hold - (bz / bl) * side,
        garage.z + (bz / bl) * hold + (bx / bl) * side,
        e.combat!.radius,
      );
      if (cell >= 0 && dHypot(sys.nav.x(cell) - garage.x, sys.nav.z(cell) - garage.z) >= cfg.holdM + margin) break;
      cell = -1;
    }
  }
  if (cell < 0) {
    brain.mode = 'wander';
    brain.hasGoal = false;
    b.state = 'wander';
    return false;
  }
  brain.mode = 'attracted';
  brain.goalX = sys.nav.x(cell);
  brain.goalZ = sys.nav.z(cell);
  brain.hasGoal = true;
  brain.search.until = tick + 90;
  b.state = 'attracted';
  if (resident) {
    // The authored waiting residents keep this assignment through civilian
    // sightings; ordinary perception resumes when the courier leaves.
    if (dHypot(brain.goalX - e.transform.x, brain.goalZ - e.transform.z) > 0.5)
      steerHuman(sys, e, brain, { x: brain.goalX, z: brain.goalZ }, brain.runSpeed * 0.85);
    else look(sys, e, brain);
    place(sys, e);
    return true;
  }
  return false;
}
