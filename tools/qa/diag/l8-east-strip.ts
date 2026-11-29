/** v3 D1 follow-up: solid map of the L8 elephant yard's east side (x 86..124, z 30..86) where perimeter runner #507 paced at x 110.7. */
import { loadLevel } from '../../sim-runner/levels';
const w = await loadLevel('L8', 1, undefined, 0, { quality: 'high' });
let out = '';
for (let z = 86; z >= 30; z -= 2) { out += String(z).padStart(4) + ' '; for (let x = 86; x <= 124; x += 1) out += w.solids.clear({ x, y: .7, z }, .35, -1, false) ? '.' : '#'; out += '\n'; }
console.log('x 86..124 (1 m), z 86..30 (2 m), clear for r .35'); console.log(out);
process.exit(0);
