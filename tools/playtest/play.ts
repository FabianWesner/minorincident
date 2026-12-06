import '../../src/levels/install';
import { levelPackage } from '../../src/sim/level/levelRegistry';
import { firstLevel, nextLevel, type LevelId } from '../../src/sim/level/level';
import { levelScript } from './level-scripts';
import { sessionCliOptions, readSessionCli, campaignLevelRange } from './level-scripts';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { get } from 'node:http';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { Issue, LevelRun, SessionOptions } from './types';
import { writePlaytestReport } from './report';

/**
 * Playtest driver: plays the campaign by real keyboard/mouse input on the QA preview build, headless.
 *
 *   E2E_PORT=4761 npm run playtest -- --levels L1-L10 --quality low [--mode campaign|continue] [--heroine female|male]
 *                                       [--zoom 1.5] [--weapon weapon.army-mg] [--level-minutes 25] [--out test-results/playtest/<name>]
 *   --checkpoint <id> | --checkpoints a,b,c (single level): each segment starts at that mission checkpoint through the game's own restore path
 *   (loadLevel checkpoint + the level's campaign preset; mortal, real input) and runs --session-seconds (default 240) per segment. --list-checkpoints prints the ids.
 *   Long single-level campaigns: --session-seconds 480 releases the pool reservation,
 *   persists the profile and resumes the normal checkpoint save through the menu.
 *
 * campaign: one browser session from a new game through every real handover.
 * continue: one browser session per level; each resumes the save through the menu (Start game → resume level),
 *           plays it and stops after the handover, so the browser lock is released between levels.
 * Every browser session runs under tools/e2e-lock.sh (one unit). Ports: E2E_PORT (default 3821), never 3300.
 * Output: <out>/summary.json, log-*.jsonl (assists, hitches, progress), issues-*.json and captures/.
 */
const { values } = parseArgs({
  options: {
    levels: { type: 'string', default: campaignLevelRange() },
    quality: { type: 'string', default: 'low' },
    mode: { type: 'string', default: 'campaign' },
    heroine: { type: 'string', default: 'female' },
    zoom: { type: 'string', default: '1.5' },
    'level-minutes': { type: 'string', default: '60' },
    weapon: { type: 'string' },
    'no-skip': { type: 'boolean', default: false },
    'session-seconds': { type: 'string' },
    ...sessionCliOptions(),
    'capture-zooms': { type: 'string' },
    'route-only': { type: 'boolean', default: false },
    immortal: { type: 'boolean', default: false },
    'scream-captures': { type: 'boolean', default: false },
    checkpoint: { type: 'string' },
    checkpoints: { type: 'string' },
    'list-checkpoints': { type: 'boolean', default: false },
    out: { type: 'string' },
    entry: { type: 'string' },
    'keep-profile': { type: 'boolean', default: false },
  },
});
const range = (spec: string): LevelId[] => {
  return spec.split(',').flatMap(part => {
    const [a, b] = part.split('-');
    const end = b ?? a;
    const levels: LevelId[] = [];
    let level: LevelId | undefined = firstLevel();
    while (level && level !== a) level = nextLevel(level);
    while (level) {
      levels.push(level);
      if (level === end) return levels;
      level = nextLevel(level);
    }
    throw new Error(`Bad level range ${part}`);
  });
};
const levels = range(values.levels!);
const firstSelectedLevel = () => levels[Symbol.iterator]().next().value as LevelId | undefined;
const onlySelectedLevel = () => {
  const iterator = levels[Symbol.iterator]();
  const first = iterator.next();
  return first.done || !iterator.next().done ? undefined : first.value;
};
if (values['list-checkpoints']) {
  const { listCheckpoints } = await import('./list-checkpoints');
  console.log(JSON.stringify(await listCheckpoints(), null, 1));
  process.exit(0);
}
const checkpointList = (values.checkpoints ?? values.checkpoint)
  ?.split(',')
  .map(x => x.trim())
  .filter(Boolean);
if (checkpointList && (onlySelectedLevel() === undefined || (values.mode ?? 'campaign') !== 'campaign'))
  throw new Error('--checkpoint(s) requires a single-level campaign');
const levelOptions = readSessionCli(values, levels);
const quality = values.quality === 'high' ? 'high' : 'low';
if (!Number.isFinite(Number(values.zoom))) throw new Error('--zoom must be finite');
const captureZooms = values['capture-zooms']?.split(',').map(Number);
if (captureZooms && (!captureZooms.length || captureZooms.some(z => !Number.isFinite(z) || z < 0.5 || z > 2)))
  throw new Error('--capture-zooms requires comma-separated zooms between 0.5 and 2');
const mode = values.mode === 'continue' ? 'continue' : 'campaign';
const sessionSeconds = values['session-seconds'] === undefined ? undefined : Number(values['session-seconds']);
if (checkpointList && sessionSeconds === undefined) throw new Error('--checkpoint(s) requires --session-seconds (60–480)');
if (
  sessionSeconds !== undefined &&
  (!Number.isFinite(sessionSeconds) || sessionSeconds < 60 || sessionSeconds > 480 || onlySelectedLevel() === undefined || mode !== 'campaign')
)
  throw new Error('--session-seconds requires a single-level campaign and 60–480 seconds');
const out = resolve(values.out ?? `test-results/playtest/${mode}-${quality}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}`);
mkdirSync(out, { recursive: true });
const port = Number(process.env.E2E_PORT ?? 3821);
if (port === 3300) throw new Error('The playtest must not use the shared dev-server port 3300');
const origin = `http://127.0.0.1:${port}`;
if (!existsSync('dist/index.html')) throw new Error('Run npm run build:qa first: the playtest requires QA hooks');

