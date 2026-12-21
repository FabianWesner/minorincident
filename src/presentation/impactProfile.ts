import { handgunBullet, usesHandgunBullet } from '../data/handgunBullet';
import type { GameEvent } from '../sim/world/types';

export type Hit = Extract<GameEvent, { type: 'combat.hit' | 'combat.kill' }>;

// Relative recoil, spin around the spine, vertical follow-through, flecks, camera impulse and impact pitch.
const profiles = {
  fist: [0.38, 0.21, 0, 2, 0.015, 1.06],
  kick: [0.72, 0.12, 0.12, 4, 0.035, 0.93],
  blunt: [1.03, 1.08, 0.06, 8, 0.045, 0.96],
  chop: [0.95, 0.19, -0.36, 10, 0.055, 0.86],
  slash: [0.76, -0.94, -0.09, 6, 0.025, 1.14],
  pistol: [0.44, 0.09, 0, 3, 0, 1.06],
  rifle: [0.57, 0.14, 0.03, 4, 0, 1],
  shotgun: [1.11, 0.23, 0.2, 12, 0, 0.92],
  blast: [1.33, 0.54, 0.32, 14, 0, 0.88],
} as const;

export function impactProfile(hit: Hit) {
  const id = hit.actionId;
  const family =
    hit.damageType === 'explosive' || hit.cause === 'vehicle'
      ? 'blast'
      : id === 'weapon.shotgun'
        ? 'shotgun'
        : /pistol|handgun|nail-gun/.test(id) || usesHandgunBullet(id)
          ? handgunBullet.impact.family
          : hit.damageType === 'bullet' || /rifle|mg/.test(id)
            ? 'rifle'
            : /axe|shovel/.test(id)
              ? 'chop'
              : /machete|knife|katana/.test(id)
                ? 'slash'
                : /bat|crowbar|pipe/.test(id)
                  ? 'blunt'
                  : /kick/.test(id)
                    ? 'kick'
                    : 'fist';
  const [force, spin, lift, flecks, shake, rate] = profiles[family];
  return { family, force, spin, lift, flecks, shake, rate };
}

/** Exit speed in m/s, lateral fan in m/s and streak length in drop diameters. */
const spray = {
  'weapon.fists': [1.4, 1.1, 1.3],
  'weapon.kick': [2.4, 1.6, 1.6],
  'weapon.bat': [3.7, 3.8, 2.2],
  'weapon.fire-axe': [4.1, 5.4, 2.6],
  'weapon.machete': [5.4, 1.7, 4],
  'weapon.handgun': handgunBullet.impact.spray,
  'weapon.pistol': handgunBullet.impact.spray,
  'weapon.machine-gun': handgunBullet.impact.spray,
  'weapon.army-mg': handgunBullet.impact.spray,
  'weapon.shotgun': [5.1, 7.6, 3.2],
  'weapon.hunting-rifle': [9.4, 0.9, 5.7],
  'weapon.assault-rifle': [4.5, 2.3, 2.6],
  'weapon.nail-gun': [1.6, 0.7, 1.7],
  'weapon.pipe-bomb': [4.6, 6, 2.5],
  'weapon.rocket-launcher': [7.2, 4.2, 3.4],
  'weapon.rotary-minigun': [7, 2.6, 4.7],
} as const;
export function sprayPattern(id: string) {
  return spray[id as keyof typeof spray] ?? [3.5, 2, 2.4];
}
