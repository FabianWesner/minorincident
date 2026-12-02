/** Shared real-input capture services passed to level-owned capture hooks. */
import type { Page } from 'playwright';
import type { Eyes } from './eyes';

export interface CaptureContext {
  page: Page;
  quality: string;
  zoom: number;
  captureZooms?: number[];
  capture: (name: string) => Promise<string>;
  log: (entry: object) => void;
  photoPresentation: () => Promise<object>;
  press: (keys: string[]) => Promise<void>;
  releaseAim: () => Promise<void>;
  hold: (ms: number) => Promise<unknown>;
}
export interface LevelCaptures {
  before?: (eyes: Eyes, ctx: CaptureContext) => Promise<void>;
  middle?: (eyes: Eyes, ctx: CaptureContext) => Promise<boolean>;
  after?: (eyes: Eyes, ctx: CaptureContext) => Promise<void>;
}
