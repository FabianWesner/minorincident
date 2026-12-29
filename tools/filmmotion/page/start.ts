// The playground on this Mac: node --import tsx tools/filmmotion/page/start.ts [port]
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '../../filmlab/serve';

const s = await serve(Number(process.argv[2] ?? 4420), dirname(fileURLToPath(import.meta.url)));
console.warn(`${s.origin}/   (?figure=heroine|resident|zombie|alpha  &opponent=zombie|alpha|resident  &rig=day|night|studio  &backend=webgl  &ratio=1)`);
