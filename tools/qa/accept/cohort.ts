import { globalTargets } from '../acceptance/targets';

/** Shared G-22 cohort measurement and both verdict components. */
export function evaluateCohort(input: { spawned: number; firstAttackSeconds: number | null; observedSeconds: number }): {
  countPass: boolean | undefined;
  attackPass: boolean | undefined;
  flags: string[];
} {
  const { spawned, firstAttackSeconds, observedSeconds } = input;
  const countPass = spawned >= globalTargets.cohort.minMembers ? true : spawned > 0 ? false : undefined;
  const attackPass =
    firstAttackSeconds !== null
      ? firstAttackSeconds <= globalTargets.cohort.firstAttackSeconds
      : observedSeconds >= globalTargets.cohort.firstAttackSeconds
        ? false
        : undefined;
  const flags =
    spawned < globalTargets.cohort.minMembers
      ? ['WAVE_FEWER_THAN_THREE_COHORT_MEMBERS']
      : firstAttackSeconds !== null
        ? attackPass === false
          ? ['WAVE_FIRST_ATTACK_OVER_20_SECONDS']
          : []
        : [
            observedSeconds > globalTargets.cohort.firstAttackSeconds
              ? 'WAVE_NO_ATTACK_WITHIN_20_SECONDS'
              : 'WAVE_OBSERVATION_ENDED_BEFORE_ATTACK',
          ];
  return { countPass, attackPass, flags };
}
