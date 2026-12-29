/** Applies explicit operator commands from the playtest control file through physical input. */
import type { Page } from 'playwright';
import type { Eyes } from './eyes';
import type { SessionOptions, LevelRun } from './types';
import type { createIssueReporter } from './report';
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { rangedWeaponPattern as ranged } from './combat';
interface ManualContext {
  page: Page;
  o: SessionOptions;
  manual: boolean;
  issue: ReturnType<typeof createIssueReporter>;
  press(keys: string[]): Promise<void>;
  releaseAim(): Promise<void>;
  walkTowardScreenPoint(x: number, y: number): Promise<void>;
  capture(name: string): Promise<string>;
  see(): Promise<Eyes>;
  log(entry: object): void;
  assist(what: string, data?: object): void;
}
const hold = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
export async function processManualControl(e: Eyes, run: LevelRun | null, ctx: ManualContext): Promise<boolean> {
  const { page, o, issue, press, releaseAim, walkTowardScreenPoint, capture, see, log, assist } = ctx;
  const control = process.env.PLAYTEST_CONTROL_FILE ?? join(o.out, 'control.json');
  if (control && existsSync(control)) {
    let command: {
      manual?: boolean;
      key?: string;
      keys?: string[];
      click?: [number, number];
      ms?: number;
      button?: string;
      capture?: string;
      resume?: boolean;
      combat?: boolean;
      pauseAfter?: boolean;
      skipObjective?: string;
    };
    try {
      command = JSON.parse(readFileSync(control, 'utf8'));
    } catch {
      await hold(50);
      return true;
    }
    unlinkSync(control);
    await page.bringToFront();
    await press([]);
    await releaseAim();
    if (command.manual !== undefined) ctx.manual = command.manual;
    if (command.skipObjective) {
      if (o.noSkip || !run || e.phase !== 'playing' || e.step !== command.skipObjective)
        throw new Error('Explicit continuation skip requires a matching playing objective and noSkip=false');
      await issue(
        'P0',
        'permitted-debug-continuation',
        `FAIL: explicitly permitted continuation of ${e.step} after the recorded real-input attempts; not a gameplay completion`,
      );
      run.skipped.push(e.step);
      run.assists++;
      assist('skip-step', { step: e.step, reason: 'user-permitted continuation after recorded failure' });
      await page.evaluate(id => window.__SS__!.cheats.completeObjective(id), e.step);
    }
    if (command.resume && (await page.getByTestId('resume-game').isVisible())) {
      await page.getByTestId('resume-game').click();
      // Re-establish a physical gameplay pointer after the menu click.
      await page.mouse.click(e.view.w / 2, e.view.h / 2);
    }
    if (command.key) await page.keyboard.press(command.key);
    if (command.button) await page.getByTestId(command.button).click();
    if (command.click) await walkTowardScreenPoint(...command.click);
    if (command.keys) {
      const until = Date.now() + Math.min(10000, command.ms ?? 1000);
      do {
        const view = command.combat ? await see() : null;
        const target = view?.enemies.find(b => b.drawn && b.d < (ranged.test(view.player?.current ?? '') ? 14 : 3.5));
        if (target) {
          const feet = await page.evaluate(at => window.__SS__!.input.project(at, 'destination'), { x: target.x, z: target.z });
          await page.mouse.move(feet.x, feet.y);
        }
        await press([...command.keys, ...(target ? ['Space'] : [])]);
        await hold(Math.min(150, Math.max(1, until - Date.now())));
      } while (Date.now() < until);
      await press([]);
    }
    if (command.capture) await capture(command.capture);
    if (command.pauseAfter && !(await page.getByTestId('resume-game').isVisible())) await page.keyboard.press('Escape');
    log({ manualInput: command, level: e.level, tick: e.tick });
    return true;
  }
  return false;
}
