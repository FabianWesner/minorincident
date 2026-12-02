/** Advances visible mission screens and ending waits before gameplay input resumes. */
import type { Page } from 'playwright';
import type { Eyes } from './eyes';
import type { SessionOptions, LevelRun } from './types';
import type { EndingPolicy } from './ending-policy';
import type { createIssueReporter } from './report';
const hold = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
export async function advanceMissionScreen(
  e: Eyes,
  run: LevelRun,
  state: { idleScreens: number; lastDeathTick: number; lastPhase: string },
  ctx: {
    page: Page;
    o: SessionOptions;
    levelIndex: number;
    endingPolicies(level: string | null): EndingPolicy;
    press(keys: string[]): Promise<void>;
    releaseAim(): Promise<void>;
    finishLevel(eyes: Eyes): Promise<void>;
    log(entry: object): void;
    issue: ReturnType<typeof createIssueReporter>;
  },
): Promise<'continue' | 'stop' | undefined> {
  const { page, endingPolicies, press, releaseAim, finishLevel, log, issue } = ctx;
  let { idleScreens, lastDeathTick, lastPhase } = state;
  try {
    if (e.phase !== lastPhase) {
      log({ phase: e.phase, level: e.level, tick: e.tick, panel: e.panel });
      lastPhase = e.phase ?? '';
      idleScreens = 0;
    }

    const campaignEnd = await endingPolicies(e.level).act({
      phase: 'finish',
      eyes: e,
      page,
      run,
      press,
      releaseAim,
      hold,
      finishLevel,
      log,
    });
    if (campaignEnd === 'waiting') {
      idleScreens = 0;
      return 'continue';
    }
    if (campaignEnd === 'done') return 'stop';

    if (e.phase === 'briefing' || e.phase === 'retry' || e.phase === 'progression') {
      if (endingPolicies(e.level).decide(e).endingScreen) {
        idleScreens = 0;
        await press([]);
        await releaseAim();
        await hold(200);
        return 'continue';
      }
      if (e.phase === 'retry' && lastDeathTick !== e.tick) {
        lastDeathTick = e.tick;
        run.deaths++;
        await issue('P3', 'retry', `Mission failed screen: ${e.panel.heading}`);
      }
      await press([]);
      await releaseAim();
      if (e.panel.button && !e.loading) {
        await page
          .getByTestId('mission-button')
          .click({ timeout: 5000 })
          .catch(() => undefined);
      }
      idleScreens++;
      if (idleScreens === 300) {
        await issue('P0', 'stuck-screen', `Stuck on the ${e.phase} screen for ~60 s (button ${e.panel.button})`);
        return 'stop';
      }
      await hold(200);
      return 'continue';
    }
    if (e.phase === 'result') {
      const next = await advanceResultScreen(e, run, idleScreens, ctx);
      idleScreens = next.idleScreens;
      return next.result;
    }
    if (e.phase !== 'playing') {
      await press([]);
      await releaseAim();
      await hold(200);
      idleScreens++;
      if (idleScreens === 900) {
        await issue('P0', 'long-cinematic', `Phase ${e.phase} lasted ~3 min`);
        return 'stop';
      }
      return 'continue';
    }

    // Direct-entry levels can report playing while their loading card still
    // owns input. Wait for it before sending the first wheel or movement input.
    if (e.loading) {
      await press([]);
      await releaseAim();
      await hold(200);
      return 'continue';
    }

    // Playing.
    return undefined;
  } finally {
    Object.assign(state, { idleScreens, lastDeathTick, lastPhase });
  }
}

async function advanceResultScreen(
  e: Eyes,
  run: LevelRun,
  idleScreens: number,
  ctx: Parameters<typeof advanceMissionScreen>[3],
): Promise<{ result: 'stop' | 'continue'; idleScreens: number }> {
  const { page, o, levelIndex, press, releaseAim, finishLevel, log, issue } = ctx;

  await press([]);
  await releaseAim();
  if (!run.finished) await finishLevel(e);
  const last = levelIndex === o.levels.length - 1;
  if (last && o.levels.length > 0) {
    log({ done: e.level });
    if (!o.stopAfterLevel) return { result: 'stop' as const, idleScreens };
  }
  if (e.panel.button && !e.loading)
    await page
      .getByTestId('mission-button')
      .click({ timeout: 5000 })
      .catch(() => undefined);
  idleScreens++;
  if (idleScreens === 600) {
    await issue('P0', 'stuck-result', `Result screen did not hand over within ~2 min (button ${e.panel.button})`);
    return { result: 'stop' as const, idleScreens };
  }
  if (o.stopAfterLevel && idleScreens > 20 && !e.panel.button) {
    /* waiting for next level */
  }
  await hold(200);
  return { result: 'continue' as const, idleScreens };
}
