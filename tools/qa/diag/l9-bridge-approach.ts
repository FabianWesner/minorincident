/** v3 D5: what stands on the L9 bridge approach (x 466..500, |z| <= 14): props, vehicles and static solids, plus a free-cell map for the APC radius. */
import { loadLevel } from '../../sim-runner/levels';
const w = await loadLevel('L9', 1, undefined, 0, { quality: (process.env.TIER ?? 'low') as 'low' | 'high' });
const inBox = (x: number, z: number) => x >= 462 && x <= 500 && Math.abs(z) <= 16;
for (const p of w.props?.items ?? []) { const t = p.body.translation(); if (inBox(t.x, t.z)) console.log('prop', p.id, p.assetId, t.x.toFixed(1), t.z.toFixed(1), 'enabled', p.body.isEnabled()); }
for (const e of w.entities.iterate()) if ((e.vehicle || e.kind === 'prop' || e.interactable) && inBox(e.transform.x, e.transform.z)) console.log('entity', e.id, e.kind, e.archetype, e.transform.x.toFixed(1), e.transform.z.toFixed(1));
let out = '';
for (let z = -14; z <= 14; z += 1) { out += String(z).padStart(4) + ' '; for (let x = 462; x <= 500; x += 1) out += w.solids.clear({ x, y: .9, z }, 1.4, -1, false) ? '.' : '#'; out += '\n'; }
console.log('x 462..500, APC-radius 1.4 clear map'); console.log(out);
process.exit(0);