const up = () =>
  new Promise<boolean>(done => {
    const request = get(origin, response => {
      response.resume();
      done((response.statusCode ?? 500) < 400);
    });
    request.on('error', () => done(false));
  });
let server: ChildProcess | null = null;
if (!(await up())) {
  server = spawn(
    process.execPath,
    [
      resolve('node_modules/vite/bin/vite.js'),
      'preview',
      '--host',
      '127.0.0.1',
      '--port',
      String(port),
      '--strictPort',
      '--configLoader',
      'runner',
    ],
    { stdio: 'ignore' },
  );
  for (let i = 0; i < 120 && !(await up()); i++) await new Promise(r => setTimeout(r, 500));
  if (!(await up())) {
    server.kill();
    throw new Error(`preview server did not start on ${port}`);
  }
}
const profile = join(out, 'profile');
if (!values['keep-profile']) rmSync(profile, { recursive: true, force: true });
const runs: LevelRun[] = [],
  issues: Issue[] = [];
let sessionsOk = true;
const session = (options: SessionOptions): boolean => {
  // Each browser session takes one unit of the shared browser lock and releases it when it closes.
  const result = spawnSync(
    'sh',
    ['tools/e2e-lock.sh', process.execPath, '--import', 'tsx', 'tools/playtest/session.ts', JSON.stringify(options)],
    { stdio: 'inherit', env: { ...process.env, E2E_UNITS: '1' } },
  );
  for (const [file, list] of [
    [`runs-${options.tag}.json`, runs],
    [`issues-${options.tag}.json`, issues],
  ] as const) {
    const path = join(out, file);
    if (existsSync(path)) (list as unknown[]).push(...JSON.parse(readFileSync(path, 'utf8')));
  }
  sessionsOk &&= result.status === 0;
  return result.status === 0;
};
const base = {
  origin,
  out,
  quality,
  captureZooms,
  zoom: Number(values.zoom),
  weapon: values.weapon,
  heroine: (values.heroine === 'male' ? 'male' : 'female') as 'female' | 'male',
  profile,
  levelMinutes: Number(values['level-minutes']),
  noSkip: values['no-skip'],
  ...levelOptions,
  routeOnly: values['route-only'] || values.immortal,
  immortal: values.immortal,
  screamCaptures: values['scream-captures'],
} as const;
try {
  if (checkpointList) {
    const { ensureSnapshots } = await import('./checkpoint-snapshots');
    const snapshots = await ensureSnapshots(firstSelectedLevel()!, checkpointList);
    for (const [i, checkpoint] of checkpointList.entries()) {
      // One short mortal segment per checkpoint: the first run of the session, no handover into the next level.
      session({
        ...base,
        levels,
        entry: 'debug',
        checkpoint,
        stopAfterLevel: true,
        tag: `cp-${i + 1}-${checkpoint}`,
        sampleSeconds: sessionSeconds,
        checkpointFixture: snapshots[checkpoint],
      });
    }
  } else if (mode === 'campaign') {
    const deadline = Date.now() + base.levelMinutes * 60_000;
    for (let segment = 0; ; segment++) {
      const ok = session({
        ...base,
        levels,
        entry: segment
          ? 'continue'
          : ((values.entry as SessionOptions['entry']) ?? (!levelPackage(firstSelectedLevel()!)?.campaign.preset ? 'new' : 'debug')),
        stopAfterLevel: false,
        tag: segment ? `campaign-${segment + 1}` : 'campaign',
        sampleSeconds: sessionSeconds,
        saveOnYield: sessionSeconds !== undefined && onlySelectedLevel() !== undefined && levelScript(firstSelectedLevel()!).ending.resumable,
      });
      if (!ok || sessionSeconds === undefined || runs.some(run => run.finished) || Date.now() >= deadline) break;
    }
  } else {
    let firstLevelOfSelection = true;
    let previousFinished = false;
    for (const level of levels) {
      const resumed = !firstLevelOfSelection && previousFinished;
      const entry =
        firstLevelOfSelection
          ? !levelPackage(level)?.campaign.preset
            ? 'new'
            : ((values.entry as SessionOptions['entry']) ?? 'continue')
          : resumed
            ? 'continue'
            : 'debug';
      session({ ...base, levels: [level], entry, stopAfterLevel: true, tag: `continue-${level}` });
      previousFinished = runs.some(r => r.level === level && r.finished);
      firstLevelOfSelection = false;
    }
  }
} finally {
  server?.kill();
}
const checkpointIds = await (await import('./list-checkpoints')).listCheckpoints();
const segments = checkpointList
  ? runs.map(r => ({
      checkpoint: r.checkpoint,
      level: r.level,
      deaths: r.deaths,
      renderErrors: r.renderErrors ?? 0,
      finished: r.finished,
      wallSeconds: r.wallSeconds,
      simSeconds: r.simSeconds,
      steps: r.steps.map(s => s.id),
    }))
  : undefined;
const summary = writePlaytestReport(out, {
  mode,
  checkpointIds,
  segments,
  acceptanceMode: base.immortal ? 'IMMORTAL / ROUTE ONLY' : base.routeOnly ? 'ROUTE ONLY' : 'STANDARD',
  immortal: base.immortal,
  routeOnly: base.routeOnly,
  quality,
  heroine: base.heroine,
  zoom: base.zoom,
  levels,
  runs,
  issues,
});
if (!values['keep-profile']) rmSync(profile, { recursive: true, force: true });
console.log(
  `playtest ${mode}: ${runs.filter(r => r.finished).length} levels finished; issues ${JSON.stringify(summary.bySeverity)} → ${out}`,
);
process.exit(sessionsOk && levels.every(level => runs.some(run => run.level === level && run.finished && !run.skipped.length)) ? 0 : 1);
