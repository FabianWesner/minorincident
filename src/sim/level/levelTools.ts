/** Typed tool capabilities supplied by installed level packages; debug clients never import a level internal. */
import { levelPackages } from './levelRegistry';
/** Node tools have no build flag; public browser builds strip the tool ports. */
export const levelToolingEnabled = typeof __QA_HOOKS__ === 'undefined' || __QA_HOOKS__;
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
  for (const pkg of levelPackages()) {
    const tool = pkg.tools?.[key];
    if (tool !== undefined) return tool;
  }
  throw new Error('Level tool capability is not installed: ' + String(key));
}

/** All installed contributors to a shared tool capability, in campaign order. */
export function levelToolValues<Key extends keyof LevelTools>(key: Key): LevelTools[Key][] {
  return levelPackages().flatMap(pkg => {
    const tool = pkg.tools?.[key];
    return tool === undefined ? [] : [tool];
  });
}
