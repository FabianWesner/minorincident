import '../../../../../src/levels/install';
import { SimWorld } from '../../../../../src/sim/root/SimWorld';
import { LevelSixBot, type L6Profile } from '../../../../../src/levels/L6/debug/LevelSixBot';
import { followFrustum } from '../L3/runner';
export function runL6(world: SimWorld, profile: L6Profile = 'complete', maxSeconds = 600, cameraZoom = 1) {
  const bot = new LevelSixBot(world, profile),
    timeline: { type: string; t: number }[] = [],
    start = world.tick;
  let peak = 0;
  const off = world.events.on('sim.tick', () => {
    peak = Math.max(peak, world.systems.infected!.population.living);
  });
  for (const type of ['l6.breach1', 'l6.breach2', 'l6.abandon', 'l6.exit', 'l6.straggler', 'l6.rejoined', 'l6.gate-closed'] as const)
    world.events.on(type, e => timeline.push({ type: e.type, t: (e.tick - start) / 60 }));
  for (let i = 0; i < maxSeconds * 60 && !bot.finished; i++) {
    followFrustum(world, cameraZoom);
    world.applyInput(bot.sample(), 'keyboard');
    world.update();
  }
  off();
  world.clearInput();
  const m = world.systems.missions!,
    s = m.state.l6!;
  return {
    outcome: m.state.phase === 'result' ? 'complete' : 'timeout',
    seed: world.seed,
    profile,
    simSeconds: m.state.stats.time,
    deaths: m.state.stats.deaths,
    rescued: m.state.result?.rescued ?? s.survivors.filter(r => r.status === 'out').length,
    total: s.survivors.length,
    peak,
    timeline,
    fates: s.survivors.map(r => ({ key: r.key, status: r.status, straggler: r.straggler, rejoined: r.rejoined })),
    spawnLog: s.spawnLog,
    player: world.entities.get(1)!.transform,
    leader: [s.leaderX, s.leaderZ],
  };
}
