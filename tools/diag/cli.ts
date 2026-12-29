/**
 * Level diagnostics CLI: one entry point for the headless probes that used to live as per-level clones
 * (tools/l2..l5 probe/map/at/where/trace, tools/qa/diag/l8-route-map.ts, tools/qa/diag/l10-actor-trace.ts).
 * Every command loads the level through the shared sim runner (tools/sim-runner/levels.ts), so it sees exactly the
 * world the native QA runs see. Level-specific drawing lives in ./overlays.ts.
 *
 * Usage: npm run diag -- <command> --level LN [options]
 *   probe  [--seed 1] [--seconds 90] [--tier low|high] [--every 10]  idle run: mission events, phase, population
 *   map    [--step 2] [--bounds x0,x1,z0,z1] [--png out.png]          walkability flood from the player start
 *   at     --x X --z Z [--margin 0.9]                                 static colliders near a point
 *   bot    [--policy complete|typical|newbie] [--seed 1] [--seconds N] [--tier low|high]  one bot run, compact report
 *   actor  --id N --from T --to T [--policy complete] [--tier low|high] per-tick trace of one infected actor
 */
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { isLevelId, parseLevelId } from '../../src/sim/level/levelRegistry';
import { NavGrid } from '../../src/sim/nav/NavGrid';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { runLevel, type CompletionPolicy } from '../sim-runner/levels';
import { LevelRunStopped, loadLevel } from '../sim-runner/load';
import { overlays, type Canvas } from './overlays';

const [command, ...rest] = process.argv.slice(2);
const option = (name: string, fallback?: string): string | undefined => {
  const i = rest.indexOf(`--${name}`);
  return i < 0 ? fallback : rest[i + 1];
};
const num = (name: string, fallback?: number): number => {
  const value = Number(option(name, fallback === undefined ? undefined : String(fallback)));
  if (!Number.isFinite(value)) throw new Error(`--${name} must be a number`);
  return value;
};
const rawLevel = option('level');
if (!command || !isLevelId(rawLevel)) {
  console.error('Usage: npm run diag -- <probe|map|at|bot|actor> --level L1..L10 [options] (see tools/diag/cli.ts)');
  process.exit(2);
}
const level = parseLevelId(rawLevel);
const tier = option('tier') as 'low' | 'high' | undefined;
const seed = num('seed', 1);
const f1 = (v: number) => v.toFixed(1);

function missionPhase(world: SimWorld): string | undefined {
  const state = world.systems.missions?.state as unknown as Record<string, { phase?: string } | undefined> | undefined;
  return state?.[level!.toLowerCase()]?.phase;
}

function population(world: SimWorld): string {
  const player = world.entities.get(1)!;
  let humans = 0,
    hidden = 0,
    corpses = 0;
  for (const e of world.entities.iterate())
    if (e.civilian) {
      if (e.civilian.state === 'finished') corpses++;
      else if (e.hidden) hidden++;
      else humans++;
    }
  const ai = world.systems.infected!;
  return `player (${f1(player.transform.x)},${f1(player.transform.z)}) hp=${player.health.current.toFixed(0)} infected=${ai.population.living}/${ai.active.length} humans=${humans} hidden=${hidden} corpses=${corpses}`;
}

async function probe(): Promise<void> {
  const seconds = num('seconds', 90),
    every = num('every', 10);
  const started = performance.now();
  const world = await loadLevel(level!, seed, undefined, 0, tier ? { quality: tier } : undefined);
  console.log('load ms', Math.round(performance.now() - started), 'warnings', world.systems.districts!.warnings.length);
  const prefix = `${level!.toLowerCase()}.`;
  const shown = (type: string) =>
    type.startsWith(prefix) || type.startsWith('objective.') || type.startsWith('checkpoint.') || type === 'player.died';
  let seen = -1;
  const t1 = performance.now();
  for (let i = 0; i < seconds * 60; i++) {
    world.update();
    if (i % (every * 60) !== 0 && i !== seconds * 60 - 1) continue;
    for (const e of world.events.events(seen)) if (shown(e.type)) console.log(f1(e.tick / 60), JSON.stringify(e));
    seen = world.tick;
    console.log(`t=${(i / 60).toFixed(0)} phase=${missionPhase(world) ?? '-'} ${population(world)}`);
  }
  console.log('sim ms per s', ((performance.now() - t1) / seconds).toFixed(1));
  world.dispose();
}

