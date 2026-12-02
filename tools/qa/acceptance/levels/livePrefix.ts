/** Defines a recorded live-session prefix step; levels supply their own ordinary-input staging. */
import type { Page } from 'playwright';
export interface LivePrefix {
  order: number;
  run(context: { page: Page; screenOnly: boolean; level: string; step: boolean }): Promise<void>;
}
