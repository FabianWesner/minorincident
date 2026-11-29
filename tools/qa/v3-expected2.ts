import { sourceRows } from './accept/report';
import { writeFileSync } from 'node:fs';
const want = process.argv.slice(3), out: Record<string, string> = {};
for (const r of sourceRows()) if (want.includes(r.id)) out[r.id] = r.expected;
writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
