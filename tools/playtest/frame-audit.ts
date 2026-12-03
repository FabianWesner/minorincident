import type { Game } from '../../src/game/Game';
/** Samples frame hitches, render failures and the explicitly requested forced-death diagnostic. */
import type { Page } from 'playwright';
import type { Eyes } from './eyes';
import type { SessionOptions, LevelRun } from './types';
import type { LongFrame } from './frames';
import type { createIssueReporter } from './report';
import { observeWithin } from './startup';
export async function auditSessionFrames(
  e: Eyes,
  run: LevelRun | null,
  state: { frameCursor: number; forcedDeath: boolean; renderErrorsSeen: number },
  ctx: { page: Page; o: SessionOptions; tickStart: number; log(entry: object): void; issue: ReturnType<typeof createIssueReporter> },
): Promise<void> {
  const { page, o, tickStart, log, issue } = ctx;
  let { frameCursor, forcedDeath, renderErrorsSeen } = state;
  try {
    // Hitches: long frames during play only.
    const frames = await observeWithin(
      page.evaluate(n => (window as unknown as { __playtestFrames: LongFrame[] }).__playtestFrames.slice(n), frameCursor),
    );
    frameCursor += frames.length;
    // PLAYTEST_FORCE_DEATH_SECONDS=N: one death N sim seconds into the run, so the game's own retry (in-place restore, reused ids) is covered.
    const forceDeath = Number(process.env.PLAYTEST_FORCE_DEATH_SECONDS ?? 0);
    if (forceDeath > 0 && run && !forcedDeath && e.phase === 'playing' && (e.tick - tickStart) / 60 >= forceDeath) {
      forcedDeath = true;
      await page.evaluate(() => {
        const a = window.__SS__!;
        a.cheats.god(false);
        a.survivor.damage(100_000);
      });
      log({ forcedDeath: { tick: e.tick, level: e.level, checkpoint: e.checkpoint } });
    }
    // l4-weapon-litter: a view that throws every frame is logged once and the frame tail silently stops (P1, any increase).
    const failed = await observeWithin(
      page.evaluate(() => {
        const v = (window.__SCENE__ as unknown as { game?: Game } | undefined)?.game?.view;
        if (v) return { count: v.renderErrors, last: v.lastRenderError };
        const p = window.__SS__?.perf();
        return p ? { count: p.renderErrors, last: p.lastRenderError } : null;
      }),
    );
    if (failed && failed.count > renderErrorsSeen) {
      if (run) run.renderErrors = (run.renderErrors ?? 0) + failed.count - renderErrorsSeen;
      log({ renderErrors: failed, tick: e.tick, level: e.level });
      if (!renderErrorsSeen)
        await issue(
          'P1',
          'render-error',
          `Render update threw on ${failed.count} frame(s); the rest of the frame update is skipped while it repeats (last: ${failed.last.slice(0, 240)})`,
        );
      renderErrorsSeen = failed.count;
    }
    for (const frame of frames) {
      log({ frame });
      if (frame.playMs > 200 && frame.level && o.levels.includes(frame.level)) {
        log({ hitch: frame.playMs, rawFrameMs: frame.ms, tick: frame.tick, level: frame.level, x: frame.x, z: frame.z });
        if (frame.playMs > 500)
          await issue(
            frame.playMs > 2000 ? 'P1' : 'P2',
            'hitch',
            `Frame of ${Math.round(frame.playMs)} ms at tick ${frame.tick}`,
            false,
            frame,
          );
      }
    }
  } finally {
    Object.assign(state, { frameCursor, forcedDeath, renderErrorsSeen });
  }
}
