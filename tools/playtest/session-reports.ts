import type { Eyes } from './eyes';
import { levelScript } from './level-scripts';
/** Owns final session artifacts, acceptance gates and browser-observer cleanup. */
import type { Page, BrowserContext, CDPSession } from 'playwright';
import type { SessionOptions, LevelRun, Issue } from './types';
import type { LongFrame } from './frames';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { observeWithin } from './startup';
import { writeLevelArtifacts, writeMetroArtifact, reportLevelHandover, assertLevelHandover, cleanupLevelAudit } from './level-scripts';
export async function writeSessionReports({
  page,
  o,
  runs,
  issues,
  cpu,
  shaderGuard,
  cpuStartedAt,
  cpuNavigationStartMs,
  cueAudio,
  visibleOnly,
}: {
  page: Page;
  o: SessionOptions;
  runs: LevelRun[];
  issues: Issue[];
  cpu: CDPSession | null;
  shaderGuard: boolean;
  cpuStartedAt: number;
  cpuNavigationStartMs: number | undefined;
  cueAudio: boolean;
  visibleOnly: boolean;
}): Promise<void> {
  writeFileSync(join(o.out, `runs-${o.tag}.json`), JSON.stringify(runs, null, 2));
  if (process.env.PLAYTEST_COMPANION_TRACE === '1') await writeCompanionTrace(page, o);
  writeFileSync(join(o.out, `issues-${o.tag}.json`), JSON.stringify(issues, null, 2));
  await writeLevelArtifacts(page, o.out, o.tag);
  if (process.env.PLAYTEST_SOFTLOCK_AUDIT === '1')
    writeFileSync(join(o.out, `${o.tag}-softlocks.json`), JSON.stringify(await page.evaluate('window.__softlockAudit ?? []')));
  await writeMetroArtifact(page, o.out, o.tag);
  const handoverReady = await reportLevelHandover(page, o.out, o.tag);
  if (cpu) await writeCpuProfile(page, o, cpu, cpuStartedAt, cpuNavigationStartMs);
  if (cpu || shaderGuard) {
    writeFileSync(
      join(o.out, `${o.tag}-clicks.json`),
      JSON.stringify(await page.evaluate(() => (window as unknown as { __playtestClicks: unknown[] }).__playtestClicks), null, 2),
    );
    writeFileSync(
      join(o.out, `${o.tag}-builds.json`),
      JSON.stringify(await page.evaluate(() => (window as unknown as { __playtestBuilds: unknown[] }).__playtestBuilds), null, 2),
    );
    writeFileSync(
      join(o.out, `${o.tag}-inputs.json`),
      JSON.stringify(await page.evaluate(() => (window as unknown as { __playtestInputs: unknown[] }).__playtestInputs)),
    );
  }
  const longFrames = await page.evaluate(() => (window as unknown as { __playtestFrames: LongFrame[] }).__playtestFrames);
  if (process.env.PLAYTEST_ACCEPTANCE_LEDGER === '1') {
    writeFileSync(
      join(o.out, `${o.tag}-acceptance-ledger.json`),
      JSON.stringify(await page.evaluate('window.__acceptanceInputLedger ?? []'), null, 2),
    );
    writeFileSync(
      join(o.out, `${o.tag}-audio.json`),
      JSON.stringify({ browserOutputMuted: cueAudio, ...(await page.evaluate(() => window.__SS__!.audio.snapshot())) }, null, 2),
    );
  }
  if (process.env.PLAYTEST_THREAT_AUDIT === '1')
    writeFileSync(join(o.out, `${o.tag}-threat.json`), JSON.stringify(await page.evaluate('window.__threatPlaytestAudit')));
  if (visibleOnly)
    writeFileSync(join(o.out, `${o.tag}-audit.json`), JSON.stringify(await page.evaluate('window.__finalE2eAudit ?? []'), null, 2));
  writeFileSync(join(o.out, `${o.tag}-frames.json`), JSON.stringify(longFrames, null, 2));
  writeFileSync(
    join(o.out, `${o.tag}-completion.json`),
    JSON.stringify(
      await page.evaluate(() => ({
        levels: (window as unknown as { __playtestCompleted?: unknown[] }).__playtestCompleted ?? [],
        campaign: window.__SS__!.campaign.state(),
        mission: window.__SS__!.missions.state(),
        backend: window.__SS__!.getState().render.backend,
        quality: window.__SS__!.getState().render.quality,
        camera: window.__SS__!.getState().render.camera,
      })),
      null,
      2,
    ),
  );
  if (process.env.PLAYTEST_FRAME_GATE === '1')
    assert.deepEqual(
      longFrames.filter(f => f.playMs > 200 && f.level && o.levels.includes(f.level)),
      [],
      'No gameplay frame may exceed 200 ms',
    );
  if (shaderGuard) {
    const builds = await page.evaluate(
      () => (window as unknown as { __playtestBuilds: { level: string; phase: string; loading: boolean }[] }).__playtestBuilds,
    );
    assert.deepEqual(
      builds.filter(b => o.levels.includes(b.level) && b.phase === 'playing' && !b.loading),
      [],
      'No node builds after level warm-up',
    );
  }
  await assertLevelHandover(handoverReady);
}
export async function closeSessionObservers(
  page: Page,
  context: BrowserContext,
  o: SessionOptions,
  visibleOnly: boolean,
  log: (entry: object) => void,
): Promise<void> {
  await cleanupLevelAudit('cleanupTilt', page, o.out, o.tag, log);
  if (process.env.QA_BROWSER_ROUTE_AUDIT === '1' && !page.isClosed()) {
    await page
      .evaluate(() => (window as unknown as { __qaBrowserRoutes: unknown[] }).__qaBrowserRoutes)
      .then(data => writeFileSync(join(o.out, `${o.tag}-route-audit.json`), JSON.stringify(data)))
      .catch(error => log({ qaRouteAuditError: String(error) }));
  }
  await cleanupLevelAudit('cleanupRail', page, o.out, o.tag, log);
  if (process.env.PLAYTEST_THREAT_AUDIT === '1' && !page.isClosed()) {
    await page
      .evaluate('window.__threatAudit')
      .then(data => writeFileSync(join(o.out, `${o.tag}-l3l4-threat.json`), JSON.stringify(data)))
      .catch(error => log({ threatAuditError: String(error) }));
  }
  await cleanupLevelAudit('cleanupHold', page, o.out, o.tag, log);
  if (visibleOnly && !page.isClosed()) {
    await page
      .evaluate<{ audit: unknown[]; frames: LongFrame[] }>(
        '({ audit: window.__finalE2eAudit ?? [], frames: window.__playtestFrames ?? [] })',
      )
      .then(data => {
        writeFileSync(join(o.out, `${o.tag}-audit.json`), JSON.stringify(data.audit, null, 2));
        writeFileSync(join(o.out, `${o.tag}-frames.json`), JSON.stringify(data.frames, null, 2));
      })
      .catch(error => log({ observerCleanupError: String(error) }));
  }
  await observeWithin(context.close(), 10_000).catch(error => log({ cleanupError: String(error) }));
}

