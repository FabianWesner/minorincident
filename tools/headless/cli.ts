/**
 * `npm run play:headless -- <mode> [options]` — the render-free game for agents and scripts. See tools/headless/README.md.
 *
 *   repl   (default) typed commands, readable observations (add --json for raw JSON)
 *   stdio  one JSON request (or typed command) per stdin line, one JSON response per stdout line
 *   serve  HTTP: POST / with a JSON request, JSON response (--port, default 8787, binds 127.0.0.1)
 *   run    scripted, as fast as the CPU allows: --policy bot | path/to/policy.ts, or --script file (commands, one per line)
 */
import { createInterface } from 'node:readline';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { levelIds, isAfter, isAtOrAfter, isLevelId, type LevelId } from '../../src/sim/level/level';
import { HeadlessGame } from './session';
import { handle, type Request, type Response } from './protocol';
import { formatObservation, parseCommand, textHelp } from './text';
import type { Observation } from './observation';
import { runPolicy, type PolicyModule, type RunSummary } from './run';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    level: { type: 'string' },
    levels: { type: 'string' },
    seed: { type: 'string', default: '1' },
    checkpoint: { type: 'string' },
    save: { type: 'string' },
    character: { type: 'string' },
    difficulty: { type: 'string' },
    gear: { type: 'string' },
    policy: { type: 'string' },
    'bot-policy': { type: 'string', default: 'complete' },
    script: { type: 'string' },
    'max-seconds': { type: 'string' },
    out: { type: 'string' },
    port: { type: 'string', default: '8787' },
    json: { type: 'boolean', default: false },
    verbose: { type: 'boolean', default: false },
    'no-frustum': { type: 'boolean', default: false },
    zoom: { type: 'string' },
    campaign: { type: 'boolean', default: false },
    jobs: { type: 'string', default: '1' },
  },
});
const mode = positionals[0] ?? (process.stdin.isTTY ? 'repl' : 'stdio');

function configure(game: HeadlessGame): void {
  game.frustum = !values['no-frustum'];
  if (values.zoom) game.zoom = Number(values.zoom);
}
function loadRequest(level: string): Request {
  return {
    cmd: 'load',
    level,
    seed: Number(values.seed),
    ...(values.checkpoint ? { checkpoint: values.checkpoint } : {}),
    ...(values.save ? { save: `@${values.save}` } : {}),
    ...(values.character ? { character: values.character as 'female' | 'male' } : {}),
    ...(values.difficulty ? { difficulty: values.difficulty as 'simple' | 'hard' } : {}),
    ...(values.gear ? { gearTier: Number(values.gear) } : {}),
  };
}
/** `L1-L10`, `L3,L5` or `all`. */
function parseLevels(text: string): LevelId[] {
  if (text === 'all') return [...levelIds];
  const out: LevelId[] = [];
  for (const part of text.split(',')) {
    const [from, to] = part.split('-');
    if (!isLevelId(from)) throw new RangeError(`unknown level ${from}`);
    if (to === undefined) out.push(from);
    else {
      if (!isLevelId(to)) throw new RangeError(`unknown level ${to}`);
      out.push(...levelIds.filter(id => isAtOrAfter(id, from) && !isAfter(id, to)));
    }
  }
  return out;
}

