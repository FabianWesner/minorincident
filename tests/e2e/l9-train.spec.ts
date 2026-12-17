import { mkdirSync } from 'node:fs';
import { boot, expect, test, testUrl } from './fixtures';

// l9-train (PO 2026-12-17: "A burning, wrecked train that just keeps going in a circle ... if I get in its way, it will run me over
// and shove me aside, and do heavy damage to my car"): frame strip test-results/l9-train/*.png from fixed outside cameras, the game
// running in real time (fire, smoke and sparks only advance on the render clock): the train burning on its loop, the road crossing
// (x 245) with its signals flashing and the APC parked on the rails, and the hit. Timeline from trainCars(tick)
// (src/levels/L9/driving/trainLoop.ts): the nose reaches the road crossing on the east leg at tick 613.
test.use({
  launchOptions: {
    args:
      process.platform === 'darwin'
        ? ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu']
        : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  },
  viewport: { width: 960, height: 540 },
});

type Pose = { position: [number, number, number]; target: [number, number, number] };

test('L9 burning train: loop, crossing warning, APC shoved with heavy damage @l9-train', async ({ page }) => {
  test.setTimeout(300_000);
  const dir = 'test-results/l9-train';
  mkdirSync(dir, { recursive: true });
  await boot(page, testUrl.replace('quality=high', `quality=${process.env.L9_QUALITY ?? 'high'}`));
  const carId = await page.evaluate(async () => {
    const a = window.__SS__!;
    await a.loadLevel('L9', { seed: 1 });
    a.pause();
    a.missions.begin();
    a.cheats.god(true);
    await a.step(10);
    const car = a.query({ kind: 'vehicle' }).find(v => v.vehicle?.driver != null)!;
    a.levelTool('crossing-place-apc')(246, -331, 0);
    await a.step(2);
    return car.id;
  });
  const state = () =>
    page.evaluate(id => {
      const a = window.__SS__!;
      const car = a.query({ kind: 'vehicle' }).find(v => v.id === id)!;
      return { tick: a.tick(), x: car.transform.x, z: car.transform.z, hp: car.health.current / car.health.max };
    }, carId);
  const at = await state();
  expect(Math.abs(at.x - 246), 'APC on the road crossing').toBeLessThan(2);
  const camera = (pose: Pose) => page.evaluate(p => window.__SS__!.camera.cinematic(p, true), pose);
  // Run in real time until `tick`, then shoot.
  const runTo = async (tick: number) => {
    await page.evaluate(() => window.__SS__!.resume());
    for (let i = 0; i < 2000 && (await page.evaluate(() => window.__SS__!.tick())) < tick; i++) await page.waitForTimeout(16);
  };
  const shoot = (name: string) => page.screenshot({ path: `${dir}/${name}.png` });
  // 1) The train on its south edge, burning, the road behind (tick ~372: cars at x 160-206, z -375).
  await camera({ position: [170, 9, -352], target: [185, 2, -375] });
  await runTo(372);
  await shoot('1-train-loop');
  // 2) The crossing: signals flash 9 s before the nose arrives; the APC sits on the rails.
  await camera({ position: [228, 7, -318], target: [245, 2, -340] });
  await runTo(480);
  await shoot('2-crossing-warning');
  // 3) The hit, real time, a frame every ~0.1 s from 0.5 s before contact.
  await camera({ position: [272, 9, -318], target: [247, 1, -333] });
  await runTo(575);
  for (let i = 0; i < 16; i++) {
    await shoot(`3-hit-${String(i).padStart(2, '0')}`);
    await page.waitForTimeout(60);
  }
  await runTo(700);
  const after = await state();
  console.log(JSON.stringify({ before: at, after }));
  expect(after.hp, 'heavy hull damage').toBeLessThan(at.hp - 0.2);
  expect(Math.abs(after.x - 245), 'shoved off the rails').toBeGreaterThan(2.5);
  // 4) Wider: the train running on up the east leg, fire and smoke trailing.
  await camera({ position: [215, 16, -250], target: [245, 2, -285] });
  await runTo(900);
  await shoot('4-train-east-leg');
  await page.evaluate(() => window.__SS__!.pause());
});
