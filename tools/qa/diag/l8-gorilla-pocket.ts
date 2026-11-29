import { loadLevel } from '../../sim-runner/levels';
const w = await loadLevel('L8', 1808, undefined, 0, { quality: 'high' });
let out = '';
for (let z = -44; z <= -18; z += 1) { out += z.toString().padStart(4) + ' '; for (let x = 46; x <= 76; x += 1) out += w.solids.clear({ x, y: .7, z }, 1.0, 1, false) ? '.' : '#'; out += '\n'; }
console.log('x 46..76'); console.log(out);
process.exit(0);
