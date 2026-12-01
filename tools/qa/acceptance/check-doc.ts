/**
 * Doc check for acceptance targets: every target record in tools/qa/acceptance/targets.ts states the exact text
 * fragments its row in docs/qa/level-acceptance.md must contain (built from the same numbers). A target edited in one
 * place only fails here. Exit 0 when all rows match, 1 otherwise. Usage: npx tsx tools/qa/acceptance/check-doc.ts
 */
import { readFileSync } from 'node:fs';
import { docFragments } from './targets';

const doc = readFileSync('docs/qa/level-acceptance.md', 'utf8');
const rows = new Map<string, string>();
for (const line of doc.split('\n')) {
  const match = /^\| ((?:G|L\d+)-\d+) \|/.exec(line);
  if (match) rows.set(match[1], line);
}
const problems: string[] = [];
for (const { id, fragments } of docFragments()) {
  const row = rows.get(id);
  if (!row) {
    problems.push(`${id}: row missing in docs/qa/level-acceptance.md`);
    continue;
  }
  for (const fragment of fragments) if (!row.includes(fragment)) problems.push(`${id}: row text lacks "${fragment}"`);
}
for (const problem of problems) console.error(`[acceptance:doc] ${problem}`);
console.log(`[acceptance:doc] ${docFragments().length} target rows, ${problems.length} mismatches`);
process.exitCode = problems.length ? 1 : 0;
