import { getUpS as motionGetUpS } from './motionTimings';
import { campaignTuning } from './campaignTuning';
import { dPow } from '../core/deterministicMath';
/** PO 10-10: every infected spawns with 50% more HP. */
export const INFECTED_TOUGHNESS = 1.5;
/** PROD completed escort bite: shown health loss, then the victim tears free. */
export const infectedHumanBite = { damage: 34, shoveTicks: 45 } as const;
/** L4 riot shield response: front shots chip, build strain, then expose the bearer briefly. */
export const riotShieldResponse = { chipFraction: 0.18, faceHalfAngleDeg: 35, breakStress: 80, breakTicks: 90, recoilM: 0.08 } as const;
/** Variants can share an archetype while having distinct pursuit behaviour. */
interface InfectedVariantDef {
  /** Keep approaching a downed courier beyond the guard's hold distance plus this margin. */
  knockdownApproachMarginM?: number;
}
export const infectedVariants: ReadonlyMap<string, InfectedVariantDef> = new Map([['inf.mega-alpha', { knockdownApproachMarginM: 0.5 }]]);
/** Infected balance in metres/seconds/HP, from concept §7. Human roles and animals share one brain. */
export interface InfectedDef {
  /** Shared world-space health bar; healthy animals never qualify. */
  bar?: boolean;
  /** A zoo animal (view): its own night coat fill and the shared zoo surface graph, healthy or infected. */
  enclosureAnimal?: true;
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
  /** Alpha rules: alpha weapon multipliers (ActionDef.vsAlpha), alpha move list, quick alert roar, no heavy reaction to special hits,
   * flat barricade damage without the horde share, no living-missile pick-up. */
  alpha?: true;
  /** Zoo special pick: the first band within `maxM` metres (and behind the body when `rear`) offers its moves in order. */
  animalMoves?: readonly { maxM: number; rear?: true; moves: readonly InfectedSpecialMove[] }[];
  /** Pins only through its special moves, never through the plain strike. */
  pinsBySpecial?: true;
  /** Fire damage factor; `environmental` also counts hazard/environment fire. */
  fireScale?: { factor: number; environmental?: true };
  /** Heavy poise: light firearm hits never cancel its attack; its flinch window is 1.5 s. */
  heavyPoise?: true;
  /** Nail-gun pin duration (seconds) for heavy bodies, shorter than the weapon's 5 s (brute/riot 2.5 s, Alpha 0.5 s; PO 2026-12-16). */
  nailPinS?: number;
  /** Vehicles never run it over. */
  vehicleResistant?: true;
  /** Barricade damage: a factor on the attack damage, or a flat amount. */
  barricadeFactor?: number;
  barricadeFlat?: number;
  /** A directional riot shield (front-face cone from riotShieldResponse, glance chip and break). */
  riotShield?: true;
  /** Ordinary infected: sprinter cadence and the least crowded regular model. */
  regular?: true;
  /** A nurse can revive it; a lost leg turns it into a crawler. */
  revivable?: true;
  /** Without an authored variant its look is a seeded dog model. */
  dogLook?: true;
  /** Leaves paw prints in snow. */
  pawTracks?: true;
  /** Vaults low sandbag walls. */
  vaultsSandbags?: true;
  /** Crawls: never climbs a barricade, even where a level lets the infected climb wire. */
  neverClimbs?: true;
  /** Toxic damage (hazards, toxic status) never hurts it. */
  toxicImmune?: true;
  /** Its corpse never blocks anybody (flamingo, monkey: small bodies that fall in doors and on narrow paths). */
  smallCorpse?: true;
  /** Its dead body stays a solid obstacle (Alphas, the big zoo animals). */
  solidCorpse?: true;
  /** Rams shove it harder (bumper knockback 3 instead of 1, side contact 5 instead of 3) and it damages the rammer by its ramDamage (default 40). */
  bracesRam?: true;
  /** Hull contact with the APC: a heavy impact, the elephant's impact, or a burst (heavy impact, releases the hull, dies). */
  hullImpact?: 'heavy' | 'elephant' | 'burst';
  /** May climb onto an armoured vehicle. */
  vehicleBoarder?: true;
  /** Wears a pedestrian look (the turned civilian's clothes) instead of a model of its own. */
  civilianLook?: true;
  /** A heavy hit (20+) from it knocks the courier off the motorbike (the mega alpha always does). */
  unseatsRider?: true;
  /** How the crowd view draws it (never read by the simulation). */
  view?: InfectedViewTraits;
}
/** View traits of an infected archetype: posture, clips and corpse layout. */
export interface InfectedViewTraits {
  /** Moves on the ground: crawl clip, a low LOD band, no stagger clip. */
  crawls?: true;
  /** Its death clip (default: the seeded corpse pose). */
  deathClip?: 'death-back' | 'death-side';
  /** Attack style layer of its strike (default 0, by gait). */
  attackStyle?: number;
  /** Plays the crowd's runner lurch gait. */
  lurchGait?: true;
  /** Corpse reach from the body origin to the head (default 0.6 m). */
  corpseReachM?: number;
  /** Corpse footprint radius (default by pose). */
  corpseRadiusM?: number;
  /** Dies in the air: the corpse settles from the ground support, never stacks on another body. */
  aerial?: true;
  /** Acts everything on its own atlas rows (motion/lionPoses.ts) and keeps its paws down while it burns. */
  ownRows?: true;
  /** Share of a flinch it shows: a heavy head would snap within two frames. */
  flinch?: number;
  /** Walks on its knuckles: they own its arms, and it braces on them. */
  knuckles?: true;
  /** Its lids close over a bare eye ball. */
  bareEyes?: true;
}
const assetIds: Record<string, string> = {
  runner: 'inf.common-worker',
  riot: 'inf.riot-cop',
  armored: 'inf.armored-football',
  dog: 'inf.dog',
};
function role(
  name: string,
  hp: number,
  speed: number,
  special = 'lunge',
  radius = 0.35,
  windup = 0.35,
  traits: Partial<InfectedDef> = {},
): InfectedDef {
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
    ...traits,
  };
}
export const humanInfected: readonly InfectedDef[] = [
  role('runner', 40, 4.2, 'lunge', 0.35, 0.35, {
    vehicleBoarder: true,
    regular: true,
    revivable: true,
    vaultsSandbags: true,
    civilianLook: true,
    view: { lurchGait: true },
  }),
  role('crawler', 25, 2, 'grab', 0.35, 0.35, {
    vehicleBoarder: true,
    neverClimbs: true,
    view: { crawls: true, deathClip: 'death-side', attackStyle: 2 },
  }),
  role('brute', 300, 3, 'charge', 0.6, 0.8, {
    view: { attackStyle: 1 },
    heavyPoise: true,
    nailPinS: 2.5,
    vehicleResistant: true,
    barricadeFactor: 5,
    unseatsRider: true,
    bracesRam: true,
    hullImpact: 'heavy',
  }),
  role('screamer', 60, 3.5, 'scream', 0.35, 0.8, { heavyPoise: true, view: { attackStyle: 1 } }),
  role('sprinter', 30, 6.5, 'lunge', 0.35, 0.35, { vehicleBoarder: true, regular: true }),
  role('riot', 150, 3.2, 'shield', 0.35, 0.35, {
    riotShield: true,
    nailPinS: 2.5,
    vehicleResistant: true,
    hullImpact: 'heavy',
    view: { attackStyle: 3 },
  }),
  role('bloated', 120, 2.5, 'explode', 0.5, 1, { heavyPoise: true, hullImpact: 'burst', view: { attackStyle: 1 } }),
  role('firefighter', 140, 3.8, 'fire-immune', 0.35, 0.35, {
    fireScale: { factor: 0.25, environmental: true },
    view: { attackStyle: 1 },
  }),
  role('hazmat', 120, 3.2, 'aura', 0.35, 0.35, { toxicImmune: true, view: { attackStyle: 1 } }),
  role('armored', 160, 4.5, 'armor', 0.5, 0.35, {
    heavyPoise: true,
    view: { attackStyle: 1 },
    vehicleResistant: true,
    unseatsRider: true,
    hullImpact: 'heavy',
  }),
  role('butcher', 900, 4, 'combo-grab', 0.6, 0.35, {
    heavyPoise: true,
    fireScale: { factor: 3 },
    barricadeFactor: 8,
    unseatsRider: true,
    view: { attackStyle: 1 },
  }),
  role('nurse', 70, 5, 'revive'),
  {
    ...role('alpha', 200, 3.8, 'alpha', 0.55, 0.5, {
      alpha: true,
      solidCorpse: true,
      heavyPoise: true,
      nailPinS: 0.5,
      vehicleResistant: true,
      barricadeFlat: 100,
      unseatsRider: true,
      view: { deathClip: 'death-back', corpseReachM: 0.9 },
    }),
    damage: 25,
    range: 1.5,
    attackInterval: 1,
    bar: true,
  },
];
/**
 * E32-AC07 infected dog (PO 10-13: fast, low, dangerous when the player is distracted). Speed 1.65x the nominal player run (PO 11-20: 1.5x faster), a 0.65 s
 * visible pounce telegraph, reach 1.1 m (<= 2 m), a 2 s cooldown after the strike (attack interval = windup + 2 s) and 10 HP per bite.
 */
