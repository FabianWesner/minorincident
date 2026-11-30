import { readFileSync } from 'node:fs';

/** Trailing npm-script options override defaults such as the matrix backend/filter. */
export function catalogFlag(args: string[], name: string): string | undefined {
  const index = args.lastIndexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
}

/** The shared Scene Lab matrix filter (tools/scenelab/matrix-filter.json), selected with `--filter @matrix`. */
export function matrixFilter(): string {
  return (JSON.parse(readFileSync('tools/scenelab/matrix-filter.json', 'utf8')) as { filter: string[] }).filter.join(',');
}

/** Resolves a `--filter` value: `@matrix` expands to the shared matrix filter, anything else is a comma-separated glob list. */
export function sceneFilter(value: string | undefined): string | undefined {
  return value === '@matrix' ? matrixFilter() : value;
}
