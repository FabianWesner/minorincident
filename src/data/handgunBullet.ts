/**
 * The handgun's per-bullet profile, shared by `weapon.handgun`, `weapon.pistol`, `weapon.machine-gun` and `weapon.army-mg`
 * (PO 2026-12-21: "Machine gun should have similar damage then the regular gun, just higher frequency"): same hit,
 * impact, destruction and sever rules. Each weapon keeps its own fire rate, spread, pierce, magazine, sound and model.
 */
export const handgunBullet = {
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
    spray: [3.5, 1.1, 2],
  },
  actionIds: ['weapon.handgun', 'weapon.pistol', 'weapon.machine-gun', 'weapon.army-mg'],
} as const;

/** True for actions whose bullets use the shared handgun per-bullet profile. */
export function usesHandgunBullet(actionId: string): boolean {
  return (handgunBullet.actionIds as readonly string[]).includes(actionId);
}
