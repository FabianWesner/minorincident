import { levelIds, levelsAfter, type LevelId } from '../src/sim/level/level';
import { parseLevelId } from '../src/sim/level/levelRegistry';

/** Parse comma-separated ids and inclusive campaign ranges without interpreting id digits. */
export function parseLevelSelection(selection: string): LevelId[] {
  const selected: LevelId[] = [];
  for (const raw of selection.split(',')) {
    const token = raw.trim();
    const [startToken, endToken, ...extra] = token.split('-');
    if (endToken !== undefined) {
      if (extra.length) throw new Error(`Invalid level range: ${token}`);
      const start = parseLevelId(startToken);
      const end = parseLevelId(endToken);
      if (start === end) selected.push(start);
      else {
        const between = levelsAfter(start);
        const prefix: LevelId[] = [];
        for (const id of between) {
          if (id === end) break;
          prefix.push(id);
        }
        if (between.length === prefix.length) throw new Error(`Invalid level range: ${token}`);
        selected.push(start, ...prefix);
        selected.push(end);
      }
      continue;
    }
    const id = parseLevelId(token);
    if (!levelIds.includes(id)) throw new Error(`Invalid level selection: ${token}`);
    selected.push(id);
  }
  return selected;
}

/** Resolve a level prefix in a source path through the same id parser used by CLI selections. */
export function levelFromSourcePath(path: string): LevelId | null {
  const folder = /^src\/levels\/L(?:10|[1-9])\//.exec(path);
  const name = /(?:^|\/)([lL](?:10|[1-9]))(?![0-9])[^/]*$/.exec(path);
  const token = folder?.[0].split('/')[2] ?? (name ? name[1].toUpperCase() : undefined);
  if (!path.startsWith('src/') || !token) return null;
  try { return parseLevelId(token); } catch { return null; }
}
