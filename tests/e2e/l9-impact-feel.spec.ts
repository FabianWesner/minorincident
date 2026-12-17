import { mkdirSync } from 'node:fs';
import { boot, expect, test, testUrl } from './fixtures';

// l9-impact-feel (PO 2026-12-17: "when I knock things over ... it of course has to bang loudly. And at best, the things should just go
// flying"): real keyboard driving from the L9 start through the barricades at x -468 in the cab. Saves a frame strip
// (test-results/l9-impact-feel/frame-*.png: prop mid-air, camera jolt) and checks the audio log for the layered crash cues.
test.use({
  launchOptions: {
    args:
      process.platform === 'darwin'
        ? ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required']
        : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  },
  viewport: { width: 960, height: 540 },
});

test('L9 cab: ramming the barricades throws them, jolts the cab and plays the crash layers @l9-impact', async ({ page }) => {
  test.setTimeout(300_000);
  const dir = 'test-results/l9-impact-feel';
  mkdirSync(dir, { recursive: true });
  // Audio on (not muted) so the cue log records what the graph actually plays.
  await boot(page, testUrl.replace('quality=high', `quality=${process.env.L9_QUALITY ?? 'high'}`).replace('&audio=muted', '') + '&ui=1');
  await page.evaluate(async () => {
    const a = window.__SS__!;
    await a.loadLevel('L9', { seed: 1 });
    await a.audio.unlock();
    a.pause();
    a.missions.begin();
    a.cheats.god(true);
    await a.step(30);
    a.audio.clearLog();
    a.resume();
  });
  await expect(page.getByTestId('minigun-heat')).toBeVisible({ timeout: 60_000 });
  const impacts = () =>
    page.evaluate(() =>
      window.__SS__!.events(0)
        .filter(e => e.type === 'prop.impact' && e.impulse >= 20)
        .map(e => e.tick),
    );
  // Real W from the start line; at 20 m before the barricades (x -468) the clock pauses and the frames are stepped 4 ticks apart.
  await page.keyboard.down('KeyW');
  const carX = () => page.evaluate(() => window.__SS__!.query({ kind: 'vehicle' }).find(v => v.vehicle?.driver != null)?.transform.x ?? -1e9);
  for (let i = 0; i < 300 && (await carX()) < -488; i++) await page.waitForTimeout(30);
  await page.evaluate(() => window.__SS__!.pause());
  const shots: string[] = [];
  for (let i = 0; i < 24; i++) {
    await page.evaluate(() => window.__SS__!.step(4));
    const path = `${dir}/frame-${String(i).padStart(2, '0')}.png`;
    await page.screenshot({ path });
    shots.push(path);
  }
  await page.evaluate(() => window.__SS__!.resume());
  await page.waitForTimeout(500);
  await page.keyboard.up('KeyW');
  const first = (await impacts())[0] ?? 0;
  const cues = await page.evaluate(() => window.__SS__!.audio.snapshot().cues.map(c => JSON.stringify(c)));
  const joined = cues.join('\n');
  expect(first, 'a barricade was rammed').toBeGreaterThan(0);
  for (const cue of ['prop.wood', 'prop.break', 'impact.thump', 'vehicle.crash']) expect(joined, `${cue} played`).toContain(cue);
  expect(shots.length).toBe(24);
});
