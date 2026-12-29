/**
 * Browser tier parity: the level's complete bot in the real browser game on HIGH and LOW with the SAME camera zoom and
 * viewport, stepped (`__SS__.step`) so presentation frame timing cannot matter, with a full sim-state digest every chunk.
 * PO 11-30: LOW and HIGH differ only in rendering. The sim reads the follow camera (spawn frustum, aim assist, ally fire),
 * so zoom and viewport are gameplay inputs; tiers are only comparable with both fixed (g-l3-tiers, 12-15).
 *
 *   npx tsx tools/qa/tier-parity-browser.ts --level L3 --seed 1 --zoom 1 --out test-results/tier-parity/L3.json
 *   extra cases: --cases high:1,low:1,low:0.6667  (tier:zoom[:width:height]); exit 1 when equal-camera tiers diverge.
 * Remote (software WebGL2, no Mac GPU): sh tools/remote/run.sh "$PWD" --pull test-results/tier-parity --env SCENE_SERVER=preview
 *   -- sh -c 'npm run build:qa && npx tsx tools/qa/tier-parity-browser.ts --level L3'
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { SceneSession, stopServer } from '../scenelab/session';

const { values } = parseArgs({
  options: {
    level: { type: 'string', default: 'L3' },
    seed: { type: 'string', default: '1' },
    zoom: { type: 'string', default: '1' },
    cases: { type: 'string' },
    chunk: { type: 'string', default: '1200' },
    'max-ticks': { type: 'string', default: '30000' },
    out: { type: 'string' },
  },
});
interface Case {
  tier: 'high' | 'low';
  zoom: number;
  viewport: { width: number; height: number };
}
interface Row {
  tick: number;
  hash: string;
  phase: string | undefined;
  player: number[];
  camera: number[];
}
const level = values.level!,
  seed = Number(values.seed),
  chunk = Number(values.chunk),
  maxTicks = Number(values['max-ticks']);
const cases: Case[] = (values.cases ?? `high:${values.zoom},low:${values.zoom}`).split(',').map(text => {
  const [tier, zoom, width, height] = text.split(':');
  if (tier !== 'high' && tier !== 'low') throw new RangeError(`bad tier in ${text}`);
  return { tier, zoom: Number(zoom ?? 1), viewport: { width: Number(width ?? 1280), height: Number(height ?? 720) } };
});
const out = values.out ?? `test-results/tier-parity/${level}-s${seed}.json`;

/** First chunk where two runs differ (null = identical over the shorter run). */
function firstDivergence(a: readonly Row[], b: readonly Row[]): Row | null {
  const other = new Map(b.map(row => [row.tick, row.hash]));
  return a.find(row => other.has(row.tick) && other.get(row.tick) !== row.hash) ?? null;
}

async function run(c: Case) {
  const session = new SceneSession({ backend: 'webgl2', tier: c.tier, seed, viewport: c.viewport });
  const started = Date.now();
  try {
    await session.open();
    await session.page.evaluate(
      async ({ level, seed, zoom }) => {
        const api = window.__SS__!,
          game = window.__SCENE__!.game;
        await api.loadLevel(level, { seed });
        api.missions.begin();
        api.pause();
        const rig = game.view.view;
        rig.zoom(Math.log(zoom / rig.getState().targetZoom), true);
        api.bot.start('complete');
        const world = game.world,
          driver = game.driver!,
          sample = driver.sample.bind(driver);
        const probe = { deaths: [] as { tick: number; x: number; z: number }[], wasDead: false };
        (window as unknown as { __tierParity: typeof probe }).__tierParity = probe;
        // Press Retry before the tick like the native HeadlessGame.bot, and record each death.
        driver.sample = () => {
          if (world.systems.missions?.state.phase === 'retry') world.systems.missions.restore();
          const player = world.entities.get(1)!,
            dead = player.survivor?.diedAt != null;
          if (dead && !probe.wasDead) probe.deaths.push({ tick: world.tick, x: player.transform.x, z: player.transform.z });
          probe.wasDead = dead;
          return sample();
        };
      },
      { level, seed, zoom: c.zoom },
    );
    const rows: Row[] = [];
    for (;;) {
      const row = await session.page.evaluate(async chunk => {
        const api = window.__SS__!,
          game = window.__SCENE__!.game,
          world = game.world;
        await api.step(chunk);
        const text = JSON.stringify(world.getState());
        let hash = 0x811c9dc5;
        for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
        const p = world.entities.get(1)!.transform,
          sim = game.view.view.simCamera;
        return {
          tick: world.tick,
          hash: hash.toString(16),
          phase: world.systems.missions?.state.phase,
          player: [p.x, p.z].map(v => +v.toFixed(3)),
          camera: [sim.position.x, sim.position.y, sim.position.z, sim.fov, sim.aspect].map(v => +v.toFixed(4)),
          quality: api.getState().render.quality,
        };
      }, chunk);
      if (row.quality !== c.tier) throw new Error(`asked for ${c.tier}, game runs ${row.quality}`);
      rows.push(row);
      if (row.phase === 'progression' || row.phase === 'result' || row.tick >= maxTicks) break;
    }
    const probe = await session.page.evaluate(() => (window as unknown as { __tierParity: { deaths: unknown[] } }).__tierParity);
    return { ...c, rows, deaths: probe.deaths, end: rows.at(-1)!, wallSeconds: (Date.now() - started) / 1000, errors: session.errors.slice(0, 5) };
  } finally {
    await session.close();
  }
}

const results: Awaited<ReturnType<typeof run>>[] = [];
let diverged = false;
try {
  mkdirSync(dirname(out), { recursive: true });
  for (const c of cases) {
    const result = await run(c);
    results.push(result);
    console.log(
      `${level} s${seed} ${c.tier} zoom ${c.zoom} ${c.viewport.width}x${c.viewport.height}: ${result.end.phase} at ${result.end.tick}, deaths ${result.deaths.length}, ${result.wallSeconds.toFixed(0)} s`,
    );
    writeFileSync(out, JSON.stringify({ level, seed, chunk, results }, null, 1));
  }
  for (let i = 0; i < results.length; i++)
    for (let j = i + 1; j < results.length; j++) {
      const a = results[i],
        b = results[j],
        sameCamera = a.zoom === b.zoom && a.viewport.width === b.viewport.width && a.viewport.height === b.viewport.height;
      const first = firstDivergence(a.rows, b.rows);
      console.log(
        `${a.tier}@${a.zoom} vs ${b.tier}@${b.zoom}: ${first ? `diverge by tick ${first.tick}` : 'identical'}${sameCamera ? ' (same camera)' : ''}`,
      );
      if (sameCamera && a.tier !== b.tier && first) diverged = true;
    }
} finally {
  stopServer();
}
process.exit(diverged ? 1 : 0);
