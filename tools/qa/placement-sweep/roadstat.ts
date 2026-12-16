import { readFileSync } from 'node:fs';
import { sections, serviceYards } from '../../../src/levels/L10/views/roadPrint';
import { roadRibbon } from '../../../src/levels/L10/views/roadJoins';
const l = JSON.parse(readFileSync('public/assets/layouts/D-CURE.layout.json','utf8'));
const s = sections(l);
console.log('spans', s.length);
for (const w of [0,1.65]) { const r = roadRibbon(s, 0, w, 36); console.log(w,'verts',r.pos.length/3,'tris',r.tris.length/3, r.pos.some(Number.isNaN)); }
import { roadJoins } from '../../../src/levels/L10/views/roadJoins';
const j = roadJoins(s); const c: Record<string,number>={}; for (const n of j) c[n.kind]=(c[n.kind]??0)+1; console.log(c);
for (const n of j) if (n.kind==='junction'||n.kind==='bend') console.log(n.kind,n.at,n.arms,n.r.toFixed(2));
