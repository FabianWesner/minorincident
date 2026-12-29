import { mkdirSync } from 'node:fs';
import { canvasFrame, canvasFrameChecks } from './canvas-frame';
import { expect, test } from './fixtures';

// The PO debug route: https://minor-incident.com/?try=corgi-lure opens directly without menus, G lures the placed
// group, R respawns it, T toggles the 15 m radius, and the player's save and telemetry identity stay untouched.
test('?try=corgi-lure boots directly, G lures the group, and the player save is untouched', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  mkdirSync('test-results/corgi-lure', { recursive: true });
  const sentinel = JSON.stringify({ sentinel: 'do-not-touch', version: 3 });
  await page.addInitScript(value => {
    localStorage.setItem('minor-incident.campaign', value);
    localStorage.removeItem('mi.pid');
  }, sentinel);
  await page.goto('/?try=corgi-lure&renderer=webgl&quality=low&dpr=1&audio=muted&seed=1');
  await expect(page.getByTestId('try-hud')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.menus')).toBeHidden();
  await expect(page.getByTestId('try-lured')).toHaveText('Lured: 0 / 12');
  await expect(page.getByTestId('try-radius')).toHaveText('15 m radius: on');
  const frame = await canvasFrame(page, false);
  expect(canvasFrameChecks(frame, 'try route canvas').filter(c => !c.pass)).toEqual([]);
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/corgi-lure/before.png' });

  await page.keyboard.press('KeyG');
  await expect.poll(async () => Number(await page.getByTestId('try-lured').getAttribute('data-lured')), { timeout: 5000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1000);
  const luredAt1s = Number(await page.getByTestId('try-lured').getAttribute('data-lured'));
  expect(luredAt1s, 'the lure is visibly drawing the in-range group').toBeGreaterThanOrEqual(4);
  await page.screenshot({ path: 'test-results/corgi-lure/lure-1s.png' });

  await page.waitForTimeout(3000);
  const luredAt4s = Number(await page.getByTestId('try-lured').getAttribute('data-lured'));
  expect(luredAt4s, 'all nine in-range bodies are lured at 4 s, never the three at 18 m').toBe(9);
  await page.screenshot({ path: 'test-results/corgi-lure/lure-4s.png' });

  await expect.poll(async () => Number(await page.getByTestId('try-lured').getAttribute('data-lured')), { timeout: 5000 }).toBe(0);
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/corgi-lure/after.png' });

  await page.keyboard.press('KeyT');
  await expect(page.getByTestId('try-radius')).toHaveText('15 m radius: off');
  await page.screenshot({ path: 'test-results/corgi-lure/radius-off.png' });
  await page.keyboard.press('KeyT');
  await expect(page.getByTestId('try-radius')).toHaveText('15 m radius: on');
  await page.keyboard.press('KeyR');
  await expect(page.getByTestId('try-lured')).toHaveText('Lured: 0 / 12');
  // G has no cooldown on the debug route: after R respawns the group a second press lures at once.
  await page.keyboard.press('KeyG');
  await expect
    .poll(async () => Number(await page.getByTestId('try-lured').getAttribute('data-lured')), { timeout: 1500 })
    .toBeGreaterThan(0);

  expect(await page.evaluate(() => localStorage.getItem('minor-incident.campaign')), 'the save stays byte-identical').toBe(sentinel);
  expect(await page.evaluate(() => localStorage.getItem('mi.pid')), 'no telemetry player id is written').toBeNull();
});

test('unknown ?try ids start the normal game', async ({ page }) => {
  await page.goto('/?try=not-a-route&renderer=webgl&quality=low&dpr=1&audio=muted');
  await expect(page.getByTestId('start-game')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('try-hud')).toHaveCount(0);
});
