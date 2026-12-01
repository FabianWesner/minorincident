/**
 * Campaign arsenal data several levels and the progression code share: the L7 preset arsenal, the cure hangar rack
 * capacity and the heavy weapons the L8 sanctuary gate takes for good (the L10 hangar hands them back).
 */

/** L7-default starts with every previous PO pickup; the rocket is collected at the exit. */
export const l7DefaultArsenal = {
  LEFT: ['weapon.bat', 'weapon.fire-axe'],
  RIGHT: ['weapon.handgun', 'weapon.army-mg', 'weapon.shotgun'],
};

/** The rocket launcher L7 hands out at the exit (part of the L7 arrival arsenal). */
export const l7ExitRocket = 'weapon.rocket-launcher';

/** L10 rack capacity: leaves room for carried actions and checkpoint compatibility. */
export const cureRackCapacity = 32;

/**
 * The rocket launcher is the only heavy tier a courier can carry into L8 (the flamethrower and minigun are L10 grants), so
 * it is the whole list. It does not return in L8 or L9; the L10 hangar armory hands it back (cureHangarWeapons).
 */
export const sanctuaryHeavyWeapons: readonly string[] = ['weapon.rocket-launcher'];
export const isSanctuaryHeavy = (id: string): boolean => sanctuaryHeavyWeapons.includes(id);
