/** Owns diagnostic exercise state for this level in one browser session. */
import { ordinaryExercisePolicy, type ExercisePolicy } from '../../../../playtest/exercise-policy';
import { createDeathExercise, createMovementExercises } from './playtest';
export const exercisePolicy: ExercisePolicy = {
  ...ordinaryExercisePolicy,
  fork() {
    const death = createDeathExercise(),
      movement = createMovementExercises();
    return {
      ...exercisePolicy,
      async act(event) {
        if (event.phase === 'death') return !!(await death(event.eyes, event.services));
        if (event.phase === 'pull-away') return !!(await movement.pullAway(event.eyes, event.services));
        if (event.phase === 'console-walk') return !!(await movement.consoleWalk(event.eyes, event.services));
        return false;
      },
    };
  },
};
