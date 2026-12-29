import type { InputFrame } from '../core/InputFrame';

/** Plays the game in place of the player: the QA bots and the drive-course pursuit driver (src/debug/bot). The Game samples
 * it once per tick and knows no concrete driver class; QA builds install one through src/debug. */
export interface InputDriver {
  sample(): InputFrame;
  readonly finished: boolean;
  /** The policy it plays (testApi bot status); absent for the plain pursuit driver. */
  readonly profile?: string;
  dispose?(): void;
}
