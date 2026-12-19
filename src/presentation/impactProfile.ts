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
        : /pistol|handgun|nail-gun/.test(id)
          ? 'pistol'
          : hit.damageType === 'bullet' || /rifle|machine-gun|mg/.test(id)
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
