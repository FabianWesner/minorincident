/** Defines the shared playtest session and reporting data structures. */
/** Shared options and receipts for a real-input playtest session. */
export interface SessionOptions {
  origin: string;
  out: string;
  levels: string[];
  quality: 'low' | 'high';
  zoom: number;
  weapon?: string;
  heroine: 'female' | 'male';
  /** new: title → Start game → heroine → L1. continue: title → Start game → resume level (menu Continue). debug: level list with ?debug=1. */
  entry: 'new' | 'continue' | 'debug';
  profile: string;
  levelMinutes: number;
  stopAfterLevel: boolean;
  tag: string;
  noSkip?: boolean;
  /** Bounded diagnostic sample; finish without skipping an objective when time expires. */
  sampleSeconds?: number;
  viewport?: { width: number; height: number };
  /** At a bounded L10 batch boundary, use paused Settings to save the live production Resume snapshot. */
  saveOnYield?: boolean;
  /** Authored road selected by a logged map assist; all driving stays WASD. */
  l9Route?: 'road' | 'countryside' | 'dry-shortcut';
  l9Waypoints?: [number, number][];
  routeOnly?: boolean;
  immortal?: boolean;
  screamCaptures?: boolean;
  captureZooms?: number[];
  /** Start the single level at this mission checkpoint (Game.loadLevel checkpoint restore + the level's campaign preset); mortal, real input afterwards. */
  checkpoint?: string;
  checkpointFixture?: string;
}
export interface Issue {
  level: string;
  tick: number;
  x: number;
  z: number;
  severity: 'P0' | 'P1' | 'P2' | 'P3';
  kind: string;
  text: string;
  captures: string[];
  step: string | null;
  objective: string;
}
export interface LevelRun {
  checkpoint?: string;
  level: string;
  entry: string;
  heroine: string;
  finished: boolean;
  skipped: string[];
  wallSeconds: number;
  simSeconds: number;
  maxNoProgressSeconds: number;
  deaths: number;
  assists: number;
  attacks: Record<string, number>;
  weaponsStart: string[];
  weaponsEnd: string[];
  renderErrors?: number;
  steps: { id: string; text: string; tick: number; marker: unknown }[];
}
