/** Firearms carried by the courier, including L4's army MG. */
export const rangedWeaponPattern = /pistol|shotgun|rifle|smg|revolver|minigun|rocket|crossbow|gun|launcher|army-mg|hmg/;

/** A short kick makes space while the real-input driver follows the visible retreat marker. */
export function keepMovingWithFists(
  level: string | null,
  step: string | null,
  fistsOnly: boolean,
  nearbyEnemies: number,
  healthRatio = 1,
  targetDistance = 0,
): boolean {
  return (
    targetDistance <= 1.3 &&
    healthRatio >= 0.3 &&
    level === 'L6' &&
    fistsOnly &&
    (nearbyEnemies >= 3 || (nearbyEnemies > 0 && (step === 'retreat' || step === 'exit')))
  );
}

/** Shipped hand binding to hold while walking toward the visible retreat ring. */
export function fistsRetreatAttack(nearbyEnemies: number): 'KeyJ' | 'KeyK' {
  return nearbyEnemies < 3 ? 'KeyJ' : 'KeyK';
}

/** Unarmed cover follows the visible shelter or rear-cover request and living, drawn allies. */
export function canCoverVisibleAllies(
  level: string | null,
  step: string | null,
  unarmed: boolean,
  ally: { drawn: boolean; hp: number; corpse: boolean; underAttack?: boolean },
  objective = '',
): boolean {
  const coverRequested =
    step === 'shelter' ||
    step === 'stop' ||
    ((step === 'retreat' || step === 'exit') && (/cover the rear|Stay with the group/.test(objective) || ally.underAttack === true));
  return !unarmed || (level === 'L6' && coverRequested && ally.drawn && ally.hp > 0 && !ally.corpse);
}

/** Choose between the courier's closest contact and a visible ally's attacker. */
export function prioritizeAllyThreat<T>(unarmed: boolean, nearby: T | undefined, allyThreat: T | undefined): T | undefined {
  return unarmed ? (allyThreat ?? nearby) : (nearby ?? allyThreat);
}

export const rocketMinRange = 5;
/** Choose from the carried HUD arsenal, including L10's recovered checkpoint weapons. */
export function campaignCombatWeapon(
  level: string | null,
  weapons: readonly string[],
  emptyWeapons: readonly string[] = [],
  nearestEnemy = Infinity,
): string | null {
  if (level !== 'L5' && level !== 'L7' && level !== 'L8' && level !== 'L10') return null;
  // L5 (D2): the start rack selects the handgun (20 dmg, three shots per runner) while a street runner bites every second; a player
  // takes the MG (and the shotgun once a runner is close) instead of walking on with the pistol.
  // L5 is a silent-ruins level: every gunshot (noise 25-45 m) draws the street runners, so a player who walks, uses the axe on contacts and
  // keeps the guns for emergencies loses nobody (default here: axe, contacts within 3 m; PLAYTEST_L5_LOUD=1 restores MG/shotgun: 16 deaths vs 6 per 8 min, high).
  if (level === 'L5' && process.env.PLAYTEST_L5_LOUD !== '1') return weapons.includes('weapon.fire-axe') ? 'weapon.fire-axe' : null;
  if (level === 'L5')
    return (
      ['weapon.shotgun', 'weapon.army-mg', 'weapon.handgun', 'weapon.fire-axe']
        .filter(id => id !== 'weapon.shotgun' || nearestEnemy < 6)
        .find(id => weapons.includes(id) && !emptyWeapons.includes(id)) ?? null
    );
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

/** The visible boss bar takes priority over a nearer ordinary walker during its kill objective. */
export function campaignThreat<T extends { hp: number; max: number; d: number; drawn: boolean }>(
  level: string | null,
  step: string | null,
  enemies: readonly T[],
  reach: number,
): T | undefined {
  const visible = enemies.filter(e => e.hp > 0 && e.drawn && e.d < reach);
  return (level === 'L10' && step === 'mega' ? visible.find(e => e.max >= 1000) : undefined) ?? visible[0];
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

/** A defensive walking goal derived from visible courier, console and enemy positions. */
export function finaleDodgeGoal(
  level: string | null,
  step: string | null,
  player: { x: number; z: number },
  console: { x: number; z: number } | null,
  enemy: { x: number; z: number; d: number },
): { x: number; z: number } | null {
  if (level !== 'L10' || (step !== 'hold' && step !== 'mega') || enemy.d > 12) return null;
  const angle = Math.atan2(player.z - enemy.z, player.x - enemy.x);
  const goals = [angle, angle + Math.PI / 2, angle - Math.PI / 2].map(a => ({
    x: player.x + Math.cos(a) * 8,
    z: player.z + Math.sin(a) * 8,
  }));
  // The completed-charge HUD calls the courier back to the dispersal arena.
  // Keep defensive movement inside its apron too, rather than continuously
  // retreating down the road while that visible instruction is on screen.
  // A menu resume that has not observed the console still uses visible space.
  if (!console) return step === 'mega' ? goals[0] : null;
  return goals.find(g => Math.hypot(g.x - console.x, g.z - console.z) < (step === 'mega' ? 33 : 23)) ?? console;
}
