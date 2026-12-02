/** Browser tool ports installed alongside level views, outside the render-free simulation graph. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface LevelBrowserTools {}
let tools: Partial<LevelBrowserTools> = {};
export function registerLevelBrowserTools(parts: readonly Partial<LevelBrowserTools>[]): void {
  tools = Object.assign({}, ...parts);
}
export function levelBrowserTool<Key extends keyof LevelBrowserTools>(key: Key): LevelBrowserTools[Key] {
  const tool = tools[key];
  if (tool === undefined) throw new Error('Level browser tool is not installed: ' + String(key));
  return tool;
}
