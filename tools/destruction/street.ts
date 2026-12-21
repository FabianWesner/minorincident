import scenes from './scenes.json' with { type: 'json' };
import { SceneSession, stopServer } from '../scenelab/session';
import { mkdirSync } from 'node:fs';
const session = new SceneSession({ tier: 'high', backend: 'webgl2', viewport: { width: 1120, height: 630 } });
const dir = 'test-results/scenery';
mkdirSync(dir, { recursive: true });
try {
  await session.open();
  const page = session.page;
  await page.evaluate(async ({ level, x, z }) => {
    const api = window.__SS__!;
    await api.loadLevel(level, { seed: 1 });
    api.missions.begin();
    api.pause();
    api.camera.cinematic({ position: [x + 8.5, 12, z + 15.5], target: [x, 3.8, z] }, true);
    await api.screenshotReady();
  }, scenes.street);
  await page.addStyleTag({ content: 'body *:not(canvas){visibility:hidden!important} canvas{visibility:visible!important}' });
  for (let i = 0; i < 126; i++) {
    await page.evaluate(
      ({ i, x, z }) => {
        const g = window.__SCENE__!.game;
        if (i === 6 || i === 60 || i === 73)
          g.world.systems.explosions!.blast(
            'explosion.rocket',
            { x: x + (i === 60 ? 2.45 : 0), z: z + 0.36 },
            { actionId: 'weapon.rocket-launcher', damage: false, height: 1.55 },
          );
        g.view.frame((i >= 29 && i < 57) || i > 96 ? 0.62 : 0.1);
        g.view.update(1);
      },
      { i, ...scenes.street },
    );
    if ([3, 56, 70, 124].includes(i)) {
      console.log(
        i,
        await page.evaluate(() => JSON.stringify(window.__SCENE__!.game.world.systems.combat!.scenery.damage?.snapshot()).slice(0, 440)),
      );
      await page.screenshot({ path: dir + '/street' + i + '.jpg', type: 'jpeg', quality: 90 });
    }
    if (process.argv.includes('--reel'))
      await page.screenshot({ path: dir + '/s' + String(i).padStart(3, '0') + '.jpg', type: 'jpeg', quality: 88 });
    else await page.waitForTimeout(38);
  }
  if (session.errors.length) throw Error(session.errors.join('\n'));
} finally {
  await session.close();
  stopServer();
}
