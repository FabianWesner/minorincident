/**
 * Placement/road look capture (PO L10 6cfd8e02): the real game level at named spots, HIGH quality, zoom 1.5 (and 1), canvas only.
 * Usage: CAPTURE_OUT=dir CAPTURE_LEVEL=L10 CAPTURE_SPOTS='[{"name":"x","x":1918,"z":24}]' npx tsx tools/qa/placement-capture.mts
 * One browser context, released at the end. Run through `sh tools/e2e-lock.sh` (pool).
 */
import { mkdirSync } from 'node:fs';
import { SceneSession, stopServer } from '../scenelab/session';

const out = process.env.CAPTURE_OUT!;
const level = process.env.CAPTURE_LEVEL ?? 'L10';
const spots = JSON.parse(process.env.CAPTURE_SPOTS ?? '[]') as { name: string; x: number; z: number; zoom?: number }[];
const zooms = (process.env.CAPTURE_ZOOMS ?? '1.5').split(',').map(Number);
mkdirSync(out, { recursive: true });
const session = new SceneSession({
  backend: (process.env.CAPTURE_BACKEND as 'webgpu' | 'webgl2') ?? 'webgpu',
  tier: 'high',
  viewport: { width: 1280, height: 720 },
  seed: 1,
});
try {
  await session.open();
  await session.page.evaluate(async id => {
    await window.__SS__!.loadLevel(id as never);
    window.__SS__!.missions.begin();
    window.__SS__!.pause();
  }, level);
  await session.page.addStyleTag({ content: '#hud, .menus, [data-ui], .hud-root { display: none !important }' });
  for (const spot of spots)
    for (const zoom of zooms) {
      await session.page.evaluate(
        async ([x, z, zoom]) => {
          const ss = window.__SS__!;
          ss.teleport('player', { x, z });
          ss.camera.follow();
          ss.camera.zoom(zoom);
          await ss.step(30);
          await ss.screenshotReady();
        },
        [spot.x, spot.z, spot.zoom ?? zoom] as [number, number, number],
      );
      await session.page.locator('canvas').first().screenshot({ path: `${out}/${spot.name}-z${zoom}.png`, type: 'png' });
    }
} finally {
  await session.close();
  stopServer();
}
