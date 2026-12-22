import { officer } from './officer';
import { ease, tau, type Movement, type Pose } from './pose';
import { routines } from './routines';

function salute(t: number): Pose {
  // Raise the hand beside the helmet instead of across the face.
  const p = routines['npc-wave'](t),
    raised = ease(0, 0.34, t) * ease(1, 0.66, t),
    sweep = Math.sin(t * tau * 2) * raised;
  p.armR = [-0.14 - raised * 1.05, 0.167 * (1 - raised), 0.211 + raised * 0.15];
  p.foreArmR = [0.123 - raised * 1.3 + 0.28 * sweep, 0, 0.204 + 0.2 * raised];
  p.handR = [-0.3 * sweep, 0, -0.23 * (1 - raised)];
  return p;
}

/** The guardsman moves under his kit as the officer does; turnoutPoses.ts carries his falls, crawl and rise. */
export const soldier: Record<string, Movement> = { ...officer, 'npc-wave': salute };
