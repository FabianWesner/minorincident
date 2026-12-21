import type { CampaignSave } from '../sim/progression/Campaign';
import type { Tier } from '../content/districts/types';

/** What Game and the UI call; the implementation (Telemetry) is loaded lazily and may be absent. */
export interface LevelStartInfo {
  id: string;
  seed?: number;
  tier?: Tier;
  campaign: CampaignSave | null;
  /** Started from a saved mid-level resume (Continue/Resume) rather than from the briefing. */
  resumed?: boolean;
}
export interface TelemetrySink {
  /** A mission level finished loading and is about to be played (also after a restart). `null` = not a recordable run. */
  levelLoaded(start: LevelStartInfo | null): void;
  /** The player confirmed a restart; the running attempt ends now. */
  restarting(): void;
  /** Back to the title screen from a level (pause menu). */
  home(): void;
  /** The scenario was unloaded (title backdrop). */
  scenarioUnloaded(): void;
  /** Wheel/pinch zoom changed the follow camera (a sim input through the spawn frustum). */
  zoom(delta: number): void;
  /** A render failure (lost GPU device, uncaptured GPU error, a throwing render subsystem); once per kind and message. */
  renderError(kind: string, message: string): void;
}
