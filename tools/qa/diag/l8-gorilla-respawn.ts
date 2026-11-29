/** c8-D1 repro: courier dies in the gorilla arena, respawns on the entry ring and waits; where does the gorilla go? */
import { loadLevel } from '../../sim-runner/levels';
const tier = (process.env.TIER ?? 'high') as 'low' | 'high';
const w = await loadLevel('L8', 1808, undefined, 0, { quality: tier }), zoo = w.missions!.l8!, m = w.missions!, p = w.entities.get(1)!;
for (const other of zoo.state.arenas) if (other.id !== 'gorilla') other.phase = 3;
const arena = zoo.state.arenas.find(a => a.id === 'gorilla')!, e = w.entities.get(arena.ids[0])!;
w.npcs!.civilians.outbreak!.infect(e, 1);
for (let n = 0; n < 600 && (!e.infected || e.infectionRise); n++) w.update();
m.state.states.breached = true; m.state.states['hale-keys'] = true; zoo.state.breachedAt = w.tick - 3000; zoo.state.nextWave = Number.MAX_SAFE_INTEGER;
w.solids.relocate(p, { x: 60, z: -28, y: .7 }, 'qa.arena.control-entry', 2); w.update();
console.log('engaged', arena.phase, m.state.checkpoint, e.infected?.arenaBoss?.engaged, p.transform.x, p.transform.z, e.transform.x, e.transform.z);
const d0 = m.state.stats.deaths;
if (process.env.DIE !== '0') {
  w.combat!.damage.apply({ sourceId: e.id, targetId: 1, attackId: w.infected!.arenaAttackId(), actionId: 'infected.gorilla.pound', origin: e.transform, direction: { x: 1, z: 0 }, base: 100000, multiplier: 1, type: 'status', knockback: 0, stagger: 0 });
  for (let n = 0; n < 900 && (m.state.stats.deaths === d0 || p.health.current <= 0); n++) w.update();
}
const g = () => w.entities.get(zoo.state.arenas.find(a => a.id === 'gorilla')!.ids[0])!;
console.log('respawned deaths', m.state.stats.deaths - d0, 'player', p.transform.x.toFixed(1), p.transform.z.toFixed(1));
w.solids.relocate(p, { x: 59.9, y: .7, z: -32.1 }, 'qa.ring', 1);
const N = Number(process.env.TICKS ?? 3600);
let far = 0, maxFar = 0, still = 0, maxStill = 0, last = { x: 0, z: 0 };
for (let n = 0; n < N; n++) {
  w.combat!.damage.god = true; w.update();
  { const b = g(), d = Math.hypot(b.transform.x - p.transform.x, b.transform.z - p.transform.z); far = d > 6 ? far + 1 : 0; maxFar = Math.max(maxFar, far); still = Math.hypot(b.transform.x - last.x, b.transform.z - last.z) < .02 && !b.infected!.specialAttack ? still + 1 : 0; maxStill = Math.max(maxStill, still); last = { x: b.transform.x, z: b.transform.z }; if (far > 0 && far % 300 === 0) { const i = b.infected!, B = i.arenaBoss!; { const dx = p.transform.x - b.transform.x, dz = p.transform.z - b.transform.z, d = Math.hypot(dx, dz); console.log('DBG r', b.combat!.radius, 'clear', w.solids.clear({ x: b.transform.x, y: .7, z: b.transform.z }, b.combat!.radius, b.id, false), 'sweep', w.solids.sweep(b, { x: dx / d, z: dz / d }, 4, b.combat!.radius, false, false).toFixed(2), 'y', b.transform.y, 'perched', b.infected!.perched); } console.log('FAR', n, far / 60, 'g', b.transform.x.toFixed(1), b.transform.z.toFixed(1), 'appr', B.approach, 'sp', i.specialAttack?.move, 'path', i.path.length, 'goal', i.goal, 'ready', B.readyAt - w.tick, 'cycle', arena.cycle, 'nextAt', arena.nextAt - w.tick, 'barr', B.barrage, 'scav', B.scavengeId, 'smash', B.smashId, 'cover', !!B.cover, 'prog', !!B.approachProgress, 'stun', b.combat?.staggerUntil, 'exp', B.exposedUntil - w.tick, 'trav', !!B.traversal, 'roof', B.roof, 'ledge', B.ledgeThrow); } }
  if (n % 120 === 0 && process.env.VERBOSE) { const b = g(), i = b.infected!; console.log(n, 'g', b.transform.x.toFixed(1), b.transform.z.toFixed(1), 'hp', b.health.current | 0, 'ph', arena.phase, 'ready', i.arenaBoss!.readyAt - w.tick, 'appr', i.arenaBoss!.approach, 'sp', i.specialAttack?.move, 'path', i.path.length, 'goal', i.goal, 'dist', Math.hypot(b.transform.x - p.transform.x, b.transform.z - p.transform.z).toFixed(1), 'eng', i.arenaBoss!.engaged, 'cov', !!i.arenaBoss!.cover, 'hunt', !!i.arenaBoss!.hunt, 'barr', i.arenaBoss!.barrage, 'scav', i.arenaBoss!.scavengeId); }
}
console.log('maxFarSeconds', (maxFar / 60).toFixed(1), 'maxStillSeconds', (maxStill / 60).toFixed(1), 'hp', g().health.current | 0);
process.exit(0);
