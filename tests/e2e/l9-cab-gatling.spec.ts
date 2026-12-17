import { mkdirSync } from 'node:fs';
import { boot, expect, test, testUrl } from './fixtures';

// PO 2026-12-17 (PROD 0dacdd823): "Didn't we say that there's a Gatling gun that I can use too? I click the mouse button to shoot,
// like I usually do, but nothing happens at all." Real mouse input in the L9 cab: move, press and hold LMB on the canvas, no key
// held. The roof gatling must spin up and fire (rounds, heat bar rising); before the fix the mouse switched to the hold-LMB
// driving scheme, where the gun ignores the button.
test.use({
  launchOptions: {
    args:
      process.platform === 'darwin'
        ? ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu']
        : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  },
});

test('L9 cab: holding the left mouse button fires the roof gatling (real mouse input) @l9-gatling', async ({ page }) => {
  test.setTimeout(240_000);
  mkdirSync('test-results/l9-cab-gatling', { recursive: true });
  await boot(page, testUrl.replace('quality=high', 'quality=low') + '&ui=1');
  await page.evaluate(async () => {
    const a = window.__SS__!;
    await a.loadLevel('L9', { seed: 1 });
    a.pause();
    a.missions.begin();
    a.cheats.god(true);
    await a.step(30);
    a.resume();
  });
  const heat = page.getByTestId('minigun-heat');
  await expect(heat, 'the gatling heat bar shows while she drives').toBeVisible({ timeout: 60_000 });
  await expect(heat).toContainText('Gatling (LMB) heat 0%');
  const box = (await page.locator('canvas').first().boundingBox())!;
  const shots = () =>
    page.evaluate(() => window.__SS__!.events(0).filter(e => e.type === 'combat.attack' && e.actionId.includes('minigun')).length);
  const before = await shots();
  // Aim a little below the windscreen centre (the road ahead), then hold LMB like on foot.
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.55);
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.52, { steps: 4 });
  await page.mouse.down({ button: 'left' });
  await page.waitForTimeout(2500);
  const firing = {
    text: (await heat.textContent()) ?? '',
    rounds: (await shots()) - before,
  };
  await page.screenshot({ path: 'test-results/l9-cab-gatling/firing.png' });
  await page.mouse.up({ button: 'left' });
  const percent = Number(/heat (\d+)%/.exec(firing.text)?.[1] ?? /(\d+)%/.exec(firing.text)?.[1] ?? 0);
  expect(firing.rounds, `rounds fired while LMB held (HUD: ${firing.text})`).toBeGreaterThan(5);
  expect(percent, `heat rises while LMB held (HUD: ${firing.text})`).toBeGreaterThan(0);
});
