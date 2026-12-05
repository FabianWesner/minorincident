/** Typed tool capabilities supplied by installed level packages; debug clients never import a level internal. */
import { levelPackages } from './levelRegistry';
/** Node tools have no build flag; public browser builds strip the tool ports. */
export const levelToolingEnabled = typeof __QA_HOOKS__ === 'undefined' || __QA_HOOKS__;

/** Shared pose and motion measurements that level-owned Scene Lab tools may contribute. */
export interface LevelVehicleMotion {
  yaw: number;
  yawRateMaxDegS: number;
  overlaps: number;
  /** Optional level-owned ride telemetry; shared tools treat its shape as opaque. */
  ride?: unknown;
}
export type LevelVehicleRideMotion = LevelVehicleMotion;
// Packages augment this map with their actual public tool capabilities.
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface LevelTools {}
export type LevelTool<Key extends keyof LevelTools> = LevelTools[Key];
declare module './level' {
  interface LevelPackageViews {
    readonly tools?: Partial<LevelTools>;
  }
}
export function levelTool<Key extends keyof LevelTools>(key: Key): LevelTools[Key] {
  const tools = levelToolValues(key);
  if (tools.length > 1) throw new Error('Duplicate level tool capability: ' + String(key));
  if (tools.length === 1) return tools[0]!;
  throw new Error('Level tool capability is not installed: ' + String(key));
}

/** All installed contributors to a shared tool capability, in campaign order. */
export function levelToolValues<Key extends keyof LevelTools>(key: Key): LevelTools[Key][] {
  return levelPackages().flatMap(pkg => {
    const tool = pkg.tools?.[key];
    return tool === undefined ? [] : [tool];
  });
}
