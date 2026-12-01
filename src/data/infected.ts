import { campaignTuning } from './campaignTuning';
import { dPow } from '../core/deterministicMath';
/** PO 10-10: every infected spawns with 50% more HP. */
export const INFECTED_TOUGHNESS = 1.5;
/** PROD completed escort bite: shown health loss, then the victim tears free. */
export const infectedHumanBite = { damage: 34, shoveTicks: 45 } as const;
/** L4 riot shield response: front shots chip, build strain, then expose the bearer briefly. */
export const riotShieldResponse = { chipFraction: 0.18, faceHalfAngleDeg: 35, breakStress: 80, breakTicks: 90, recoilM: 0.08 } as const;
/** Infected balance in metres/seconds/HP, from concept §7. Human roles and animals share one brain. */
export interface InfectedDef {
  /** Shared world-space health bar; healthy animals never qualify. */
  bar?: boolean;
  id: string;
  hp: number;
  speed: number;
  radius: number;
  damage: number;
  range: number;
  windup: number;
  attackInterval?: number;
  special: string;
  weight: number;
  grabChance: number;
  asset: string;
}
const assetIds: Record<string, string> = {
  runner: 'inf.common-worker',
  riot: 'inf.riot-cop',
  armored: 'inf.armored-football',
  dog: 'inf.dog',
  cat: 'inf.cat-tabby',
};
function role(name: string, hp: number, speed: number, special = 'lunge', radius = 0.35, windup = 0.35): InfectedDef {
  return {
    id: `infected.${name}`,
    hp,
    speed,
    radius,
    special,
    windup,
    damage: 10,
    range: 1.1,
    weight: 1,
    grabChance: name === 'butcher' ? 0.6 : name === 'crawler' ? 0.35 : 0.15,
    asset: assetIds[name] ?? `inf.${name}`,
    bar: true,
  };
}
export const humanInfected: readonly InfectedDef[] = [
  role('runner', 40, 4.2),
  role('crawler', 25, 2, 'grab'),
  role('brute', 300, 3, 'charge', 0.6, 0.8),
  role('screamer', 60, 3.5, 'scream', 0.35, 0.8),
  role('sprinter', 30, 6.5),
  role('riot', 150, 3.2, 'shield'),
  role('bloated', 120, 2.5, 'explode', 0.5, 1),
  role('firefighter', 140, 3.8, 'fire-immune'),
  role('hazmat', 120, 3.2, 'aura'),
  role('armored', 160, 4.5, 'armor', 0.5),
  role('butcher', 900, 4, 'combo-grab', 0.6),
  role('nurse', 70, 5, 'revive'),
  { ...role('alpha', 200, 3.8, 'alpha', 0.55, 0.5), damage: 25, range: 1.5, attackInterval: 1, bar: true },
];
/**
 * E32-AC07 infected dog (PO 10-13: fast, low, dangerous when the player is distracted). Speed 1.65x the nominal player run (PO 11-20: 1.5x faster), a 0.65 s
 * visible pounce telegraph, reach 1.1 m (<= 2 m), a 2 s cooldown after the strike (attack interval = windup + 2 s) and 10 HP per bite.
 */
// PO 2026-11-20: "Zombie dogs should be 1.5x faster" → 1.1 × 1.5 = 1.65 × the nominal player run (same everywhere).
export const dogTuning = { runFactor: 1.65, windupS: 0.65, cooldownS: 2, damage: 10, reachM: 1.1 } as const;
function dogDef(): InfectedDef {
  return {
    ...role('dog', 30, campaignTuning.player.runMs * dogTuning.runFactor, 'pounce', 0.3, dogTuning.windupS),
    damage: dogTuning.damage,
    range: dogTuning.reachM,
    attackInterval: dogTuning.windupS + dogTuning.cooldownS,
  };
}
export const animalInfected: readonly InfectedDef[] = [
  dogDef(),
  role('cat', 15, 6, 'cling', 0.2, 0.4),
  { ...role('crow', 20, 9, 'dive', 1, 0.6), weight: 5 },
  { ...role('lion', 400, 7.5, 'pin', 0.6, 0.6), bar: true },
  { ...role('lioness', 400, 7.5, 'pin', 0.55, 0.6), asset: 'inf.lioness', bar: true },
  { ...role('gorilla', 1200, 4.5, 'prop-throw', 0.7, 0.8), bar: true },
  { ...role('elephant', 800, 3.5, 'elephant', 1.2, 0.7), bar: true },
  { ...role('zebra', 120, 6, 'zebra', 0.45, 0.6), bar: true },
  { ...role('flamingo', 10, 5, 'peck', 0.25), bar: true },
  { ...role('monkey', 45, 6, 'cling', 0.3, 0.6), asset: 'inf.monkey', bar: true },
];
export const infectedDefinitions = [...humanInfected, ...animalInfected];
export function infectedDef(id: string): InfectedDef {
  const def = infectedDefinitions.find(def => def.id === id);
  if (!def) throw new RangeError(`Unknown infected archetype: ${id}`);
  return def;
}
export function validateInfected(defs: readonly InfectedDef[] = infectedDefinitions): void {
  const ids = new Set<string>();
  for (const def of defs) {
    if (
      ids.has(def.id) ||
      !def.id.startsWith('infected.') ||
      !def.asset ||
      !def.special ||
      ![def.hp, def.speed, def.radius, def.damage, def.range, def.weight].every(n => Number.isFinite(n) && n > 0) ||
      (def.attackInterval !== undefined && (!Number.isFinite(def.attackInterval) || def.attackInterval < def.windup)) ||
      !Number.isFinite(def.windup) ||
      def.windup < 0.35 ||
      !Number.isFinite(def.grabChance) ||
      def.grabChance < 0 ||
      def.grabChance > 1
    )
      throw new Error(`Invalid infected: ${def.id}`);
    ids.add(def.id);
  }
}
/** Infected human speed tiers (specs/epic-19 section 5.4): the visual read of the asset decides the tier. */
export type InfectedSpeedTier = 'frail' | 'average' | 'athletic';
const frailAssets = /elderly|bathrobe|alvarez/;
const athleticAssets = /jogger|skater|college|sprinter/;
export function humanSpeedTier(asset: string): InfectedSpeedTier {
  return frailAssets.test(asset) ? 'frail' : athleticAssets.test(asset) ? 'athletic' : 'average';
}
/**
 * Run speed of an infected human from its tier and a uniform sample `u` in [0, 1): base x (max - (max - low) * u^skew), where low =
 * max(max - spread, minMs / base) (specs/epic-19 section 5.4, PO 2026-10-07). Most infected run a little below today's tier base, a few at the old
 * maximum, so a crowd strings out; since PO 2026-10-09 the floor (4.4 m/s) keeps nearly every chaser a bit faster than the running courier.
 */
