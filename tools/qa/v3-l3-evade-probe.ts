/** v3 probe: where does the evade-only L3 bot stop (god mode)? */
import { loadL3, followFrustum } from '../sim-runner/l3Bots';
import { LevelThreeBot } from '../../src/debug/bot/LevelThreeBot';
import { emptyInput } from '../../src/input/InputFrame';
const tier = (process.env.TIER ?? 'low') as 'low' | 'high', profile = (process.env.L3_PROFILE ?? 'evade-only') as 'evade-only' | 'complete';
const { world: w, mission: m } = await loadL3(1, tier);
w.combat!.damage.god = true;
const bot = new LevelThreeBot(w, profile, 'auto');
let lastX = -1e9, lastMove = 0;
for (let i = 0; i < Number(process.env.TICKS ?? 36000) && !m.state.l3!.doneAt; i++) {
  followFrustum(w); w.applyInput(m.state.l3!.crossedAt ? emptyInput() : bot.sample(), 'keyboard'); w.update();
  const p = w.entities.get(1)!.transform;
  if (p.x > lastX + 1) { lastX = p.x; lastMove = w.tick; }
  if (i % 3000 === 0) console.log(tier, profile, 'tick', w.tick, 'phase', m.state.l3!.phase, 'x', p.x.toFixed(1), 'z', p.z.toFixed(1), 'furthest', m.state.l3!.furthest?.toFixed(1), 'living', w.infected!.active.filter(e => e.health.current > 0).length);
}
const p = w.entities.get(1)!.transform;
console.log('END', tier, profile, 'tick', w.tick, 'phase', m.state.l3!.phase, 'x', p.x.toFixed(1), 'z', p.z.toFixed(1), 'lastProgressTick', lastMove, 'crossedAt', m.state.l3!.crossedAt);
const near = w.infected!.active.filter(e => e.health.current > 0).map(e => ({ id: e.id, d: Math.hypot(e.transform.x - p.x, e.transform.z - p.z), x: +e.transform.x.toFixed(1), z: +e.transform.z.toFixed(1), y: +e.transform.y.toFixed(2), mode: (e as unknown as { infected?: { l1?: { mode?: string } } }).infected?.l1?.mode })).sort((a, b) => a.d - b.d).slice(0, 10);
console.log('NEAR', JSON.stringify(near));
console.log('PLAYER', JSON.stringify({ x: p.x, y: p.y, z: p.z, yaw: p.yaw }), 'corgi', JSON.stringify([...w.entities.values()].filter(e => e.companion).map(e => ({ x: +e.transform.x.toFixed(1), z: +e.transform.z.toFixed(1) }))));
w.dispose();
