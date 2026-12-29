/**
 * The Vitest CLI entry for a worktree. Lane worktrees often have no node_modules of their own (Agent worktrees under
 * .claude/worktrees share the main checkout's; /tmp worktrees get a symlink or nothing), so a fixed
 * `node_modules/vitest/vitest.mjs` path fails there. Resolution: Node's own lookup from the worktree (walks up to any
 * parent node_modules), then the main checkout of the same repository (`git rev-parse --git-common-dir`/..).
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

export function vitestEntry(worktree: string, mainCheckout: () => string | undefined = () => commonCheckout(worktree)): string {
  const candidates: string[] = [];
  try {
    candidates.push(join(dirname(createRequire(join(resolve(worktree), 'package.json')).resolve('vitest/package.json')), 'vitest.mjs'));
  } catch {
    // not resolvable from the worktree; try the main checkout
  }
  const main = mainCheckout();
  if (main) candidates.push(join(main, 'node_modules', 'vitest', 'vitest.mjs'));
  const found = candidates.find(existsSync);
  if (!found)
    throw new Error(`test:changed: no vitest found from ${worktree} or the main checkout (${main ?? 'unknown'}); run npm ci there`);
  return found;
}

function commonCheckout(worktree: string): string | undefined {
  try {
    const common = execFileSync('git', ['-C', worktree, 'rev-parse', '--path-format=absolute', '--git-common-dir'], {
      encoding: 'utf8',
    }).trim();
    return dirname(common);
  } catch {
    return undefined;
  }
}
