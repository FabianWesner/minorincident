import { PNG } from 'pngjs';
import { boot, expect, test, testUrl } from './fixtures';

// PO 12-17 (L7 end, PROD 0dacdd823): "Got a black screen after the level. The music was still playing." The departure
// shot fades to black (ScreenFade, z 40) and holds it; the result card must be drawn over it (the card's stacking
// context is .mission-ui, z 22, so a z-index on the panel alone stayed under the black) and Continue must work.
test('L7 end: the result card shows over the departure fade and Continue moves on @smoke', async ({ page }) => {
  test.setTimeout(240_000);
  await boot(page, testUrl);
  const reached = await page.evaluate(async () => {
    const a = window.__SS__!;
    await a.loadLevel('L7', { seed: 1, checkpoint: 'corridor' });
    a.pause();
    if (a.missions.state()!.phase === 'briefing') a.missions.begin();
    a.cheats.god(true);
    await a.step(5);
    const bus = a.missions.state()!.runtimeAnchors?.['l7-bus-boarding'];
    a.teleport(1, bus ?? { x: -70.5, z: 47.5 });
    for (let i = 0; i < 120 && a.missions.state()!.phase === 'playing'; i++) {
      a.cheats.killAll();
      await a.step(60);
    }
    return a.missions.state()!.phase;
  });
  expect(reached, 'the bus departed and the mission shows its result').toBe('result');
  // Real frames from here on: the fade and the card are DOM layers drawn by the game loop.
  await page.evaluate(() => window.__SS__!.resume());
  await page.waitForTimeout(2000);
  const layers = await page.evaluate(() => {
    const fade = [...document.body.children].find(
      el => el instanceof HTMLElement && el.style.zIndex === '40' && el.style.position === 'fixed',
    ) as HTMLElement | undefined;
    const button = document.querySelector<HTMLElement>('.mission-panel button');
    const r = button?.getBoundingClientRect();
    return {
      fadeOpacity: fade ? getComputedStyle(fade).opacity : null,
      panelHidden: document.querySelector<HTMLElement>('.mission-panel')?.hidden ?? null,
      buttonText: button?.textContent ?? null,
      rect: r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null,
    };
  });
  expect(layers.fadeOpacity, 'the departure shot holds the screen black').toBe('1');
  expect(layers.panelHidden).toBe(false);
  expect(layers.rect).not.toBeNull();
  // The fade ignores the pointer, so hit tests see through it: judge the drawn pixels. The Continue button is #ffcf77.
  const shot = PNG.sync.read(await page.screenshot({ path: 'test-results/l7-end-card.png' }));
  const { x, y, width, height } = layers.rect!;
  let lit = 0,
    total = 0;
  for (let py = Math.ceil(y); py < y + height; py += 2)
    for (let px = Math.ceil(x); px < x + width; px += 2) {
      const i = (py * shot.width + px) * 4;
      total++;
      if (shot.data[i] > 200 && shot.data[i + 1] > 160) lit++;
    }
  console.log('[l7-end-card]', JSON.stringify({ ...layers, litButtonPixels: `${lit}/${total}` }));
  expect(lit / total, 'the Continue button is drawn above the black fade').toBeGreaterThan(0.5);
  await page.locator('.mission-panel button').click();
  await expect.poll(() => page.evaluate(() => window.__SS__!.missions.state()?.phase ?? null)).toBe('progression');
});
