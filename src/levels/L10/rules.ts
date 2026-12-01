/** Level 10 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';
import { finale } from './data/finale';

export const level10Rules = levelRules({
  director: { rocketZoomFrame: true },
  world: { noAmbientCast: true, safeCompanionCast: 'unarmed' },
  companion: { rejoinNeedsSight: true },
  combat: { megaArmour: true, mountedGunShield: true, megaAlwaysStaggers: true, megaStaggerFloorTicks: 30 },
  respawn: {
    retryMercy: {
      checkpoints: ['l10-quarantine-gate', 'l10-convoy-7', 'cure-complex', 'cure-disperse-ready'],
      clearM: 150,
      pursueM: 160,
      delayS: 15,
    },
    megaKillPersistsAcrossRetry: false,
  },
  mega: { finalePursuit: true, arenaLeashM: finale.leashRadius },
  infected: {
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
