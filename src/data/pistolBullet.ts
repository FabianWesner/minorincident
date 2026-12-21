/**
 * The pistol's per-bullet profile, shared by `weapon.pistol` and `weapon.machine-gun` (PO 2026-12-21: "Machine gun
 * should have similar damage then the regular gun, just higher frequency"): same hit, impact, destruction and sever rules.
 * The machine gun keeps its own fire rate, sound, magazine, spread and model.
 */
export const pistolBullet = {
  gameplay: {
    damage: 20,
    maxTargets: 1,
    projectile: null,
    knockback: 0,
    stagger: 0,
  },
  destruction: {
    glass: 0.5,
    wood: 0.08,
    metal: 0.025,
    brick: 0.012,
    concrete: 0.006,
  },
  impact: {
    family: 'pistol',
    spray: [3.5, 2, 2.4],
  },
  actionIds: ['weapon.pistol', 'weapon.machine-gun'],
} as const;

/** True for actions whose bullets use the shared pistol per-bullet profile. */
export function usesPistolBullet(actionId: string): boolean {
  return (pistolBullet.actionIds as readonly string[]).includes(actionId);
}
