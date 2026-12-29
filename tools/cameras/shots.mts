/** Pictures of a level from the three cameras, and the proof that a camera changes nothing in the simulation.
 *   npx tsx tools/cameras/shots.mts pictures L1 OUT [spot ...]     game, behind and eyes at every spot of spots.json
 *   npx tsx tools/cameras/shots.mts same L1                        the same input under each camera: state hashes must agree
 *   npx tsx tools/cameras/shots.mts play L1 OUT                    real keys and mouse at real speed, with the numbers of the walk
 * Needs `npx vite --config tools/cameras/vite.config.ts --configLoader runner` on port 4391 (or CAMERAS_URL). */
import { mkdirSync, readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import type { Game } from '../../src/game/Game';
import type { PerspectiveMode } from '../../src/render/game/heroPose';
import { browser } from '../filmlab/serve';

interface Spot { name: string; at: [number, number]; degrees: number; pitch?: number; checkpoint?: string; ticks?: number; note?: string }
type Lab = { __SCENE__: { game: Game } };
const [what, level, out = '', ...only] = process.argv.slice(2);
const origin = process.env.CAMERAS_URL ?? 'http://127.0.0.1:4391';
const quality = process.env.QUALITY ?? 'high';
const modes: PerspectiveMode[] = ['game', 'behind', 'eyes'];

async function enter(page: Page, checkpoint?: string) {
  await page.goto(`${origin}/?test=1&scenelab&renderer=webgl&dpr=1&quality=${quality}&audio=muted&seed=1&ui=1&cameras=1`);
  await page.waitForFunction(() => Boolean(window.__SS__), undefined, { timeout: 180_000 });
  await page.evaluate(
    async ([id, at]) => {
      const a = window.__SS__!;
      await a.ready;
      a.pause();
      await a.loadLevel(id!, { seed: 1, ...(at ? { checkpoint: at } : {}) } as never);
      a.pause();
      if (a.missions.state()?.phase === 'briefing') a.missions.begin();
      a.cheats.god(true);
      await a.step(5);
    },
    [level, checkpoint] as const,
  );
}
const choose = (page: Page, mode: PerspectiveMode, heading?: number, pitch?: number) =>
  page.evaluate(
    async ([m, h, p]) => {
      const { game } = (window as unknown as Lab).__SCENE__,
        a = window.__SS__!,
        view = game.view.view;
      view.perspective!.choose(m);
      await a.step(2);
      const look = view.look;
      if (look && h !== undefined) look.turn(h - look.heading, (p ?? 0.1) - look.pitch);
      await a.step(45);
      await a.screenshotReady();
    },
    [mode, heading, pitch] as const,
  );

async function pictures(page: Page) {
  mkdirSync(out, { recursive: true });
  const spots = (JSON.parse(readFileSync(new URL('./spots.json', import.meta.url), 'utf8')) as Record<string, Spot[]>)[level].filter(
    s => !only.length || only.includes(s.name),
  );
  let entered: string | undefined | null = null;
  for (const spot of spots) {
    if (entered !== spot.checkpoint) await enter(page, spot.checkpoint);
    entered = spot.checkpoint;
    for (const mode of modes) {
      await page.evaluate(
        async ([x, z]) => {
          window.__SS__!.teleport('player', { x, z });
          await window.__SS__!.step(3);
        },
        spot.at,
      );
      await choose(page, mode, (spot.degrees * Math.PI) / 180, spot.pitch);
      const data = await page.evaluate(() => {
        const { game } = (window as unknown as Lab).__SCENE__,
          v = game.view.view,
          p = game.world.entities.get(1)!.transform;
        return { at: [p.x, p.z].map(n => +n.toFixed(1)), away: +v.camera.position.distanceTo(v.focus).toFixed(2), triangles: game.view.renderer.info.render.triangles, draws: game.view.renderer.info.render.drawCalls, errors: game.view.renderErrors };
      });
      await page.screenshot({ path: `${out}/${level}-${spot.name}-${mode}.jpg`, type: 'jpeg', quality: 86 });
      console.log(level, spot.name, mode, JSON.stringify(data));
    }
  }
}

async function same(page: Page) {
  const rows: string[] = [];
  for (const mode of modes) {
    await enter(page);
    rows.push(
      await page.evaluate(async m => {
        const { game } = (window as unknown as Lab).__SCENE__,
          a = window.__SS__!;
        a.cheats.god(false);
        game.view.view.perspective!.choose(m);
        const modulePath = '/src/sim/world/stateHash.ts';
        const { stateHash } = (await import(modulePath)) as typeof import('../../src/sim/world/stateHash');
        const hashes: string[] = [];
        for (let i = 0; i < 12; i++) {
          const turn = i * 0.7,
            move = { x: Math.cos(turn), z: Math.sin(turn) };
          a.input.set({ move, aim: move, strafe: true, left: { down: i % 3 === 1, held: i % 3 === 1, up: false } } as never);
          await a.step(60);
          hashes.push(stateHash(game.world.getState()));
        }
        return hashes.join(' ');
      }, mode),
    );
    console.log(level, mode, rows.at(-1));
  }
  console.log(new Set(rows).size === 1 ? 'SAME simulation under all three cameras' : 'DIFFERENT');
  if (new Set(rows).size !== 1) process.exitCode = 1;
}

async function play(page: Page) {
  mkdirSync(out, { recursive: true });
  await enter(page);
  const read = (label: string) =>
    page
      .evaluate(() => {
        const { game } = (window as unknown as Lab).__SCENE__,
          v = game.view.view,
          p = game.world.entities.get(1)!.transform,
          f = game.world.inputFrame,
          n = (x?: number) => (x === undefined ? null : +x.toFixed(2));
        return { mode: v.perspective!.mode, x: n(p.x), z: n(p.z), yaw: n(p.yaw), heading: n(v.look?.heading), pitch: n(v.look?.pitch), move: [n(f.move.x), n(f.move.z)], aim: f.aim && [n(f.aim.x), n(f.aim.z)], point: f.aimPoint && [n(f.aimPoint.x), n(f.aimPoint.z)], attack: !!f.mouseAttack, locked: !!document.pointerLockElement, eye: !!v.eye, hidden: v.hideBody };
      })
      .then(r => console.log(label, JSON.stringify(r)));
  await page.evaluate(() => {
    window.__SS__!.missions.state();
    window.__SS__!.resume();
  });
  await page.mouse.move(640, 400);
  let n = 0;
  const shot = (name: string) => page.screenshot({ path: `${out}/${level}-play-${++n}-${name}.jpg`, type: 'jpeg', quality: 86 });
  const wait = (ms: number) => page.waitForTimeout(ms);
  await read('start');
  for (const mode of ['behind', 'eyes']) {
    await page.keyboard.press('KeyV');
    await wait(150);
    await shot(mode + '-glide');
    await wait(700);
    await read(mode);
    await page.keyboard.down('KeyW');
    await wait(900);
    await read(mode + ' W');
    await page.mouse.move(640 + (mode === 'behind' ? 300 : 0), 400, { steps: 12 });
    await wait(300);
    await read(mode + ' W, mouse right');
    await shot(mode + '-walk');
    await page.keyboard.up('KeyW');
    await page.keyboard.down('KeyA');
    await wait(600);
    await read(mode + ' A');
    await page.keyboard.up('KeyA');
    await page.mouse.down();
    await wait(120);
    await read(mode + ' click');
    await shot(mode + '-blow');
    await page.mouse.up();
    await wait(600);
  }
  await page.keyboard.press('KeyV');
  await wait(900);
  await read('game again');
  await shot('game-again');
}

const b = await browser([], what === 'pictures' ? 'normal' : 'short');
try {
  const page = await b.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => console.log('PAGE ERROR', String(e.stack ?? e).slice(0, 600)));
  page.on('console', m => m.type() === 'error' && console.log('CONSOLE', m.text().slice(0, 400)));
  await { pictures, same, play }[what as 'pictures']!(page);
} finally {
  await b.close();
}
