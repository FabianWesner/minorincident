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

// PO 2026-12-18 (PROD c14f023b8): "The Gatling gun is following the mouse, but is not shooting when I click." Her save carried a
// RIGHT-rack weapon (army MG selected): ControlIntent moved LMB from `left` to the selected weapon's side, so the roof gun never saw
// the button. Real input (mouse move + LMB, no key) at the L9 start, after a drive over the culvert ramp, and after a checkpoint
// restore, with the selected weapon on each side.
for (const side of ['LEFT', 'RIGHT'] as const) {
  test(`L9 cab: LMB fires the roof gatling through the whole drive, ${side}-rack weapon selected (real input) @l9-gatling`, async ({ page }) => {
    test.setTimeout(300_000);
    mkdirSync('test-results/l9-cab-gatling', { recursive: true });
    await boot(page, testUrl.replace('quality=high', 'quality=low') + '&ui=1');
    await page.evaluate(async () => {
      const a = window.__SS__!;
      await a.loadLevel('L9', { seed: 1, progression: 'L9-default' });
      a.pause();
      a.missions.begin();
      a.cheats.god(true);
      await a.step(30);
      a.resume();
    });
    const selected = await page.evaluate(
      ([wanted]) => {
        const c = window.__SS__!.campaign.state()!;
        const action = (c.racks[wanted as 'LEFT' | 'RIGHT'] ?? [])[0];
        return { action, racks: c.racks, selectedAction: c.selectedAction };
      },
      [side],
    );
    expect(selected.action, `a ${side}-rack weapon exists in the L9 progression`).toBeTruthy();
    // Select it the way the PO's save did (selectedAction in the rack), then re-apply the save.
    await page.evaluate(
      ([wanted]) => {
        const a = window.__SS__!;
        const c = a.campaign.state()!;
        c.selectedAction = c.racks[wanted as 'LEFT' | 'RIGHT'][0];
        a.campaign.restore(c);
      },
      [side],
    );
    const heat = page.getByTestId('minigun-heat');
    await expect(heat).toBeVisible({ timeout: 60_000 });
    const box = (await page.locator('canvas').first().boundingBox())!;
    const shots = () =>
      page.evaluate(() => window.__SS__!.events(0).filter(e => e.type === 'combat.attack' && e.actionId.includes('minigun')).length);
    const fire = async (label: string) => {
      await page.evaluate(() => window.__SS__!.resume());
      const before = await shots();
      await page.mouse.move(box.x + box.width * 0.56, box.y + box.height * 0.55);
      await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.52, { steps: 4 });
      await page.mouse.down({ button: 'left' });
      await page.waitForTimeout(1500);
      const text = (await heat.textContent()) ?? '';
      const rounds = (await shots()) - before;
      await page.screenshot({ path: `test-results/l9-cab-gatling/${side}-${label}.png` });
      await page.mouse.up({ button: 'left' });
      const percent = Number(/(\d+)%/.exec(text)?.[1] ?? 0);
      expect(rounds, `${label}: rounds fired while LMB held (HUD: ${text})`).toBeGreaterThan(5);
      expect(percent, `${label}: heat rises while LMB held (HUD: ${text})`).toBeGreaterThan(0);
      await page.waitForTimeout(3500);
    };
    await fire('start');
    // PO 2026-12-18: Hide UI (H) also took the cab frame away; the frame is part of the vehicle, only HUD overlays hide.
    const frameShown = await page.evaluate(() => {
      document.body.classList.add('ui-hidden');
      const frame = document.querySelector('.apc-frame:not([hidden])');
      const visible = !!frame && getComputedStyle(frame).display !== 'none' && !!(frame as HTMLElement).offsetParent === false;
      const hud = document.querySelector('[data-testid=minigun-heat]');
      const hudHidden = !hud || getComputedStyle(hud).display === 'none' || !(hud as HTMLElement).offsetParent;
      document.body.classList.remove('ui-hidden');
      return { visible, hudHidden, exists: !!frame };
    });
    expect(frameShown.exists, 'cab frame exists').toBe(true);
    expect(frameShown.visible, 'cab frame stays under Hide UI').toBe(true);
    expect(frameShown.hudHidden, 'HUD overlays hide under Hide UI').toBe(true);
    // Real W over the culvert ramp (x -320), then fire again.
    const carX = () => page.evaluate(() => window.__SS__!.query({ kind: 'vehicle' }).find(v => v.vehicle?.driver != null)?.transform.x ?? -1e9);
    await page.keyboard.down('KeyW');
    for (let i = 0; i < 1200 && (await carX()) < -300; i++) await page.waitForTimeout(50);
    await page.keyboard.up('KeyW');
    await fire('after-ramp');
    // Checkpoint restore: save the checkpoint here, drive on, restore.
    await page.evaluate(() => {
      const a = window.__SS__!;
      a.missions.checkpoint('mid-crossing');
      a.missions.restore('mid-crossing');
    });
    await page.waitForTimeout(500);
    await expect(heat).toBeVisible();
    await fire('after-restore');
  });
}
