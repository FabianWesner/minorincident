/** Level 10 values for the shared systems (src/sim/level/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/level/levelRules';
import { cureAlphaCounts } from './alphaContracts';
import { megaAlpha } from '../../data/megaAlpha';
import { campaignTuning } from '../../data/campaignTuning';
import { megaProfiles } from '../../data/megaAlpha';
import { finale } from './data/finale';
import { cameraFraming, rocketZoomLimit } from '../../data/cameraFraming';

/** Checkpoint retry distances and delays for the finale. */
const retryMercy = { clearM: 150, pursueM: 160, delayS: 15 };
const mercy = Object.fromEntries(
  ['l10-quarantine-gate', 'l10-convoy-7', 'cure-complex', 'cure-disperse-ready'].map(checkpoint => [checkpoint, retryMercy]),
);

/** The finale arena round the cure console that holds the Mega (`hooks.mega.arena`). */
export const l10MegaArena = { anchor: 'cure-console', radiusM: finale.leashRadius, enteredState: 'mega-in-arena' };

export const level10Rules = levelRules({
  companion: { rejoinPathBudget: 0 },
  perception: { concealedSightM: 3, concealingAreas: [{ district: 'D-CURE', models: ['veg.corn-block'], minX: 500, maxX: 1240 }] },
  director: {
    frameRadiusM: cameraFraming.radiusM * rocketZoomLimit,
    fallbackFrameScale: 3,
    spawnQuotas: {
      archetypes: ['infected.alpha'],
      exemptVariants: [megaAlpha.asset],
      regions: Object.fromEntries(
        Object.entries(cureAlphaCounts).map(([region, cap]) => [
          region,
          { total: region === 'dispersal-complex' ? Infinity : cap, recovering: region === 'dispersal-complex' ? cap : Infinity },
        ]),
      ),
    },
  },
  world: { safeCompanionCast: 'unarmed' },
  mega: {
    arena: l10MegaArena,
    profile: megaProfiles.armouredTrail,
    trailGaps: [{ state: 'cure-installed', gapM: 300 }],
  },
  respawn: { mercy },
  infected: {
    concealedPathCost: 1 / 0.85,
    infectionClearDelayTicks: Infinity,
    outrunGapM: campaignTuning.infected.visionRangeM,
    alphaMix: ['brute', 'thrower', 'screamer', 'leaper', 'armoured'],
    // The pounce telegraph starts earlier; the bite keeps its strike reach, windup and cooldown.
    pounceRangeM: 8,
  },
});