function writePng(path: string, width: number, height: number, rgb: Buffer): void {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) rgb.copy(raw, y * (width * 3 + 1) + 1, y * width * 3, (y + 1) * width * 3);
  const crc = (b: Buffer) => {
    let c = ~0;
    for (const v of b) {
      c ^= v;
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
    return ~c >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4),
      body = Buffer.concat([Buffer.from(type), data]),
      sum = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  writeFileSync(path, Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

async function map(): Promise<void> {
  const world = await loadLevel(level!, seed);
  const dw = world.systems.districts!,
    nav = dw.nav,
    reached = nav.flood(dw.playerStart);
  const [x0, x1, z0, z1] = (option('bounds') ?? `${nav.min[0]},${nav.max[0]},${nav.min[1]},${nav.max[1]}`).split(',').map(Number);
  const anchors = dw.districts.flatMap(d =>
    Object.entries(d.layout.anchors).map(([name, a]) => ({ name, x: a.position[0] + d.origin[0], z: a.position[2] + d.origin[1] })),
  );
  const reachable = (x: number, z: number) => {
    const i = nav.index(x, z);
    return i >= 0 && reached[i] === 1;
  };
  const png = option('png');
  if (png) {
    const scale = num('scale', 4),
      width = Math.ceil(x1 - x0) * scale,
      height = Math.ceil(z1 - z0) * scale,
      rgb = Buffer.alloc(width * height * 3);
    const canvas: Canvas = {
      set(x, y, c) {
        if (x < 0 || y < 0 || x >= width || y >= height) return;
        rgb.set(c, (y * width + x) * 3);
      },
      toPx: (x, z) => [Math.round((x - x0) * scale), Math.round((z - z0) * scale)],
      line(a, b, c, w = 2) {
        const [ax, ay] = canvas.toPx(a.x, a.z),
          [bx, by] = canvas.toPx(b.x, b.z),
          n = Math.max(Math.abs(bx - ax), Math.abs(by - ay), 1);
        for (let i = 0; i <= n; i++) {
          const x = Math.round(ax + ((bx - ax) * i) / n),
            y = Math.round(ay + ((by - ay) * i) / n);
          for (let dx = -w; dx <= w; dx++) for (let dy = -w; dy <= w; dy++) canvas.set(x + dx, y + dy, c);
        }
      },
    };
    for (let z = z0; z < z1; z++)
      for (let x = x0; x < x1; x++) {
        const i = nav.index(x + 0.5, z + 0.5);
        const color = i < 0 ? [0, 0, 0] : !nav.cells[i] ? [60, 60, 70] : reached[i] ? [225, 225, 215] : [200, 150, 150];
        for (let a = 0; a < scale; a++) for (let b = 0; b < scale; b++) canvas.set((x - x0) * scale + a, (z - z0) * scale + b, color);
      }
    const notes = overlays[level!]?.(canvas) ?? [];
    writePng(png, width, height, rgb);
    for (const note of notes) console.log(note);
    console.log(`wrote ${png} (${width}x${height}); light = reachable, red = walkable island, dark = blocked`);
  } else {
    const step = num('step', 2),
      lines = [`x from ${x0} step ${step}; '.' reachable, 'o' island, '#' blocked, 'S' start, 'A' anchor`];
    const inCell = (px: number, pz: number, x: number, z: number) => px >= x && px < x + step && pz >= z && pz < z + step;
    for (let z = z0; z < z1; z += step) {
      let line = '';
      for (let x = x0; x < x1; x += step) {
        const i = nav.index(x + step / 2, z + step / 2);
        line += inCell(dw.playerStart[0], dw.playerStart[1], x, z)
          ? 'S'
          : anchors.some(a => inCell(a.x, a.z, x, z))
            ? 'A'
            : i < 0
              ? ' '
              : !nav.cells[i]
                ? '#'
                : reached[i]
                  ? '.'
                  : 'o';
      }
      lines.push(`${String(z).padStart(5)} ${line}`);
    }
    console.log(lines.join('\n'));
  }
  for (const a of anchors) console.log(a.name.padEnd(28), f1(a.x), f1(a.z), reachable(a.x, a.z) ? 'reachable' : 'NOT reachable');
  world.dispose();
}

async function at(): Promise<void> {
  const x = num('x'),
    z = num('z'),
    m = num('margin', 0.9);
  const world = await loadLevel(level!, seed);
  for (const d of world.systems.districts!.districts)
    for (const c of d.decay.colliders) {
      if (c.walkable) continue;
      const min = [c.aabb.min[0] + d.origin[0], c.aabb.min[2] + d.origin[1]],
        max = [c.aabb.max[0] + d.origin[0], c.aabb.max[2] + d.origin[1]];
      if (x >= min[0] - m && x <= max[0] + m && z >= min[1] - m && z <= max[1] + m)
        console.log(
          c.id,
          'x',
          min[0].toFixed(2),
          max[0].toFixed(2),
          'z',
          min[1].toFixed(2),
          max[1].toFixed(2),
          'h',
          c.aabb.max[1].toFixed(2),
        );
    }
  world.dispose();
}

async function bot(): Promise<void> {
  const policy = (option('policy') ?? 'complete') as CompletionPolicy;
  const seconds = option('seconds') === undefined ? undefined : num('seconds');
  const started = performance.now();
  const report = await runLevel(level!, policy, seed, seconds, 'auto', undefined, undefined, 0, tier ? { quality: tier } : undefined);
  console.log(JSON.stringify({ ...report, collision: undefined, wallS: f1((performance.now() - started) / 1000) }, null, 1));
}

async function actor(): Promise<void> {
  const id = num('id'),
    from = num('from'),
    to = num('to');
  const policy = (option('policy') ?? 'complete') as CompletionPolicy;
  let tick = 0;
  const pathCalls: { from: number; to: number; expansions: number; found: boolean }[] = [];
  const proto = NavGrid.prototype as unknown as { path: (...args: unknown[]) => unknown };
  const original = proto.path;
  proto.path = function (this: { expansions: number }, ...args: unknown[]) {
    const found = original.apply(this, args);
    if (tick >= from && tick <= to)
      pathCalls.push({ from: args[0] as number, to: args[1] as number, expansions: this.expansions, found: !!found });
    return found;
  };
  const run = runLevel(level!, policy, seed, undefined, 'auto', undefined, undefined, 0, {
    ...(tier ? { quality: tier } : {}),
    stopWhen: world => world.tick > to,
    onTick: world => {
      tick = world.tick;
      if (tick < from || tick > to) return;
      const e = world.entities.get(id);
      if (!e?.infected) return;
      const player = world.entities.get(1)!.transform;
      console.log(
        JSON.stringify({
          tick,
          state: e.infected.state,
          at: [e.transform.x.toFixed(2), e.transform.z.toFixed(2)],
          toPlayer: Math.hypot(e.transform.x - player.x, e.transform.z - player.z).toFixed(1),
          path: e.infected.path.length,
          goal: e.infected.goal,
          heard: e.infected.heardTargetId,
          active: world.systems.infected!.active.length,
          pathCalls: pathCalls.splice(0),
        }),
      );
    },
  });
  await run.catch(error => {
    if (!(error instanceof LevelRunStopped)) throw error;
  });
}

const commands: Record<string, () => Promise<void>> = { probe, map, at, bot, actor };
if (!commands[command]) {
  console.error(`Unknown command ${command}; expected ${Object.keys(commands).join(', ')}`);
  process.exit(2);
}
await commands[command]();
process.exit(0);
