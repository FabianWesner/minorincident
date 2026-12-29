/** Allies fire on a fresh breach spearhead (`InfectedState.spearheadUntil`) only in this close self-defence range (m) until its
 *  first windup. */
export const spearheadSelfDefenceM = 1.5;

/**
 * Police tactics for engaged officers (the bridge police, the escort squad). PO 2026-10-09 (verbatim): "When they start to fight, they need to
 * move like real policemen would do, not standing still". Short steps while facing the threat, a baton strike at arm's length.
 */
const policeTactics = {
  /** Immediate self-defence; longer-range acquisition still uses player camera framing. */
  defendM: 10,
  /** Backstep when an infected is closer than this; step length, step speed, step duration cap and the pause between steps. */
  backstepM: 3.2,
  stepM: 1.4,
  stepMs: 2.4,
  stepS: 0.8,
  stepEveryS: 1.6,
  /** Never further than this from the post (squad members follow the player instead). */
  leashM: 3,
  /** A teammate or the courier closer than this to the line of fire gets a sidestep; neighbours closer than spreadM spread out. */
  clearM: 0.6,
  spreadM: 1.5,
  /** A routine lateral reposition after this many shots. */
  repositionShots: 4,
  /** Baton: reach, damage, cycle, windup. */
  batonReachM: 1.5,
  batonDamage: 8,
  batonS: 1,
  batonWindupS: 0.3,
  /** The two-handed aim is held this long after the last shot. */
  aimHoldS: 2.5,
} as const;

/**
 * ally-combat-feel (PO 2026-10-13: "Everyone is just standing around and shooting, this doesn'T look like a fight scene."):
 * movement and cadence of every shooting ally. Police keep their own PO 10-09 tactics numbers; soldiers and armed civilians get the
 * same moves with their own leash (soldiers hold the line, civilians are nervous and wander further). `stillS`: the longest a
 * fighter stands on one spot before it shifts to another firing position.
 */
export const allyTactics = {
  officer: { ...policeTactics, stillS: 1.7 },
  soldier: { ...policeTactics, backstepM: 4, stepM: 1.4, stepMs: 2.6, stepS: 0.8, stepEveryS: 1.3, leashM: 2.8, stillS: 1.6 },
  civilian: {
    ...policeTactics,
    backstepM: 4.5,
    stepM: 1.7,
    stepMs: 3.2,
    stepS: 0.7,
    stepEveryS: 0.9,
    leashM: 6,
    stillS: 1.1,
    repositionShots: 2,
  },
} as const;
export type AllyTactic = (typeof allyTactics)[keyof typeof allyTactics];

/**
 * Fire cadence per weapon: bursts of `burst` shots `gapS` apart, a reload pause of `reloadS` after `mag` shots. The pause between
 * bursts shrinks to pay for the reload, so the average rate stays the gun's `shotS` (PO balance: accuracy and damage are untouched).
 */
export const allyCadence = {
  rifle: { burst: 3, gapS: 0.12, mag: 15, reloadS: 1.8 },
  hmg: { burst: 6, gapS: 0.1, mag: 60, reloadS: 2.4 },
  pistol: { burst: 1, gapS: 0, mag: 8, reloadS: 1.4 },
  'hunting-rifle': { burst: 1, gapS: 0, mag: 6, reloadS: 1.2 },
} as const;

/** Player-view rule for every ally gun (PO 2026-10-13): never beyond this from the courier, and only inside the inset camera frame. */
export const allyViewM = 22;
/** Self-defence radius of an on-screen ally (in the frame or within allyViewM of the courier): it may fire at an off-screen infected
 * this close to itself; everything farther must be inside the player's view. Allies away from the player are not bound (option 3). Orchestrator decision 2026-10-13 on the PO's "they kill all Zombies before i see
 * them myself": no long-range clearing before the player sees it, but nobody dies off screen without defending. 0 = the strict rule. */
export const allyOffscreenDefenceM: number = 6;
/** Call-outs: per speaker cooldown, the quiet time between any two call-outs, and between two of the same line from anyone
 * (r36-l8gates P3: five rifle guards re-armed "They're inside!" every 2.2 s, so the bubble seemed to stay up for minutes). */
export const allyCallout = { perAllyS: 9, globalS: 2.2, sameLineS: 30 } as const;