/** Completes the run receipt at a real result or observed handover. */
export async function finishLevelRun(
  e: Eyes,
  run: LevelRun,
  wallStart: number,
  tickStart: number,
  {
    page,
    o,
    runs,
    capture,
    log,
  }: { page: Page; o: SessionOptions; runs: LevelRun[]; capture(name: string): Promise<string>; log(entry: object): void },
): Promise<string[]> {
  run.finished = true;
  run.wallSeconds = Math.round((Date.now() - wallStart) / 1000);
  const outcome = await page.evaluate(level => {
    // An automatic handover can already be on tick 1 of the next mission.
    // Read the outgoing clock and death count from the same completion event.
    type Completion = { level: string; tick: number; result: { deaths: number } };
    const completed = (window as unknown as { __playtestCompleted?: Completion[] }).__playtestCompleted
      ?.filter(row => row.level === level)
      .at(-1);
    if (completed) return { tick: completed.tick, deaths: completed.result.deaths };
    const m = window.__SS__!.missions.state();
    return m?.id === level ? { tick: null, deaths: m.stats.deaths } : null;
  }, run.level);
  run.simSeconds = Math.round(((outcome?.tick ?? e.tick) - tickStart) / 60);
  if (outcome) run.deaths = outcome.deaths;
  run.attacks = await page.evaluate(() => ({
    ...(window as unknown as { __playtestAttacks: Record<string, number> }).__playtestAttacks,
  }));
  run.weaponsEnd = e.player?.weapons ?? [];
  await levelScript(e.level).lifecycle.report({ phase: 'level', page, log });
  log({ levelEnd: e.level, run });
  await capture(`${e.level}-result`);
  writeFileSync(join(o.out, `runs-${o.tag}.json`), JSON.stringify(runs, null, 2));
  return run.weaponsEnd;
}

async function writeCompanionTrace(page: Page, o: SessionOptions): Promise<void> {
  writeFileSync(
    join(o.out, `${o.tag}-companion-trace.json`),
    JSON.stringify(
      await page.evaluate(() => (window as unknown as { __playtestCompanionTrace?: unknown[] }).__playtestCompanionTrace ?? []),
      null,
      2,
    ),
  );
  writeFileSync(
    join(o.out, `${o.tag}-escort-events.json`),
    JSON.stringify(
      await page.evaluate(() => (window as unknown as { __playtestEscortEvents?: unknown[] }).__playtestEscortEvents ?? []),
      null,
      2,
    ),
  );
}

async function writeCpuProfile(
  page: Page,
  o: SessionOptions,
  cpu: CDPSession,
  cpuStartedAt: number,
  cpuNavigationStartMs: number | undefined,
): Promise<void> {
  const cpuEndedAt = await page.evaluate(() => performance.now());
  const { profile } = await cpu.send('Profiler.stop');
  writeFileSync(
    join(o.out, `${o.tag}.cpuprofile`),
    JSON.stringify({
      ...profile,
      performanceStartedAt: cpuStartedAt,
      performanceEndedAt: cpuEndedAt,
      performanceNavigationStartMs: cpuNavigationStartMs,
    }),
  );
  await cpu.detach();
}
