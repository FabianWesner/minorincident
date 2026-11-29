import { readFileSync, existsSync } from 'node:fs';
import { sourceRows } from './accept/report';
for (const r of sourceRows()) {
  if (!/^L[123]-/.test(r.id)) continue;
  const f = `docs/qa/reviews/${r.id}.json`; if (!existsSync(f)) { console.log(r.id, 'NO REVIEW'); continue; }
  const d = JSON.parse(readFileSync(f, 'utf8'));
  console.log(r.id, d.status, d.date, d.clauses.some((c: { clause: string }) => c.clause === r.expected) ? 'clause=expected' : 'clause!=expected');
}
