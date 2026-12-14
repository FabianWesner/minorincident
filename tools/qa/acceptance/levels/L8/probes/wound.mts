const R = process.cwd();
const { runLevel } = await import(`${R}/tools/sim-runner/levels.ts`);
const { startCampaign } = await import(`${R}/src/sim/progression/Campaign.ts`);
const { l8Of } = await import(`${R}/src/levels/L8/access.ts`);
const { LevelRunStopped } = await import(`${R}/tools/sim-runner/load.ts`);
let stop = false;
const hp = (w: any) => { const el = l8Of(w.systems.missions)?.state.arenas.find((a: any) => a.id === 'elephant'); return (el?.ids ?? []).map((id: number) => `${id}:${w.entities.get(id)?.health.current?.toFixed(0)}/${w.entities.get(id)?.health.max}`).join(' '); };
try {
await runLevel('L8', 'complete', 1, 560, 'auto', startCampaign('L8', 1), undefined, 0, {
  quality: 'low',
  stopWhen: () => stop,
  beforeBegin(world: any) {
    const m = world.systems.missions;
    const orig = m.restore.bind(m);
    m.restore = (id: any, resume: any) => {
      console.log(world.tick, 'RESTORE', id, resume, 'cp', m.state.checkpoint, 'E before', hp(world), 'retain', JSON.stringify([...(m.controller?.retainOnRetry?.(id ?? m.state.checkpoint) ?? new Map())]));
      orig(id, resume);
      console.log(world.tick, 'after restore E', hp(world));
    };
    world.events.on('sim.tick', () => {
      if (world.tick % 30 === 0 && world.tick > 24000) {
        const e = hp(world); if (world.tick % 600 === 0) console.log(world.tick, 'E', e, 'cp', m.state.checkpoint, 'php', world.entities.get(1).health.current.toFixed(0));
      }
    });
    for (const t of ['player.respawned', 'player.died', 'checkpoint.reached', 'checkpoint.restored', 'mission.checkpoint']) world.events.on(t, (ev: any) => { if (world.tick > 24000) console.log(world.tick, 'EV', t, JSON.stringify(ev).slice(0, 160), 'E', hp(world)); });
  },
});
} catch (e) { if (!(e instanceof LevelRunStopped)) throw e; }
