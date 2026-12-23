import { officer } from './officer';
import { ease, tau, type Movement } from './pose';
import { rescue } from './rescue';
import { routines } from './routines';

const adjust =
  (movement: Movement, change: (p: ReturnType<Movement>, t: number) => void): Movement =>
  t => {
    const p = movement(t);
    change(p, t);
    return p;
  };

/** The paramedic runs and takes blows under her pack as the officer does under his vest, and keeps her hands clear of her face. */
export const medic: Record<string, Movement> = {
  ...officer,
  // The raised arm swings out beside the head instead of across the mouth.
  'npc-wave': adjust(routines['npc-wave'], (p, t) => {
    const raised = ease(0, 0.25, t) * ease(1, 0.77, t),
      sweep = Math.sin(t * tau * 2);
    p.armR = [-0.136 - 1.35 * raised, 0.167, 0.211 + 0.36 * raised];
    p.foreArmR = [0.123 - raised * (0.95 + 0.4 * sweep), 0.269 * (1 - raised), 0.204 + 0.25 * raised];
  }),
  // Palms out at chest height.
  'npc-stand-back': adjust(rescue['npc-stand-back'], p => {
    for (const s of ['L', 'R']) {
      p['arm' + s][2] -= 0.42;
      p['foreArm' + s][2] -= 0.35;
    }
  }),
  'npc-hug': adjust(rescue['npc-hug'], p => {
    p.armR[2] -= 0.4;
    p.head[2] += 0.16;
  }),
};
