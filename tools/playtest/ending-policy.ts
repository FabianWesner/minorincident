/** Session-owned ending and bounded-resume policy; ordinary levels have no ending actions. */
import type { Page } from 'playwright';
import type { Eyes } from './eyes';
export type EndingAction =
  | { phase: 'capture'; eyes: Eyes; page: Page; log(entry: object): void; capture(name: string): Promise<string> }
  | { phase: 'handover'; previous: string; page: Page; capture(name: string): Promise<string> }
  | { phase: 'yield'; page: Page; quality: 'low' | 'high'; log(entry: object): void }
  | {
      phase: 'finish';
      eyes: Eyes;
      page: Page;
      run: { finished: boolean };
      press(keys: string[]): Promise<void>;
      releaseAim(): Promise<void>;
      hold(ms: number): Promise<unknown>;
      finishLevel(eyes: Eyes): Promise<void>;
      log(entry: object): void;
    };
export interface EndingPolicy {
  readonly resumable: boolean;
  fork(): EndingPolicy;
  decide(eyes: Eyes): { endingScreen: boolean; watchingEnding: boolean; consoleAction: boolean };
  act(event: EndingAction): Promise<'waiting' | 'done' | undefined>;
}
export const ordinaryEndingPolicy: EndingPolicy = {
  resumable: false,
  fork() {
    return this;
  },
  decide() {
    return { endingScreen: false, watchingEnding: false, consoleAction: false };
  },
  async act() {
    return undefined;
  },
};
