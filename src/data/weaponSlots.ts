/** Fixed campaign weapon positions, numbered in story order (PO 2026-12-16: "Where did number three go?"): every weapon type
 *  keeps its key in every level, and the keys fill up in the order the courier finds the types, so L1-L9 racks never skip a
 *  number. 1 melee (bat L1, axe L2, machete L10), 2 handgun (L3), 3 automatic rifle (army MG L4-L9; the L10 guard-tower
 *  assault rifle takes its place after the bridge), 4 shotgun (L5), 5 rocket launcher (L7 exit, L10 hangar), 6-9 the L10
 *  finds and hangar issue. One weapon per type: only the throwables (key 9) share a key as switchable variants. */
export const weaponKeyOrder = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
export const weaponForKey: Readonly<Record<number, readonly string[]>> = {
  1: [
    'weapon.fists',
    'weapon.kick',
    'weapon.bat',
    'weapon.fire-axe',
    'weapon.machete',
    'weapon.crowbar',
    'weapon.knife',
    'weapon.nail-bat',
    'weapon.shovel',
    'weapon.police-baton',
    'weapon.katana',
  ],
  2: ['weapon.handgun', 'weapon.pistol'],
  3: ['weapon.army-mg', 'weapon.assault-rifle', 'weapon.machine-gun', 'weapon.smg'],
  4: ['weapon.shotgun'],
  5: ['weapon.rocket-launcher'],
  6: ['weapon.hunting-rifle'],
  7: ['weapon.nail-gun'],
  8: ['weapon.flamethrower'],
  9: ['weapon.molotov', 'weapon.pipe-bomb', 'weapon.grenade', 'weapon.smoke-grenade', 'weapon.firecracker-lure'],
};
/** Weapon-key version 3 (recordings before 2026-12-16) to the story-order keys above, type by type. */
export const weaponKeyFromV3: Readonly<Record<number, number>> = { 1: 1, 2: 2, 3: 4, 4: 3, 5: 3, 6: 6, 7: 7, 8: 8, 9: 5, 10: 9 };
/** Canonical fixed mapping, derived from the single slot table above. */
export const weaponKeyMap: Readonly<Record<string, number>> = Object.fromEntries(
  Object.entries(weaponForKey).flatMap(([key, ids]) => ids.map(id => [id, Number(key)])),
);
/** `ids` without duplicates, ordered by their fixed number key (ids without a key last). */
export function byWeaponKey(ids: readonly string[]): readonly string[] {
  return [...new Set(ids)].sort((a, b) =>
    (Object.entries(weaponForKey).find(([, keyed]) => keyed.includes(a))?.[0] ?? '99').localeCompare(
      Object.entries(weaponForKey).find(([, keyed]) => keyed.includes(b))?.[0] ?? '99',
      undefined,
      { numeric: true },
    ),
  );
}

export interface WeaponRackSlot {
  key: number;
  weapon: string;
  owned: boolean;
}
/** Displayable slots for a level's rack weapon set (progression/arsenal.ts `levelRackWeapons`); missing acquisitions remain
 *  explicit holes. */
export function weaponRackSlots(weapons: readonly string[], owned: readonly string[]): WeaponRackSlot[] {
  const present = new Set(owned);
  return [...new Set(weapons.map(id => weaponKeyMap[id]).filter((key): key is number => key !== undefined))]
    .sort((a, b) => a - b)
    .map(key => {
      const candidates = weaponForKey[key],
        acquired = candidates.find(id => present.has(id));
      return { key, weapon: acquired ?? weapons.find(id => candidates.includes(id))!, owned: acquired !== undefined };
    });
}
