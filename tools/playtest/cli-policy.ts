/** Defines generic session CLI contributions that registered level policies validate and interpret. */
import type { ParseArgsOptionsConfig } from 'node:util';
import type { SessionOptions } from './types';
export interface SessionCliPolicy {
  options: ParseArgsOptionsConfig;
  read(values: Record<string, string | boolean | undefined>, levels: readonly string[]): Partial<SessionOptions>;
}
export const ordinarySessionCli: SessionCliPolicy = { options: {}, read: () => ({}) };