/** Line-driven session (REPL and stdio). Snapshot/restore take a file in the REPL. */
async function lines(pretty: boolean): Promise<void> {
  const game = new HeadlessGame();
  configure(game);
  const rl = createInterface({ input: process.stdin, terminal: pretty && process.stdin.isTTY });
  const print = (response: Response) => {
    if (!pretty || values.json) return console.log(JSON.stringify(response));
    if (!response.ok) return console.log(`error: ${response.error}`);
    if ('tick' in response && 'phase' in response) return console.log(formatObservation(response as unknown as Observation));
    const rest: Record<string, unknown> = { ...response };
    delete rest.ok;
    console.log(JSON.stringify(rest, null, 1));
  };
  if (values.level) print(await handle(game, loadRequest(values.level)));
  else if (pretty) console.log(`Headless Minor Incident. Levels: ${levelIds.join(' ')}. Type help.`);
  if (pretty && process.stdin.isTTY) process.stdout.write('> ');
  for await (const line of rl) {
    const text = line.trim();
    try {
      if (text === 'help' || text === '?') console.log(textHelp);
      else if (/^(snapshot|restore)\s+\S+/.test(text)) {
        const [word, file] = text.split(/\s+/);
        if (word === 'snapshot') {
          const response = await handle(game, { cmd: 'snapshot' });
          if (response.ok) writeFileSync(file!, JSON.stringify(response.snapshot));
          print(response.ok ? { ok: true, wrote: file } : response);
        } else print(await handle(game, { cmd: 'restore', snapshot: `@${file}` }));
      } else {
        const request = parseCommand(text);
        if (request) {
          const response = await handle(game, request);
          print(response);
          if (request.cmd === 'quit') break;
        }
      }
    } catch (error) {
      print({ ok: false, error: error instanceof Error ? error.message : String(error) });
    }
    if (pretty && process.stdin.isTTY) process.stdout.write('> ');
  }
  game.dispose();
}

async function serve(): Promise<void> {
  const game = new HeadlessGame();
  configure(game);
  if (values.level) await handle(game, loadRequest(values.level));
  const port = Number(values.port);
  // One request at a time: the sim is single-threaded and requests are sequential steps of one game.
  let queue = Promise.resolve();
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      queue = queue.then(async () => {
        let response: Response;
        try {
          const body = Buffer.concat(chunks).toString('utf8').trim();
          const request: unknown =
            req.method === 'GET'
              ? { cmd: (req.url ?? '/').replace(/^\//, '') || 'observe' }
              : body.startsWith('{')
                ? JSON.parse(body)
                : parseCommand(body);
          response = await handle(game, request);
        } catch (error) {
          response = { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
        res.writeHead(response.ok ? 200 : 400, { 'content-type': 'application/json' });
        res.end(JSON.stringify(response));
        if (response.ok && response.quit) server.close();
      });
    });
  });
  server.listen(port, '127.0.0.1', () => console.log(JSON.stringify({ ok: true, listening: `http://127.0.0.1:${port}/` })));
}

async function run(): Promise<void> {
  const levels = values.levels ? parseLevels(values.levels) : values.level ? parseLevels(values.level) : null;
  if (!levels) throw new Error('run needs --level or --levels');
  const started = performance.now();
  const jobs = Math.max(1, Number(values.jobs));
  const summaries: RunSummary[] =
    jobs > 1 && !values.campaign && levels.length > 1 ? await runParallel(levels, jobs) : await runSequential(levels);
  const total = summaries.reduce((a, s) => ({ ticks: a.ticks + s.ticks, wall: a.wall + s.wallSeconds }), { ticks: 0, wall: 0 });
  const elapsed = (performance.now() - started) / 1000;
  const report = {
    completed: summaries.filter(s => s.completed).length,
    runs: summaries.length,
    ticks: total.ticks,
    /** Sum of per-level tick time, and the multiple of real time per process. */
    wallSeconds: Math.round(total.wall * 10) / 10,
    realtime: total.wall > 0 ? Math.round((total.ticks / 60 / total.wall) * 10) / 10 : 0,
    /** Whole batch, loads and processes included: with --jobs the levels run side by side. */
    elapsedSeconds: Math.round(elapsed * 10) / 10,
    jobs,
    summaries,
  };
  if (values.out) {
    mkdirSync(dirname(values.out), { recursive: true });
    writeFileSync(values.out, JSON.stringify(report, null, 2) + '\n');
  }
  console.log(JSON.stringify({ ...report, summaries: undefined }));
  if (report.completed !== report.runs) process.exitCode = 1;
}

