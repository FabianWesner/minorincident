import type { Mission } from './Mission';

/** The film sets how long the running story shot lasts, 0 ends it. The simulation stands still meanwhile, so the length changes nothing in it. */
export function paceCinematic(mission: Mission, seconds: number): void {
  if (mission.state.cinematic) mission.state.cinematic.seconds = seconds;
}