// PO 2026-11-20: "Zombie dogs should be 1.5x faster" → 1.1 × 1.5 = 1.65 × the nominal player run (same everywhere).
/** `pounceStartM`: distance at which every dog starts its telegraphed leap; the bite keeps its own reach. */
export const dogTuning = { runFactor: 1.65, windupS: 0.65, cooldownS: 2, damage: 10, reachM: 1.1, pounceStartM: 8 } as const;
function dogDef(): InfectedDef {
  return {
    ...role('dog', 30, campaignTuning.player.runMs * dogTuning.runFactor, 'pounce', 0.3, dogTuning.windupS, {
      vehicleBoarder: true,
      dogLook: true,
      pawTracks: true,
    }),
    damage: dogTuning.damage,
    range: dogTuning.reachM,
    attackInterval: dogTuning.windupS + dogTuning.cooldownS,
  };
}
export const animalInfected: readonly InfectedDef[] = [
  dogDef(),
  {
    ...role('lion', 400, 7.5, 'pin', 0.6, 0.6, {
      vehicleBoarder: true,
      solidCorpse: true,
      pinsBySpecial: true,
      animalMoves: [
        { maxM: 8, moves: ['lion.pounce', 'lion.flank'] },
        { maxM: 14, moves: ['lion.flank'] },
      ],
      view: { ownRows: true, flinch: 0.35 },
    }),
    bar: true,
    enclosureAnimal: true,
  },
  { ...role('lioness', 400, 7.5, 'pin', 0.55, 0.6, { view: { ownRows: true } }), asset: 'inf.lioness', bar: true, enclosureAnimal: true },
  {
    ...role('gorilla', 1200, 4.5, 'prop-throw', 0.7, 0.8, {
      solidCorpse: true,
      barricadeFactor: 6,
      view: { knuckles: true },
      animalMoves: [
        { maxM: 5, moves: ['gorilla.grab-throw', 'gorilla.pound', 'gorilla.roar'] },
        { maxM: 15, moves: ['gorilla.grab-throw', 'gorilla.roar'] },
      ],
    }),
    bar: true,
    enclosureAnimal: true,
  },
  {
    ...role('elephant', 800, 3.5, 'elephant', 1.2, 0.7, {
      solidCorpse: true,
      vehicleResistant: true,
      unseatsRider: true,
      hullImpact: 'elephant',
      view: { bareEyes: true },
      animalMoves: [
        { maxM: 3, moves: ['elephant.swipe', 'elephant.charge'] },
        { maxM: 16, moves: ['elephant.charge'] },
      ],
    }),
    bar: true,
    enclosureAnimal: true,
  },
  {
    ...role('zebra', 120, 6, 'zebra', 0.45, 0.6, {
      solidCorpse: true,
      view: { corpseRadiusM: 1.4 },
      animalMoves: [
        { maxM: 2, rear: true, moves: ['zebra.kick', 'zebra.stampede'] },
        { maxM: 15, moves: ['zebra.stampede'] },
      ],
    }),
    bar: true,
    enclosureAnimal: true,
  },
  {
    ...role('flamingo', 10, 5, 'peck', 0.25, 0.35, {
      smallCorpse: true,
      animalMoves: [{ maxM: 12, moves: ['flamingo.dive'] }],
      view: { aerial: true },
    }),
    bar: true,
    enclosureAnimal: true,
  },
  // g-l8-campaign (campaign seed 1): monkeys shot in the primate door (the fight's 1.6 m choke beside the house) left two
  // solid corpses across it, and the 37 waiting survivors could not route into the yard for the rest of the level.
  {
    ...role('monkey', 45, 6, 'cling', 0.3, 0.6, { smallCorpse: true, view: { bareEyes: true } }),
    asset: 'inf.monkey',
    bar: true,
    enclosureAnimal: true,
  },
];
export const infectedDefinitions = [...humanInfected, ...animalInfected];
const infectedById = new Map(infectedDefinitions.map(def => [def.id, def]));
export function infectedDef(id: string): InfectedDef {
  const def = infectedById.get(id);
  if (!def) throw new RangeError(`Unknown infected archetype: ${id}`);
  return def;
}
/** The archetype's data, or undefined for any other archetype (humans, dummies, props). */
export function infectedTraits(archetype: string | undefined): InfectedDef | undefined {
  return archetype === undefined ? undefined : infectedById.get(archetype);
}
const ordinaryZombies = new Set(humanInfected.filter(def => !def.alpha).map(def => def.id));
/** A human infected below the Alphas: it hunts in the pack and picks its strikes from the common repertoire. */
export function ordinaryZombie(e: { readonly archetype: string }): boolean {
  return ordinaryZombies.has(e.archetype);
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
/** getUpS: the natural get-up from lying (data/motionTimings, PO 12-19 "take more time to get up"; was 1.3 s). */
export const infectedRecovery = { downS: [10, 20] as const, getUpS: motionGetUpS };

/** Applied after pellet/blast falloff. Alpha never stacks generic armor on these multipliers. */
export function alphaDamageMultiplier(vsAlpha: number | undefined, type: string): number {
  if (vsAlpha !== undefined) return vsAlpha;
  return type === 'bullet' ? 0.5 : 1;
}
/** A special move's area strike: every visible human within `radius` metres (inside the cone when `coneCos` is set) takes `damage` once. */
export interface InfectedAreaStrike {
  radius: number;
  damage: number;
  /** Cosine of the cone half-angle around the locked direction; absent = full circle. */
  coneCos?: number;
}
/**
 * A travelling special: steps of `speed` m/s per tick along the locked direction for `range` metres. A `leap` (pounce) stops on contact
 * with its own target, arcs up, pins it and only hits it (range capped at the target distance); a `stampede` hits the humans its side
 * sweep brushes; a `charge` hits every human on its path and breaks E26 blockers.
 */
export interface InfectedTravel {
  style: 'charge' | 'leap' | 'stampede';
  speed: number;
  range: number;
  damage: number;
  /** Path hit radius (metres); absent = the body's contact distance. */
  hitRadius?: number;
  /** Blocker damage per break; `breakWithHitRadius` reaches blockers with the hit radius instead of the body radius. */
  breakBase?: number;
  breakWithHitRadius?: true;
  /** Shoves vehicles out of its path. */
  pushesVehicles?: true;
  /** A charge into a wall stuns the charger for this many ticks. */
  wallStunTicks?: number;
  /** Solid clearance radius while travelling (metres); absent = the body radius. */
  clearRadius?: number;
}
/** Distance band (metres) in which an alpha may start the move; `above` is exclusive; `prop` needs a throwable within 2 m. */
export interface AlphaMoveBand {
  above?: number;
  min?: number;
  max: number;
  prop?: true;
}
/** One special move: timing (ticks) plus the flags and numbers the specials/physical pipelines read. */
export interface InfectedSpecialMoveDef {
  archetype: string;
  windup: number;
  cooldown: number;
  /** The hit area starts at the body and points at the target (radius metres, default 1): a backward kick, a dive onto the target, a flank. */
  close?: { radius?: number; aim?: 'backward' | 'at-target' | 'flank' };
  /** Centred on the body (radius metres); the screamer Alpha uses its own radius when given. */
  centred?: { radius: number; screamerRadius?: number };
  /** Locks the facing at start; 'turn' also turns the body towards the locked direction during the telegraph. */
  lockFacing?: 'lock' | 'turn';
  /** Lifts a prop to throw at start: search radius (metres) and kind. */
  throwProp?: { radiusM: number; kind: 'object' | 'living' | 'light' };
  /** Herd move: ready mates of the same archetype join (leader included, at most `limit`); fewer than `min` cancels the start. */
  herd?: { min: number; limit: number; shareArea?: true };
  /** Roar: calls regular infected within `callM` metres (30 for the mega); `speedScale` also hastes them. */
  roar?: { callM: number; speedScale?: number };
  /** The zoo pick also needs the target in sight. */
  needsSight?: true;
  strike?: InfectedAreaStrike;
  travel?: InfectedTravel;
  /** Runs to the target's side and ends there. */
  flank?: true;
  /** Reaction of a human it hits: knockback (m), stagger (s) and knockdown ticks (default 72; `playerKnockdownTicks` for the courier). */
  hit?: { knockback?: number; stagger?: number; knockdownTicks?: number; playerKnockdownTicks?: number };
  /** Resolved by its own resolver instead of the physical one. */
  resolve?: 'herd-dive' | 'human-grab';
  /** A thrown prop lobs in an arc at any target other than the courier. */
  lob?: true;
  /** Hits on the mover cancel it during the telegraph, or (bullets only) until its recovery (typed alphas only). */
  hitCancels?: 'telegraph' | 'bullet-before-recovery';
  /** Each herd member's contact is its own hit on the courier, through the invulnerability window. */
  independentHits?: true;
  /** Regular alphas start it within this distance band. */
  alphaBand?: AlphaMoveBand;
}
const specialMoveTable = {
  'monkey.grab': { archetype: 'infected.monkey', windup: 48, cooldown: 420 },
  'monkey.debris': { archetype: 'infected.monkey', windup: 48, cooldown: 420, lob: true },
  'lion.roar': { archetype: 'infected.lion', windup: 36, cooldown: 600 },
  'alpha.charge': {
    archetype: 'infected.alpha',
    windup: 48,
    cooldown: 480,
    close: {},
    travel: { style: 'charge', speed: 9, range: 12, hitRadius: 1, damage: 30, breakBase: 300, wallStunTicks: 90 },
    alphaBand: { above: 2.5, max: 12 },
  },
  'alpha.ground-slam': {
    archetype: 'infected.alpha',
    windup: 60,
    cooldown: 600,
    close: { radius: 4 },
    strike: { radius: 4, damage: 25 },
    alphaBand: { max: 4 },
  },
  'alpha.grab-throw': {
    archetype: 'infected.alpha',
    windup: 48,
    cooldown: 720,
    lockFacing: 'turn',
    throwProp: { radiusM: 2, kind: 'object' },
    alphaBand: { max: 25, prop: true },
  },
  'alpha.grab-human': {
    archetype: 'infected.alpha',
    windup: 36,
    cooldown: 720,
    lockFacing: 'turn',
    centred: { radius: 2.5 },
    hitCancels: 'bullet-before-recovery',
    resolve: 'human-grab',
    alphaBand: { max: 2.5 },
  },
  'alpha.roar': {
    archetype: 'infected.alpha',
    windup: 60,
    cooldown: 900,
    lockFacing: 'turn',
    centred: { radius: 18, screamerRadius: 8 },
    roar: { callM: 18, speedScale: 1.25 },
    hitCancels: 'telegraph',
    alphaBand: { max: 8 },
  },
  'alpha.living-missile': {
    archetype: 'infected.alpha',
    windup: 48,
    cooldown: 840,
    lockFacing: 'lock',
    throwProp: { radiusM: 2, kind: 'living' },
    alphaBand: { min: 4, max: 25, prop: true },
  },
  'alpha.barrage': {
    archetype: 'infected.alpha',
    windup: 48,
    cooldown: 720,
    lockFacing: 'lock',
    throwProp: { radiusM: 2, kind: 'light' },
    alphaBand: { max: 8, prop: true },
  },
  'alpha.pounce': {
    archetype: 'infected.alpha',
    windup: 36,
    cooldown: 540,
    close: {},
    travel: { style: 'leap', speed: 10, range: 12, damage: 30 },
    hit: { knockdownTicks: 90 },
    alphaBand: { min: 8, max: 12 },
  },
  'alpha.shield-bash': {
    archetype: 'infected.alpha',
    windup: 36,
    cooldown: 480,
    close: { radius: 2.5 },
    strike: { radius: 2.5, coneCos: 0.5, damage: 18 },
    hit: { knockback: 3, stagger: 0.6, knockdownTicks: 0 },
    alphaBand: { max: 2.5 },
  },
  'lion.pounce': {
    archetype: 'infected.lion',
    windup: 36,
    cooldown: 480,
    close: {},
    travel: { style: 'leap', speed: 10, range: 8, damage: 30 },
    hit: { knockdownTicks: 90, playerKnockdownTicks: 0 },
  },
  'lion.flank': { archetype: 'infected.lion', windup: 36, cooldown: 600, close: { aim: 'flank' }, flank: true, needsSight: true },
  'lion.swipe': { archetype: 'infected.lion', windup: 24, cooldown: 210 },
  'gorilla.roar': { archetype: 'infected.gorilla', windup: 60, cooldown: 900, close: { radius: 20 }, roar: { callM: 20 } },
  'gorilla.grab-slam': { archetype: 'infected.gorilla', windup: 42, cooldown: 600 },
  'gorilla.pound': { archetype: 'infected.gorilla', windup: 60, cooldown: 720, close: { radius: 5 }, strike: { radius: 5, damage: 30 } },
  'gorilla.grab-throw': {
    archetype: 'infected.gorilla',
    windup: 48,
    cooldown: 600,
    close: {},
    lockFacing: 'turn',
    throwProp: { radiusM: 3, kind: 'object' },
  },
  'elephant.charge': {
    archetype: 'infected.elephant',
    windup: 54,
    cooldown: 840,
    close: { radius: 1.75 },
    travel: {
      style: 'charge',
      speed: 8,
      range: 16,
      hitRadius: 1.75,
      damage: 40,
      breakBase: 400,
      breakWithHitRadius: true,
      pushesVehicles: true,
      clearRadius: 1.75,
    },
    hit: { knockdownTicks: 90 },
  },
  'elephant.swipe': {
    archetype: 'infected.elephant',
    windup: 42,
    cooldown: 420,
    close: { radius: 3 },
    strike: { radius: 3, coneCos: 0.5, damage: 25 },
    hit: { knockback: 3, knockdownTicks: 48 },
  },
  // PO 2026-11-30 (L8 climax): a reared ground stomp (radial shockwave) and a trumpet that calls the infected.
  'elephant.stomp': { archetype: 'infected.elephant', windup: 60, cooldown: 480 },
  'elephant.trumpet': { archetype: 'infected.elephant', windup: 48, cooldown: 900 },
  'zebra.kick': {
    archetype: 'infected.zebra',
    windup: 36,
    cooldown: 360,
    close: { radius: 2, aim: 'backward' },
    strike: { radius: 2, coneCos: Math.SQRT1_2, damage: 20 },
    hit: { knockback: 3, stagger: 0.6, knockdownTicks: 0 },
  },
  'zebra.stampede': {
    archetype: 'infected.zebra',
    windup: 48,
    cooldown: 720,
    close: { radius: 0.75 },
    herd: { min: 2, limit: 4 },
    travel: { style: 'stampede', speed: 10, range: 15, hitRadius: 0.75, damage: 25, clearRadius: 0.75 },
    hit: { knockdownTicks: 60 },
    independentHits: true,
  },
  'flamingo.dive': {
    archetype: 'infected.flamingo',
    windup: 36,
    cooldown: 480,
    close: { radius: 3, aim: 'at-target' },
    herd: { min: 3, limit: 8, shareArea: true },
    hit: { stagger: 0.6, knockdownTicks: 0 },
    resolve: 'herd-dive',
  },
} as const satisfies Record<string, InfectedSpecialMoveDef>;
export type InfectedSpecialMove = keyof typeof specialMoveTable;
/** Shared physical-special data; effects are implemented by the specials/physical pipelines reading these fields. */
export const infectedSpecialMoves: Readonly<Record<InfectedSpecialMove, InfectedSpecialMoveDef>> = specialMoveTable;
export const infectedSpecialRecoveryTicks = 36;
/** The special move behind a hit's `infected.<move>` actionId, or undefined for any other hit. */
export function specialMoveOfAction(actionId: string): InfectedSpecialMoveDef | undefined {
  const move = actionId.startsWith('infected.') ? actionId.slice('infected.'.length) : '';
  return Object.hasOwn(infectedSpecialMoves, move) ? infectedSpecialMoves[move as InfectedSpecialMove] : undefined;
}
