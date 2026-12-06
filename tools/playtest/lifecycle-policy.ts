import type { LevelId } from '../../src/sim/level/level';
import { ordinaryLookSettings } from './eyes';
import { ordinarySessionCli } from './cli-policy';
import type { LedgerFactory } from './ledger-policy';
import type { GameEvent } from '../../src/sim/world/types';
import type { Eyes } from './eyes';
/** Level-owned setup, periodic audit sampling and report phases, invoked at shared session boundaries. */
import type { Page } from 'playwright';
export type LifecycleSetup = { phase: 'observers' | 'entry'; page: Page } | { phase: 'level'; page: Page; out: string };
export type LifecycleReport =
  | { phase: 'level'; page: Page; log(entry: object): void }
  | { phase: 'artifacts' | 'metro'; page: Page; out: string; tag: string }
  | { phase: 'geometry' | 'rail' | 'hold'; page: Page; out: string; tag: string; log(entry: object): void };
export type HandoverEvent =
  | { phase: 'install'; page: Page; previous: LevelId | undefined }
  | { phase: 'wait'; page: Page }
  | { phase: 'report'; page: Page; out: string; tag: string }
  | { phase: 'assert'; ready: boolean };
export type LifecycleSample =
  | { phase: 'frame' | 'loaded' | 'bodies'; page: Page }
  | { phase: 'progress'; page: Page; log(entry: object): void }
  | { phase: 'interval'; page: Page; log(entry: object): void; captures: Set<string>; capture(name: string): Promise<string> };
export interface LifecyclePolicy {
  settings(): {
    cli: import('./cli-policy').SessionCliPolicy;
    softlocks: readonly import('./softlock-policy').SoftlockFactory[];
    threatSamples: readonly import('./threat-observer-policy').ThreatSample[];
    look: import('./eyes').LookSettings;
    ledgers: readonly LedgerFactory[];
    threatObservers: readonly import('./threat-observer-policy').ThreatObserverFactory[];
    combatAudit: boolean;
    traceCompanion: boolean;
    recordInputs: boolean;
    traceEvents: readonly GameEvent['type'][];
    markerAliases: Record<string, string>;
    observer: { enabled: boolean; query: string; options: Record<string, unknown> } | null;
  };
  handover(event: HandoverEvent): Promise<boolean>;
  setup(event: LifecycleSetup): Promise<void>;
  sample(event: LifecycleSample): Promise<void>;
  describe(eyes: Eyes): { fields: object; progressBand: Eyes['megaBand'] | null; threatCapture: boolean };
  report(event: LifecycleReport): Promise<void>;
}
export const ordinaryLifecyclePolicy: LifecyclePolicy = {
  settings() {
    return {
      cli: ordinarySessionCli,
      softlocks: [],
      threatSamples: [],
      look: ordinaryLookSettings,
      ledgers: [],
      threatObservers: [],
      combatAudit: false,
      traceCompanion: false,
      recordInputs: false,
      traceEvents: [],
      markerAliases: {},
      observer: null,
    };
  },
  async handover() {
    return true;
  },
  async setup() {},
  async sample() {},
  describe() {
    return { fields: {}, progressBand: null, threatCapture: false };
  },
  async report() {},
};
