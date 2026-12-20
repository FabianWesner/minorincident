/** Replay a pursuit around a solid bench. Measure the rendered heel/toe points against its live nav hull. */
import { SceneSession, stopServer } from '../../scenelab/session';

const session = new SceneSession({ tier: 'high', backend: 'webgl2', seed: 1 });
try {
  await session.open();
  for (const [label, x, z] of [
    ['across', 1, 0],
    ['along', -0.8, 1.5],
  ] as const) {
    await session.load({
      name: 'Bench ' + label,
      ground: 'sidewalk',
      time: 'midday',
      dof: false,
      props: [{ id: 'seat', asset: 'prop.bench', at: [0, 0] }],
      actors: [
        { kind: 'courier', id: 'courier', at: [x, z], god: true },
        { kind: 'infected', id: 'walker', at: [-0.8, -1.7], yaw: -75, state: 'chase' },
      ],
      camera: { mode: 'close', radius: 6, target: [0, 0.65, 0], azimuth: 55 },
    });
    await session.ready();
    const result = await session.page.evaluate(async () => {
      const lab = window.__SCENE__!,
        game = lab.game,
        world = game.world;
      const e = world.requireInfected().active[0],
        b = e.infected!;
      if (b.human) Object.assign(b.human, { mode: 'chase', targetId: 1, pauseUntil: 0, looking: false });
      const props = world.systems.props!,
        bench = props.items.find(p => p.assetId === 'prop.bench')!;
      const start = bench.pose.p.slice();
      let root = Infinity,
        foot = Infinity,
        closestTick = 0,
        samples = 0,
        strikes = 0;
      for (let i = 0; i < 180; i++) {
        await lab.step(1);
        const wall = props.navWalls.get(bench.entityId);
        if (!wall) throw new Error('Bench did not enter navigation');
        const figure = game.view
          .diagnostics()
          .figures()
          .find(f => f.id === e.id && f.drawn);
        for (const [j, [x, , z]] of [[e.transform.x, 0, e.transform.z], ...(figure?.soles ?? [])].entries()) {
          const u = Math.abs(x - wall.x) - wall.halfX,
            v = Math.abs(z - wall.z) - wall.halfZ;
          const gap = Math.hypot(Math.max(0, u), Math.max(0, v)) + Math.min(Math.max(u, v), 0);
          if (!j) {
            root = Math.min(root, gap - e.combat!.radius);
            continue;
          }
          samples++;
          if (gap < foot) {
            foot = gap;
            closestTick = world.tick;
          }
        }
        if (b.state === 'attack') strikes++;
      }
      return { samples, root, foot, closestTick, strikes, start, end: bench.pose.p };
    });
    console.log(label, JSON.stringify(result));
    await session.screenshot('test-results/astra/bench-' + label + '.png');
    if (!result.samples || result.root < -0.01 || result.foot < 0) process.exitCode = 1;
  }
  if (session.errors.length) throw new Error(session.errors.join('\n'));
} finally {
  await session.close();
  stopServer();
}
