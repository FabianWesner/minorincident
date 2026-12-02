/** Level 10 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';
import { megaProfiles } from '../../data/megaAlpha';
import { finale } from './data/finale';

export const level10Rules = levelRules({
  world: { safeCompanionCast: 'unarmed' },
  mega: { profile: megaProfiles.armouredTrail },
  infected: {
    alphaMix: ['brute', 'thrower', 'screamer', 'leaper', 'armoured'],
    // The pounce telegraph starts earlier; the bite keeps its strike reach, windup and cooldown.
    pounceRangeM: 8,
  },
});

/** The finale arena round the cure console that holds the Mega (`hooks.mega.arena`). */
export const l10MegaArena = { anchor: 'cure-console', radiusM: finale.leashRadius, enteredState: 'mega-in-arena' };

/** Retry mercy at these checkpoints: a wider threat clear and pursuit ring and a longer delay (`hooks.respawn.mercy`). */
export const l10RetryMercy = {
  checkpoints: ['l10-quarantine-gate', 'l10-convoy-7', 'cure-complex', 'cure-disperse-ready'] as readonly string[],
  clearM: 150,
  pursueM: 160,
  delayS: 15,
};
