/**
 * Body damage tuning (PO 2026-12-19: "I want zombies to change their shape ... yes adjust gameplay"): hit zones, which
 * weapons sever which parts, and what a lost limb changes. Uniform for every eligible infected; no level rules.
 * The sim reads these tables (src/sim/combat/bodyState.ts, hitZone.ts, severRules.ts); docs/reports/combat-body/README.md
 * documents them for presentation.
 */

/** Gameplay hit zones. Side letters are the victim's own left/right. */
export type HitZone = 'head' | 'torso' | 'armL' | 'armR' | 'legL' | 'legR';
/** Severable parts. A part includes its descendants (`partChildren`): `armL` takes the forearm and hand with it. */
export type BodyPart = 'head' | 'handL' | 'handR' | 'foreArmL' | 'foreArmR' | 'armL' | 'armR' | 'shinL' | 'shinR' | 'legL' | 'legR';
export type WoundType = 'cut' | 'blunt' | 'bullet' | 'burn';

export const partChildren: Readonly<Record<BodyPart, readonly BodyPart[]>> = {
  head: [],
  handL: [],
  handR: [],
  foreArmL: ['handL'],
  foreArmR: ['handR'],
  armL: ['foreArmL', 'handL'],
  armR: ['foreArmR', 'handR'],
  shinL: [],
  shinR: [],
  legL: ['shinL'],
  legR: ['shinR'],
};

/** Body frame, metres above the feet of an upright 1.8 m figure (the hit capsule is feet .. feet + 1.8 m). */
export const bodyFrame = {
  heightM: 1.8,
  /** Below this height a hit is a leg hit (0.45 x 1.8 m). */
  legTopM: 0.81,
  /** Above this height a hit is a head hit (0.84 x 1.8 m). */
  headBottomM: 1.5,
  /** Lying/crawling bodies: every hit lands within this height of the ground. */
  proneTopM: 0.45,
} as const;

/**
 * Nominal strike height (m above the victim's feet) per melee action; absent actions use `meleeDefaultM`. A seeded
 * jitter of +/- `meleeJitterM` spreads the band.
 */
export const meleeHeightM: Readonly<Record<string, number>> = {
  'weapon.kick': 0.6,
  'weapon.fists': 1.45,
  'weapon.fire-axe': 1.35,
  'weapon.machete': 1.2,
  'weapon.katana': 1.15,
  'weapon.knife': 1.25,
  'weapon.bat': 1.15,
  'weapon.nail-bat': 1.15,
  'weapon.crowbar': 1.2,
  'weapon.shovel': 1.0,
  'weapon.police-baton': 1.2,
  'ability.ground-slam': 0.3,
};
export const meleeDefaultM = 1.15;
/** Downward pitch (direction Y) of chopping and slamming blows; absent = level. */
export const meleePitch: Readonly<Record<string, number>> = { 'weapon.fire-axe': -0.35, 'ability.ground-slam': -0.8 };
/** Actions whose projectile stays in the body (`BodyState.lodged`). */
export const lodgingActions: ReadonlySet<string> = new Set(['weapon.nail-gun']);
export const meleeJitterM = 0.45;
/** Bullets: vertical scatter at the target, +/- (base + per metre), clamped to the capsule. */
export const shotJitter = { baseM: 0.3, perMetreM: 0.02 } as const;

/** Severing source classes. */
export type SeverClass = 'chopper' | 'blade' | 'edge' | 'shotgun' | 'rifle' | 'blast';
export const severClassOf: Readonly<Record<string, SeverClass>> = {
  'weapon.fire-axe': 'chopper',
  'weapon.machete': 'blade',
  'weapon.katana': 'blade',
  'weapon.shovel': 'edge',
  'weapon.shotgun': 'shotgun',
  'weapon.hunting-rifle': 'rifle',
  'weapon.assault-rifle': 'rifle',
  // weapon.handgun, weapon.pistol, weapon.machine-gun and weapon.army-mg share the handgun bullet profile: no sever class, so no rifle severs.
  'weapon.rotary-minigun': 'rifle',
};

export interface SeverRule {
  /** Post-mitigation damage of the contact (before the health cap) divided by max health. */
  minFraction: number;
  /** Firearms: farthest muzzle-to-target distance (m) that still severs. Blasts: fraction of the blast radius. */
  maxRangeM?: number;
  /** Chance that an eligible arm / leg zone hit severs, and the cut level weights (they sum to 1). */
  arm: { chance: number; hand: number; foreArm: number; arm: number };
  leg: { chance: number; shin: number; leg: number };
  /** Chance that a killing head-zone hit takes the head (head loss is always a permanent death). */
  head: number;
}
/** Proposal values from the motion-studio concept section 8, rounded and documented in the combat-body README. */
export const severRules: Readonly<Record<SeverClass, SeverRule>> = {
  chopper: { minFraction: 0.35, arm: { chance: 0.7, hand: 0.15, foreArm: 0.45, arm: 0.4 }, leg: { chance: 0.6, shin: 0.7, leg: 0.3 }, head: 0.6 },
  blade: { minFraction: 0.24, arm: { chance: 0.6, hand: 0.4, foreArm: 0.45, arm: 0.15 }, leg: { chance: 0.35, shin: 0.85, leg: 0.15 }, head: 0.35 },
  edge: { minFraction: 0.35, arm: { chance: 0.3, hand: 0.3, foreArm: 0.5, arm: 0.2 }, leg: { chance: 0.25, shin: 1, leg: 0 }, head: 0.2 },
  shotgun: {
    minFraction: 0.4,
    maxRangeM: 8,
    arm: { chance: 0.7, hand: 0.2, foreArm: 0.5, arm: 0.3 },
    leg: { chance: 0.55, shin: 0.8, leg: 0.2 },
    head: 0.4,
  },
  rifle: {
    minFraction: 0.3,
    maxRangeM: 6,
    arm: { chance: 0.25, hand: 0.5, foreArm: 0.4, arm: 0.1 },
    leg: { chance: 0.2, shin: 1, leg: 0 },
    head: 0.2,
  },
  // Blasts: up to `blastParts` exposed extremities, each at `arm.chance`, within `maxRangeM` x the blast radius.
  blast: { minFraction: 0.55, maxRangeM: 0.6, arm: { chance: 0.5, hand: 0, foreArm: 0.5, arm: 0.5 }, leg: { chance: 0.5, shin: 0.6, leg: 0.4 }, head: 0.25 },
};
export const blastParts = 2;

/** Gameplay of lost limbs (PO approved): speed multipliers, the armless bite hold. */
export const lostLimbGameplay = {
  /** One leg gone below the knee or more: limp. */
  limpSpeed: 0.6,
  /** Both legs gone: crawl (slow pull gait, no vaulting). */
  crawlSpeed: 0.3,
  /** Both arms gone: no hold. The human brain's bite on a person lasts this long instead of the grab window. */
  armlessBiteS: 0.35,
} as const;

/** Per-body wound list bound: one entry per (zone, type) with a hit count, so it never grows past 24. */
export const maxWoundEntries = 24;
/** Loose part records kept per level (oldest-first drop beyond this). Records are plain data; presentation owns budgets. */
export const maxLooseParts = 600;
