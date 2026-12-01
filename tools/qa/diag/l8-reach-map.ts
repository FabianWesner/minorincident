/* eslint-disable @typescript-eslint/no-explicit-any -- c1-l8 diagnostic, not shipped */
/** c1-l8: run the accept complete policy to given ticks and draw the infected nav grid (body-clear cells) with the courier (green),
 * infected (red = no bounded path, orange = bounded path), route zones and gates. Usage: tier out-prefix tick... */
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { runLevel } from '../../sim-runner/levels';
import { preset } from '../../../src/sim/progression/Campaign';
import { PathProbe } from '../threat/observer';
import { l8Route, l8GateClosed } from '../../../src/levels/L8/data/bosses';
const tier = process.argv[2] as 'low' | 'high', prefix = process.argv[3]!, ticks = process.argv.slice(4).map(Number);
const campaign = preset('L8-default'); campaign.settings.quality = tier;
const X0 = -120, X1 = 125, Z0 = -95, Z1 = 95, S = 4, W = (X1 - X0) * S, H = (Z1 - Z0) * S;
function png(path: string, px: Buffer) {
  const raw = Buffer.alloc((W * 3 + 1) * H); for (let y = 0; y < H; y++) px.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
  const crc = (b: Buffer) => { let c = ~0; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
  const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
const pending = [...ticks];
await runLevel('L8', 'complete', 1, undefined, 'auto', campaign, undefined, 0, {
  quality: tier,
  stopWhen: () => !pending.length,
  onTick: (w: any) => {
    if (w.tick !== pending[0]) return;
    pending.shift();
    const player = w.entities.get(1).transform, native = w.infected.navigation, grid = native.grid(player), probe = new PathProbe();
    const px = Buffer.alloc(W * H * 3);
    const set = (x: number, y: number, c: number[]) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 3; px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; };
    const reach = grid.reachableFrom(grid.nearestCell(player.x, player.z));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const wx = X0 + (x + .5) / S, wz = Z0 + (y + .5) / S, c = grid.cell(wx, wz);
      set(x, y, !grid.clear(wx, wz, .35) ? [55, 55, 65] : c >= 0 && reach[c] ? [225, 225, 215] : c >= 0 && !grid.blocked[c] ? [240, 200, 90] : [150, 150, 160]);
    }
    const dot = (p: { x: number; z: number }, c: number[], r = 3) => { const cx = Math.round((p.x - X0) * S), cy = Math.round((p.z - Z0) * S); for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) set(cx + a, cy + b, c); };
    const rect = (r: any, c: number[]) => { for (let x = r.x0; x <= r.x1; x += .25) { dot({ x, z: r.z0 }, c, 0); dot({ x, z: r.z1 }, c, 0); } for (let z = r.z0; z <= r.z1; z += .25) { dot({ x: r.x0, z }, c, 0); dot({ x: r.x1, z }, c, 0); } };
    const zoo = w.missions.l8, ctx = { arenas: zoo.state.arenas, sealed: !!zoo.state.sealedAt };
    for (const s of l8Route) {
      rect(s.zone, [40, 120, 220]);
      for (const side of ['entry', 'exit'] as const) { const g = s[side]; if (g) rect({ x0: g.x - g.halfX, z0: g.z - g.halfZ, x1: g.x + g.halfX, z1: g.z + g.halfZ }, l8GateClosed(`${s.id}.${side}`, ctx) ? [200, 0, 200] : [0, 200, 0]); }
    }
    const rows: string[] = [];
    for (const e of w.infected.active) {
      if (e.health.current <= 0 || e.hidden) continue;
      const d = Math.hypot(e.transform.x - player.x, e.transform.z - player.z);
      const ok = probe.query(native.grid(e.transform), e, player, 2.5), len = probe.distance(native.grid(e.transform), e, player);
      dot(e.transform, d > 30 ? [150, 150, 150] : ok ? [255, 150, 0] : [230, 0, 0], 2);
      if (d <= 30 && !ok) rows.push(`${e.id} ${e.archetype} (${e.transform.x.toFixed(1)},${e.transform.z.toFixed(1)}) d=${d.toFixed(1)} path=${Number.isFinite(len) ? len.toFixed(1) : 'none'} ratio=${Number.isFinite(len) ? (len / d).toFixed(2) : '-'} state=${e.infected.state}`);
    }
    dot(player, [0, 200, 0], 4);
    png(`${prefix}-${w.tick}.png`, px);
    console.log(`tick ${w.tick} player (${player.x.toFixed(1)},${player.z.toFixed(1)}) arenas ${zoo.state.arenas.map((a: any) => a.id[0] + a.phase).join('')}`);
    for (const r of rows) console.log('  ', r);
  },
} as any);
process.exit(0);
