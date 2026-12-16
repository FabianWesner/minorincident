/**
 * Every level shows its result card before the game moves on (PO 2026-12-16: the stats card on every level, not only L1).
 * Levels whose controller continues straight to progression (autoContinue) or hand over by themselves still reach 'result'
 * in the sim; the UI holds the hand-over until the player presses Continue on the card. View-only: the sim is unchanged.
 */
import type { Mission } from '../sim/missions/Mission';
import type { SimWorld } from '../sim/root/SimWorld';
import { presentationOf } from '../presentation/levelPresentation';

const acknowledged = new WeakSet<Mission>();

/** The mission has a result the player has not confirmed yet. */
export function resultCardPending(mission: Mission | null | undefined): boolean {
  return !!mission && !!mission.state.result && !acknowledged.has(mission) && (mission.state.phase === 'result' || mission.state.phase === 'progression');
}

/** The card is on screen now: pending, and no ending sequence (title, credits) runs in front of it. */
export function resultCardVisible(world: SimWorld): boolean {
  const mission = world.systems.missions;
  if (!mission || !resultCardPending(mission)) return false;
  const ending = presentationOf(world).story?.ending?.(world);
  return !ending || ending.phase === 'done';
}

export function acknowledgeResult(mission: Mission): void {
  acknowledged.add(mission);
}
