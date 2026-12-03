/** Owns diagnostic exercise state for this level in one browser session. */
import { ordinaryExercisePolicy, type ExercisePolicy } from '../../../../playtest/exercise-policy';
import { createGuardExercise } from './playtest';
export const exercisePolicy: ExercisePolicy = {
  ...ordinaryExercisePolicy,
  fork() {
    const guard = createGuardExercise();
    return {
      ...exercisePolicy,
      async act(event) {
        return event.phase === 'guard' ? !!(await guard(event.eyes, event.services)) : false;
      },
    };
  },
};
