/** Session-owned optional diagnostics invoked through generic guard, death and movement exercise phases. */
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
  | { phase: 'pull-away'; services: Services & Pick<SessionCombatContext, 'cureConsole'> & { nextPhase(): number } }
  | { phase: 'console-walk'; services: Services & Pick<SessionCombatContext, 'cureConsole'> & Pick<CaptureContext, 'capture'> }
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
