import { officer } from './officer';
import { pulse, tau, type Movement } from './pose';
import { rescue } from './rescue';

const adjust =
  (movement: Movement, change: (p: ReturnType<Movement>, t: number) => void): Movement =>
  t => {
    const p = movement(t);
    change(p, t);
    return p;
  };

/** High knees and elbows bent at her ribs: a thigh comes up as its boot swings through (GaitStyle.highStep). */
const sprint = (movement: Movement): Movement =>
  adjust(movement, (p, t) => {
    const swing = Math.cos(t * tau - 0.32);
    p.hip[4] = (p.hip[4] ?? 0) + 0.012;
    for (const [s, k, at] of [
      ['L', -1, t],
      ['R', 1, (t + 0.5) % 1],
    ] as const) {
      const lift = pulse(0.34, 0.66, 0.98, at),
        drive = k * swing;
      p['leg' + s][2] += 0.52 * lift;
      p['shin' + s][2] -= 0.42 * lift;
      p['foot' + s][2] += 0.1 * lift;
      p['arm' + s] = [-0.1 * k, 0, -0.42 + 0.8 * drive];
      // The kit pass (turnoutPoses.ts) lets the left forearm down again.
      p['foreArm' + s] = [0.1 * k, 0.5 * k, 1.75 + 0.3 * drive + (s === 'L' ? 0.62 : 0)];
      p['hand' + s] = [0, 0, 0.3];
    }
  });

/** The paramedic runs and takes blows under her pack as the officer does under his vest. medicPoses.ts carries her crawl and rise. */
export const medic: Record<string, Movement> = {
  ...officer,
  run: sprint(officer.run),
  'civ-flee': sprint(officer['civ-flee']),
  // Knees give and the chest leans into the shot, then the kick runs down to the hips.
  shoot: adjust(rescue.shoot, (p, t) => {
    const kick = pulse(0, 0.169, 0.79, t);
    p.hip = [0, -0.24, 0, 0.05 - 0.055 * kick, -0.055 + 0.012 * kick];
    p.torso[2] -= 0.12;
    p.torso[1] += 0.12 * kick;
    p.head[2] += 0.1;
  }),
  // Weight on the back leg for the wind-up, over the front leg for the blow.
  'ally-swing': adjust(officer['ally-swing'], (p, t) => {
    const load = pulse(0, 0.22, 0.42, t),
      blow = pulse(0.3, 0.52, 1, t);
    p.hip[3] = (p.hip[3] ?? 0) - 0.05 * load + 0.07 * blow;
    p.hip[4] = (p.hip[4] ?? 0) - 0.04 * load - 0.06 * blow;
    p.torso[2] -= 0.3 * blow;
    p.head[2] += 0.2 * blow;
  }),
  // Palms out at chest height.
  'npc-stand-back': adjust(rescue['npc-stand-back'], p => {
    for (const s of ['L', 'R']) {
      p['arm' + s][2] -= 0.42;
      p['foreArm' + s][2] -= 0.35;
    }
  }),
};
