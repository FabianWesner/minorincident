/** Level 10 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';
import { finale } from './data/finale';
import { megaProfiles } from '../../data/megaAlpha';

export const level10Rules = levelRules({
  director: { rocketZoomFrame: true },
  world: { actorEpoch: 97, noAmbientCast: true, safeCompanionCast: 'unarmed' },
  companion: { rejoinNeedsSight: true },
  respawn: {
    retryMercy: {
      checkpoints: ['l10-quarantine-gate', 'l10-convoy-7', 'cure-complex', 'cure-disperse-ready'],
      clearM: 150,
      pursueM: 160,
      delayS: 15,
    },
    megaKillPersistsAcrossRetry: false,
  },
  mega: {
    profile: megaProfiles.armouredTrail,
    arena: { anchor: 'cure-console', radiusM: finale.leashRadius, enteredState: 'mega-in-arena' },
    reducedGap: { state: 'cure-installed', gapM: 300 },
    keptAtCheckpoint: 'cure-disperse-ready',
  },
  infected: {
    alphaMix: ['brute', 'thrower', 'screamer', 'leaper', 'armoured'],
    concealedPathCost: 1 / 0.85,
    concealedSightM: 3,
    strictDirector: true,
    clearedInfectionCures: false,
    yieldsFailedRoutes: true,
    authoredAssaultCharges: true,
    // The pounce telegraph starts earlier; the bite keeps its strike reach, windup and cooldown.
    pounceRangeM: 8,
    releasesOutrunChasers: true,
  },
});
