/** Owns diagnostic exercise state for this level in one browser session. */
import { ordinaryExercisePolicy, type ExercisePolicy } from '../../../../playtest/exercise-policy';
import { createDeathExercise } from './playtest';
export const exercisePolicy: ExercisePolicy = {
  ...ordinaryExercisePolicy,
  fork() {
    const death = createDeathExercise();
    return {
      ...exercisePolicy,
      async act(event) {
        return event.phase === 'death' ? !!(await death(event.eyes, event.services)) : false;
      },
    };
  },
};
