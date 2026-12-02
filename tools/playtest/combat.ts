/** Firearms carried by the courier, including L4's army MG. */
export const rangedWeaponPattern = /pistol|shotgun|rifle|smg|revolver|minigun|rocket|crossbow|gun|launcher|army-mg|hmg/;

/** Shipped hand binding to hold while walking toward the visible retreat ring. */
export function fistsRetreatAttack(nearbyEnemies: number): 'KeyJ' | 'KeyK' {
  return nearbyEnemies < 3 ? 'KeyJ' : 'KeyK';
}

/** Choose between the courier's closest contact and a visible ally's attacker. */
export function prioritizeAllyThreat<T>(unarmed: boolean, nearby: T | undefined, allyThreat: T | undefined): T | undefined {
  return unarmed ? (allyThreat ?? nearby) : (nearby ?? allyThreat);
}

export const rocketMinRange = 5;
/** Select the best usable ranged or melee weapon from the carried rack. */
export function selectCombatWeapon(
  weapons: readonly string[],
  emptyWeapons: readonly string[] = [],
  nearestEnemy = Infinity,
): string | null {
  const order = [
    'weapon.rocket-launcher',
    'weapon.army-mg',
    'weapon.assault-rifle',
    'weapon.nail-gun',
    'weapon.hunting-rifle',
    'weapon.shotgun',
    'weapon.handgun',
    'weapon.pistol',
    'weapon.fire-axe',
  ];
  // The launcher refuses to fire with an infected inside 5 m ("Too close!"); a bot holding it there never shoots (r24 playtest: 6+ min).
  return (
    order.find(
      id => weapons.includes(id) && !emptyWeapons.includes(id) && !(id === 'weapon.rocket-launcher' && nearestEnemy < rocketMinRange + 1),
    ) ?? null
  );
}

/** Intercept a moving visible body using its observed velocity and the launcher's travel speed. */
export function rocketAimPoint(
  player: { x: number; z: number },
  enemy: { x: number; z: number; vx: number; vz: number },
): { x: number; z: number } {
  const dx = enemy.x - player.x,
    dz = enemy.z - player.z;
  const a = enemy.vx ** 2 + enemy.vz ** 2 - 18 ** 2,
    b = 2 * (dx * enemy.vx + dz * enemy.vz),
    c = dx ** 2 + dz ** 2;
  const discriminant = b * b - 4 * a * c;
  const roots =
    Math.abs(a) < 1e-6
      ? [b ? -c / b : 0]
      : discriminant >= 0
        ? [(-b + Math.sqrt(discriminant)) / (2 * a), (-b - Math.sqrt(discriminant)) / (2 * a)]
        : [];
  const positive = roots.filter(t => t >= 0);
  const flight = positive.length ? Math.min(2, ...positive) : 0;
  const seconds = Number.isFinite(flight) ? flight : 0;
  return { x: enemy.x + enemy.vx * seconds, z: enemy.z + enemy.vz * seconds };
}