export function humanTierSpeed(tier: InfectedSpeedTier, u: number): number {
  const f = campaignTuning.speedTiers.factor,
    base = campaignTuning.speedTiers[tier].baseMs,
    low = Math.max(f.max - f.spread, f.minMs / base);
  return base * (f.max - (f.max - low) * dPow(u, f.skew));
}
/** Per-entity reaction delay (seconds) on a fresh sighting, derived from the same per-spawn sample (no extra RNG draw). */
export function humanReactionS(u: number): number {
  const [low, high] = campaignTuning.speedTiers.factor.reactionS;
  return low + (high - low) * ((u * 7.31) % 1);
}
/**
 * PO rule "Infected recover" (specs/00-game-concept.md, 2026-10-08): a lethal melee/unarmed/firearm/vehicle hit only knocks
 * an infected down; it gets up after a deterministic per-entity random `downS` at full health. Explosive blasts and a
 * lethal burn kill for good. `getUpS` is the stand-up after a recovery (CrowdView and CivilianCrowd play the `get-up` clip from 0.7 s of the heavy reaction over these seconds; PO 10-08: it must read as standing up from the ground, 0.64 s read as a pop).
 */
export const infectedRecovery = { downS: [10, 20] as const, getUpS: 1.3 };

/** Applied after pellet/blast falloff. Alpha never stacks generic armor on these multipliers. */
export function alphaDamageMultiplier(actionId: string, type: string): number {
  if (actionId === 'weapon.shotgun') return 0.8;
  return type === 'bullet' ? 0.5 : 1;
}
/** Shared physical-special timing; effects are implemented by the per-move lanes. */
export const infectedSpecialMoves = {
  'monkey.grab': { archetype: 'infected.monkey', windup: 48, cooldown: 420 },
  'monkey.debris': { archetype: 'infected.monkey', windup: 48, cooldown: 420 },
  'lion.roar': { archetype: 'infected.lion', windup: 36, cooldown: 600 },
  'alpha.charge': { archetype: 'infected.alpha', windup: 48, cooldown: 480 },
  'alpha.ground-slam': { archetype: 'infected.alpha', windup: 60, cooldown: 600 },
  'alpha.grab-throw': { archetype: 'infected.alpha', windup: 48, cooldown: 720 },
  'alpha.grab-human': { archetype: 'infected.alpha', windup: 36, cooldown: 720 },
  'alpha.roar': { archetype: 'infected.alpha', windup: 60, cooldown: 900 },
  'alpha.living-missile': { archetype: 'infected.alpha', windup: 48, cooldown: 840 },
  'alpha.barrage': { archetype: 'infected.alpha', windup: 48, cooldown: 720 },
  'alpha.pounce': { archetype: 'infected.alpha', windup: 36, cooldown: 540 },
  'alpha.shield-bash': { archetype: 'infected.alpha', windup: 36, cooldown: 480 },
  'lion.pounce': { archetype: 'infected.lion', windup: 36, cooldown: 480 },
  'lion.flank': { archetype: 'infected.lion', windup: 36, cooldown: 600 },
  'lion.swipe': { archetype: 'infected.lion', windup: 24, cooldown: 210 },
  'gorilla.roar': { archetype: 'infected.gorilla', windup: 60, cooldown: 900 },
  'gorilla.grab-slam': { archetype: 'infected.gorilla', windup: 42, cooldown: 600 },
  'gorilla.pound': { archetype: 'infected.gorilla', windup: 60, cooldown: 720 },
  'gorilla.grab-throw': { archetype: 'infected.gorilla', windup: 48, cooldown: 600 },
  'elephant.charge': { archetype: 'infected.elephant', windup: 54, cooldown: 840 },
  'elephant.swipe': { archetype: 'infected.elephant', windup: 42, cooldown: 420 },
  // PO 2026-11-30 (L8 climax): a reared ground stomp (radial shockwave) and a trumpet that calls the infected.
  'elephant.stomp': { archetype: 'infected.elephant', windup: 60, cooldown: 480 },
  'elephant.trumpet': { archetype: 'infected.elephant', windup: 48, cooldown: 900 },
  'zebra.kick': { archetype: 'infected.zebra', windup: 36, cooldown: 360 },
  'zebra.stampede': { archetype: 'infected.zebra', windup: 48, cooldown: 720 },
  'flamingo.dive': { archetype: 'infected.flamingo', windup: 36, cooldown: 480 },
} as const;
export type InfectedSpecialMove = keyof typeof infectedSpecialMoves;
export const infectedSpecialRecoveryTicks = 36;