/** Levels side by side, one child process per level (the sim is single-threaded); same options, one level each. */
async function runParallel(levels: LevelId[], jobs: number): Promise<RunSummary[]> {
  const own = new Set(['--levels', '--level', '--jobs', '--out']);
  const args: string[] = [];
  for (let i = 1, argv = process.argv.slice(2); i < argv.length; i++) {
    const [flag] = argv[i]!.split('=');
    if (own.has(flag!)) {
      if (!argv[i]!.includes('=')) i++;
      continue;
    }
    args.push(argv[i]!);
  }
  const results = new Map<LevelId, RunSummary>();
  const queue = [...levels];
  const worker = async () => {
    for (let level = queue.shift(); level; level = queue.shift()) {
      const output = await new Promise<string>((done, fail) => {
        const child = spawn(process.execPath, [...process.execArgv, process.argv[1]!, 'run', '--level', level, ...args], {
          stdio: ['ignore', 'pipe', 'inherit'],
        });
        let text = '';
        child.stdout.on('data', chunk => (text += chunk));
        child.on('error', fail);
        child.on('close', () => done(text));
      });
      const line = output.split('\n').find(l => l.startsWith('{"level"'));
      if (!line) throw new Error(`${level}: no run summary\n${output}`);
      const summary = JSON.parse(line) as RunSummary;
      results.set(level, summary);
      console.log(line);
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, levels.length) }, worker));
  return levels.map(level => results.get(level)!);
}

async function runSequential(levels: LevelId[]): Promise<RunSummary[]> {
  const summaries: RunSummary[] = [];
  const game = new HeadlessGame();
  configure(game);
  const maxSeconds = values['max-seconds'] ? Number(values['max-seconds']) : undefined;
  let policy: PolicyModule | 'bot' = 'bot';
  if (values.policy && values.policy !== 'bot') policy = (await import(pathToFileURL(resolve(values.policy)).href)) as PolicyModule;
  try {
    for (const [index, level] of levels.entries()) {
      // --campaign: L(n+1) starts from L(n)'s completed save, as the browser campaign does.
      const chained = values.campaign && index > 0 && summaries.at(-1)?.completed;
      const load = chained
        ? () => game.next()
        : async () => {
            const r = await handle(game, loadRequest(level));
            if (!r.ok) throw new Error(r.error);
            return r as unknown as Observation;
          };
      let summary: RunSummary;
      if (values.script) summary = await runScript(game, level, load, values.script);
      else
        summary = await runPolicy(game, level, load, policy, {
          maxSeconds,
          botPolicy: values['bot-policy'] as never,
          verbose: values.verbose,
        });
      summaries.push(summary);
      console.log(JSON.stringify(summary));
    }
  } finally {
    game.dispose();
  }
  return summaries;
}

/** A script: typed commands or JSON requests, one per line, run in order after the level loads. */
async function runScript(game: HeadlessGame, level: LevelId, load: () => Promise<Observation>, file: string): Promise<RunSummary> {
  const started = performance.now();
  await load();
  const loadSeconds = (performance.now() - started) / 1000,
    ticks0 = game.ticks,
    sim0 = game.simMs;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const request = parseCommand(line);
    if (!request || request.cmd === 'load') continue;
    const response = await handle(game, request);
    if (!response.ok) throw new Error(`${file}: ${line.trim()}: ${response.error}`);
    if (values.verbose) console.log(values.json ? JSON.stringify(response) : formatObservation(response as unknown as Observation));
  }
  const o = game.observe();
  const ticks = game.ticks - ticks0,
    wall = (game.simMs - sim0) / 1000;
  return {
    level,
    mode: `script:${file}`,
    completed: o.done === 'complete',
    phase: o.phase,
    objective: o.objective?.step ?? null,
    ticks,
    simSeconds: Math.round((ticks / 60) * 10) / 10,
    wallSeconds: Math.round(wall * 100) / 100,
    loadSeconds: Math.round(loadSeconds * 100) / 100,
    ticksPerSecond: wall > 0 ? Math.round(ticks / wall) : 0,
    realtime: wall > 0 ? Math.round((ticks / 60 / wall) * 10) / 10 : 0,
    deaths: o.stats.deaths,
    kills: o.stats.kills,
    damage: o.stats.damage,
  };
}

const main =
  mode === 'repl' ? () => lines(true) : mode === 'stdio' ? () => lines(false) : mode === 'serve' ? serve : mode === 'run' ? run : null;
if (!main) {
  console.error(`unknown mode ${mode}: repl | stdio | serve | run`);
  process.exit(2);
}
await main();
