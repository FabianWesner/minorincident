/** The moments at which the game shows the Mega: its introduction on the road, its way in through the wall, its hands on the
 * console. The courier stands still for as long as the picture is away from her, and nobody starts a blow at her. */
import { dAtan2, dHypot } from '../../../core/deterministicMath';
import { resetResponse } from '../../../core/MotionResponse';
import type { InfectedSpecialMove } from '../../../data/infected';
import type { MissionState } from '../../../sim/missions/types';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../../sim/world/types';

/** Ticks. It stands and roars, or tears at the cable, for the first part; then it goes on. */
export const megaShowing = {
  reveal: 300,
  named: 120,
  entrance: 210,
  cable: 130,
  /** A key ends it from here on: a shot fired in the fight must not turn it into a flash. */
  least: 60,
  roars: { reveal: 110, entrance: 75 },
  /** The introduction waits until it is this near, on open ground. */
  nearM: 32,
} as const;

export type MegaShowing = { scene: 'reveal' | 'entrance' | 'cable'; elapsed: number; left: number };

/** Which of the three plays, and for how long already. */
export function megaShowingOf(state: MissionState): MegaShowing | undefined {
  if (state.states['mega-reveal-active']) {
    const elapsed = state.counters['mega-reveal-ticks'] ?? 0;
    return { scene: 'reveal', elapsed, left: megaShowing.reveal - elapsed };
  }
  const left = state.counters['mega-showing-left'] ?? 0;
  if (!left) return undefined;
  const scene = state.states['cure-cable-cut'] ? 'cable' : 'entrance';
  return { scene, elapsed: megaShowing[scene] - left, left };
}

/** Whether she could see it from where she stands: near, in front of walls and houses, not in the corn. */
export function megaInSight(world: SimWorld, mega: EntitySnapshot): boolean {
  const at = mega.transform,
    her = world.entities.get(1)!.transform,
    { director, hearing } = world.systems.infected!;
  return (
    !mega.hidden &&
    !mega.infected?.hidden &&
    dHypot(at.x - her.x, at.z - her.z) <= megaShowing.nearM &&
    director.inFrame(at, 1, true) &&
    hearing.lineOfSight(at, her) &&
    !hearing.concealed(at) &&
    !hearing.concealed(her)
  );
}

/** Its part in the picture. True: it stands for it, and its brain rests this tick. */
export function poseMega(world: SimWorld, e: EntitySnapshot): boolean {
  const mission = world.systems.missions,
    showing = mission && megaShowingOf(mission.state),
    b = e.infected!;
  const until = showing && (showing.scene === 'cable' ? megaShowing.cable : megaShowing.roars[showing.scene]);
  if (!showing || !until || showing.elapsed >= until || e.health.current <= 0) {
    if (b.specialAttack?.attackId === poseId(e)) delete b.specialAttack;
    return false;
  }
  const cable = showing.scene === 'cable',
    towards = cable ? mission.def.anchors['cure-console'] : world.entities.get(1)!.transform,
    { x, z } = e.transform,
    dx = towards.x - x,
    dz = towards.z - z,
    move: InfectedSpecialMove = cable ? 'alpha.ground-slam' : 'alpha.roar';
  if (b.specialAttack?.attackId !== poseId(e)) {
    world.systems.infected!.cancelSpecial(e.id);
    // It stands at once: with the way it still had on, it ran four metres out of the picture.
    if (e.locomotion) resetResponse(e.locomotion);
    b.specialAttack = {
      move,
      attackId: poseId(e),
      stage: 'active',
      startTick: world.tick,
      activeTick: world.tick,
      cooldownExpiry: world.tick,
      recoveryUntil: world.tick,
      target: { id: 1, x: towards.x, z: towards.z },
      area: { x, z, radius: 0, dx: 1, dz: 0 },
      hitIds: [],
    };
  }
  e.transform.yaw = -dAtan2(dz, dx);
  e.combat!.attacking = false;
  b.state = 'chase';
  return true;
}
/** Below every attack a fight gives out. */
const poseId = (e: EntitySnapshot): number => -e.id;
