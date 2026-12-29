import scenes from './scenes.json' with { type: 'json' };
import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { SceneSession, stopServer } from '../scenelab/session';
import { matrix } from './matrix';

const dir = 'test-results/scenery',
  out = 'docs/reports/astra-destruction';
mkdirSync(dir, { recursive: true });
const session = new SceneSession({ tier: 'high', backend: 'webgl2', viewport: { width: 1120, height: 630 } });
let index = 0;
async function capture({ level, subject, x, z, radius, frames }: (typeof scenes.shots)[number]) {
  const page = session.page;
  await page.evaluate(
    async ({ level, x, z, radius }) => {
      const api = window.__SS__!;
      await api.loadLevel(level, { seed: 1 });
      api.missions.begin();
      api.pause();
      const r = radius,
        a = Math.PI * 0.3;
      api.camera.cinematic(
        { position: [x + r * Math.sin(a) * 0.39, 1 + r * Math.cos(a), z + r * Math.sin(a) * 0.92], target: [x, 1.25, z] },
        true,
      );
      await api.screenshotReady();
      window.__SCENE__!.game.view.labControls().staging.districts!.scenery.reset();
    },
    { level, x, z, radius },
  );
  await page.addStyleTag({ content: 'body *:not(canvas){visibility:hidden!important} canvas{visibility:visible!important}' });
  await session.screenshot(`${dir}/${level}-before.png`);
  for (let frame = 0; frame < frames; frame++) {
    await page.evaluate(
      ({ subject, x, z, frame }) => {
        const game = window.__SCENE__!.game;
        const feed = game.world.systems.combat!.scenery;
        if (subject === 'fence') {
          if (frame === 7)
            game.world.systems.explosions!.blast(
              'explosion.rocket',
              { x, z: z + 0.25 },
              { actionId: 'weapon.rocket-launcher', height: 1.02, damage: false },
            );
        } else {
          if (frame >= 6 && frame < 20)
            feed.ray(
              'weapon.army-mg',
              { x: x - 2.6 + (frame - 6) * 0.152, y: 1.12 + (frame - 6) * 0.055, z: z + 2.25 },
              { x: 0, z: -1 },
              4,
            );
          if (frame === 27)
            for (let i = 0; i < 9; i++) feed.ray('weapon.shotgun', { x: x + 0.48, y: 1.28, z: z + 2.55 }, { x: (i - 4) * 0.048, z: -1 }, 5);
          if (frame === 42) feed.ray('weapon.fire-axe', { x: x + 1.66, y: 1.32, z: z + 1.37 }, { x: 0, z: -1 }, 2.1);
        }
        game.view.frame(1 / 15);
        game.view.update(1);
      },
      { subject, x, z, frame },
    );
    await page.screenshot({ path: `${dir}/f${String(index++).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 90 });
  }
  console.log(
    level,
    await page.evaluate(() => {
      const view = window.__SCENE__!.game.view.labControls().staging.districts!.scenery;
      return [window.__SS__!.perf().backend, view.stamps.map(s => [s.finish, s.id, s.action])];
    }),
  );
  await page.screenshot({ path: `${out}/${subject}.jpg`, type: 'jpeg', quality: 88 });
}
try {
  await session.open();
  await matrix(session.page, `${out}/matrix.jpg`);
  for (const shot of scenes.shots) await capture(shot);
  console.log('errors', session.errors);
  if (session.errors.length) throw Error('Capture errors');
} finally {
  await session.close();
  stopServer();
}
execFileSync('ffmpeg', [
  '-loglevel',
  'error',
  '-y',
  '-framerate',
  '15',
  '-i',
  dir + '/f%03d.jpg',
  '-frames:v',
  String(index),
  '-c:v',
  'libx264',
  '-threads',
  '2',
  '-crf',
  '21',
  '-pix_fmt',
  'yuv420p',
  '-movflags',
  '+faststart',
  out + '/reel.mp4',
]);
