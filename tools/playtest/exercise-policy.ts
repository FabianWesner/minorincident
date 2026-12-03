/** Session-owned optional diagnostics invoked through generic guard, death and level exercise phases. */
import type { Eyes } from './eyes';
import type { CaptureContext } from './capture-context';
import type { SessionCombatContext } from './fight';
type Services = Pick<CaptureContext, 'page' | 'log' | 'releaseAim' | 'press' | 'hold'>;
export type ExerciseAction = { eyes: Eyes } & (
  | {
      phase: 'guard';
      services: Services &
        Pick<CaptureContext, 'capture'> &
        Pick<SessionCombatContext, 'wasdToward'> & { fight(eyes: Eyes): Promise<boolean> };
    }
  | { phase: 'death'; services: Services & Pick<SessionCombatContext, 'wasdToward'> }
  | {
      /** A level-owned diagnostic tick for the current interaction target; the level decides which exercise it runs. */
      phase: 'exercise';
      services: Services &
        Pick<CaptureContext, 'capture'> & {
          target: { x: number; z: number } | null;
          nextPhase(): number;
        };
    }
);
export interface ExercisePolicy {
  fork(): ExercisePolicy;
  act(event: ExerciseAction): Promise<boolean>;
}
export const ordinaryExercisePolicy: ExercisePolicy = {
  fork() {
    return this;
  },
  async act() {
    return false;
  },
};
