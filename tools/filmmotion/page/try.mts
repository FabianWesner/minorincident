// Plays with the page through a real mouse, headless, and takes pictures: node --import tsx tools/filmmotion/page/try.mts
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, open, serve } from '../../filmlab/serve';
import { locked } from '../../filmqa/children';

const dir = '/Users/wesner/Workspace/mi-pixar/motion/page';
mkdirSync(dir, { recursive: true });
const { origin, close } = await serve(0, dirname(fileURLToPath(import.meta.url))), b = await browser();
try {
  const page = await b.newPage({ viewport: { width: 1280, height: 800 } }), errors = await open(page, `${origin}/?ratio=1&${process.argv[2] ?? ''}`);
  await page.evaluate(locked());
  let n = 0;
  const shot = async (name: string) => void (await page.screenshot({ path: `${dir}/${String(n++).padStart(2, '0')}-${name}.jpg`, type: 'jpeg', quality: 85 }));
  /** Where a joint is on the screen. */
  const where = (bone: string) => page.evaluate(bone => {
    const { lab } = window as any, v = lab.me.model.bone(bone).getWorldPosition(new lab.eye.to.constructor()).project(lab.camera);
    return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
  }, bone);
  const drag = async (bone: string, dx: number, dy: number, name: string, hold = 500) => {
    const p = await where(bone);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + dx, p.y + dy, { steps: 12 });
    await page.waitForTimeout(hold);
    await shot(name);
    await page.mouse.up();
  };
  const state = () => page.evaluate(() => { const f = (window as any).lab.me.figure; return { mode: f.mode, foe: (window as any).lab.foe?.figure.mode, x: f.intent.x.toFixed(2), z: f.intent.z.toFixed(2), meter: document.querySelector('#meter')!.textContent }; });
  await page.waitForTimeout(1200);
  await shot('start'); console.warn(JSON.stringify(await state()));
  await drag('handL', 110, -90, 'hand');
  await page.waitForTimeout(700);
  await drag('head', -60, 10, 'head');
  await page.waitForTimeout(900);
  await drag('footR', 60, -150, 'foot'); console.warn(JSON.stringify(await state()));
  await page.waitForTimeout(600); await shot('after-foot');
  await page.waitForTimeout(3500); console.warn(JSON.stringify(await state()));
  await page.mouse.click(330, 560); await page.waitForTimeout(700); await shot('walk');
  await page.mouse.move(860, 420); await page.mouse.down(); await page.waitForTimeout(1100); await shot('run'); await page.mouse.up(); console.warn(JSON.stringify(await state()));
  await page.getByRole('button', { name: 'Forehand' }).click(); await page.waitForTimeout(190); await shot('bat');
  await page.waitForTimeout(700);
  await page.locator('aside button', { hasText: 'Zombie' }).nth(1).click(); await page.waitForTimeout(3500); await shot('foe');
  await page.getByRole('button', { name: 'Forehand' }).click(); await page.waitForTimeout(280); await shot('foe-hit'); await page.waitForTimeout(300); await shot('foe-after'); await page.waitForTimeout(400); await page.getByRole('button', { name: 'Shoot' }).click(); await page.waitForTimeout(600); await page.getByRole('button', { name: 'Shoot' }).click(); await page.waitForTimeout(120); await shot('shot'); await page.waitForTimeout(700);
  await page.getByRole('button', { name: 'Attacks' }).click(); await page.waitForTimeout(1500); await shot('attack1'); await page.waitForTimeout(500); await shot('attack2'); console.warn(JSON.stringify(await state()));
  await page.getByRole('button', { name: 'Blast' }).click(); await page.waitForTimeout(350); await shot('blast'); await page.waitForTimeout(4500); await shot('later'); console.warn(JSON.stringify(await state()));
  await page.getByRole('button', { name: 'Left arm' }).click(); await page.waitForTimeout(700); await shot('arm-off');
  await page.getByRole('button', { name: /^(Left leg|Leg)$/ }).last().click(); await page.waitForTimeout(4500); await page.mouse.click(400, 600); await page.waitForTimeout(1500); await shot('crawl'); console.warn(JSON.stringify(await state()));
  await page.getByRole('button', { name: 'Heal' }).click(); await page.waitForTimeout(1200); await shot('healed'); console.warn(JSON.stringify(await state()));
  if (errors.length) console.warn('ERRORS:\n' + [...new Set(errors)].join('\n').slice(0, 3000));
} finally {
  await b.close();
  close();
}
