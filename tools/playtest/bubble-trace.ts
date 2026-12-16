import type { Page } from 'playwright';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * PLAYTEST_BUBBLE_TRACE=1: logs every story bubble the player sees (text, world tick and real time on screen) to
 * `bubbles-<tag>.jsonl` and saves a small JPEG every 250 ms while one is up (`bubbles/`, at most 80), for a frame strip.
 * PLAYTEST_BUBBLE_PRESS=<key|click> (e.g. KeyE) also taps that key 0.4 s after each new bubble shows, the way a player presses
 * on after a hand-over (PO 2026-12-16 delivery bubble). Off by default; no effect on the driver otherwise.
 */
export async function installBubbleTrace(page: Page, out: string, tag: string): Promise<() => void> {
  if (process.env.PLAYTEST_BUBBLE_TRACE !== '1') return () => {};
  await page.addInitScript(() => {
    const scope = window as unknown as { __bubbles: { text: string; tick0: number; t0: number; tick1?: number; t1?: number }[] };
    scope.__bubbles = [];
    const frame = () => {
      requestAnimationFrame(frame);
      const el = document.querySelector<HTMLElement>('.story-bubble'),
        visible = !!el && !el.hidden && Number(getComputedStyle(el).opacity) > 0.05,
        text = visible ? (el!.textContent ?? '') : '',
        tick = window.__SCENE__?.game?.world.tick ?? -1,
        last = scope.__bubbles.at(-1),
        open = last && last.t1 === undefined ? last : undefined;
      if (open && open.text !== text) {
        open.t1 = performance.now();
        open.tick1 = tick;
      }
      if (text && (!open || open.text !== text)) scope.__bubbles.push({ text, tick0: tick, t0: performance.now() });
    };
    requestAnimationFrame(frame);
  });
  const dir = join(out, 'bubbles'),
    file = join(out, `bubbles-${tag}.jsonl`),
    pressKey = process.env.PLAYTEST_BUBBLE_PRESS;
  mkdirSync(dir, { recursive: true });
  let logged = 0,
    shots = 0,
    pressed = 0,
    busy = false;
  const timer = setInterval(async () => {
    if (busy || page.isClosed()) return;
    busy = true;
    try {
      const bubbles = await page.evaluate(() => (window as unknown as { __bubbles?: unknown[] }).__bubbles ?? []);
      const list = bubbles as { text: string; tick0: number; t0: number; tick1?: number; t1?: number }[];
      for (; logged < list.length && list[logged].t1 !== undefined; logged++) {
        const b = list[logged];
        appendFileSync(file, JSON.stringify({ ...b, ms: Math.round(b.t1! - b.t0), ticks: b.tick1! - b.tick0 }) + '\n');
      }
      const open = list.at(-1);
      if (open && open.t1 === undefined) {
        if (shots < 80) await page.screenshot({ path: join(dir, `${String(shots++).padStart(3, '0')}-t${open.tick0}.jpg`), type: 'jpeg', quality: 55 });
        if (pressKey && pressed < list.length && (await page.evaluate(() => performance.now())) - open.t0 > 400) {
          pressed = list.length;
          // Held for 150 ms so the press spans at least one sim tick; `click` is a left click mid-screen.
          const click = pressKey === 'click';
          if (click) await page.mouse.move(640, 300);
          await (click ? page.mouse.down() : page.keyboard.down(pressKey));
          await new Promise(r => setTimeout(r, 150));
          await (click ? page.mouse.up() : page.keyboard.up(pressKey));
          // The sim's own record of the line after the press (a skip press ends it in the sim).
          const sim = await page.evaluate(() => {
            const w = window.__SCENE__?.game?.world,
              // The level's own state slot that carries the bubble record (`<level>.say`).
              slots = Object.values((w?.systems.missions?.state ?? {}) as Record<string, unknown>) as { say?: { at: number; until: number } | null }[],
              say = slots.find(v => v && typeof v === 'object' && 'say' in v)?.say;
            return { tick: w?.tick, simAt: say?.at, simUntil: say?.until };
          });
          appendFileSync(file, JSON.stringify({ press: pressKey, text: open.text, ...sim }) + '\n');
        }
      }
    } catch {
      /* page navigating or closed */
    } finally {
      busy = false;
    }
  }, 250);
  return () => clearInterval(timer);
}
