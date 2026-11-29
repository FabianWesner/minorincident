// Headline of the bite -> turn census: per run, humans an infected attacked (story-protected-only and zoo animals excluded).
//   node tools/qa/diag/bite-turn-headline.mjs [L2 ...]
import { readdirSync, readFileSync } from 'node:fs';
const dir = 'docs/reports/bite-turn-census/data', only = process.argv.slice(2);
console.log('| level | policy | tier | attacked | turned | cap-timeout | killed-while-turning | died-no-turn | survived | run |\n|---|---|---|--:|--:|--:|--:|--:|--:|---|');
for (const f of readdirSync(dir).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) {
  const d = JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'));
  if (only.length && !only.includes(d.level)) continue;
  const a = d.rows.filter(r => r.attacked && !r.protectedOnly && !r.role.startsWith('zoo')), c = o => a.filter(r => r.outcome === o).length;
  console.log(`| ${d.level} | ${d.policy} | ${d.tier} | ${a.length} | ${c('turned')} | ${c('cap-timeout') + c('killed-at-cap')} | ${c('killed-while-turning')} | ${c('died-no-turn')} | ${a.filter(r => /^alive|removed/.test(r.outcome)).length} | ${d.outcome} |`);
}
