/**
 * Compares the solid cars of a level with the picture: beside every car, in the three views, is a car drawn where one stands in
 * the way, and is one still standing where the level put it? A car nobody can see and one that was taken away are both findings.
 *   GPU=short GPU_NAME="ghost cars" node --import tsx tools/qa/ghost-cars.mts --dist DIR[,DIR] --out DIR [--late 6000] [--cars 6] [--shots] L2 …
 * DIR: a build with VITE_QA_HOOKS=1; whatever the first lacks is taken from the next. `--late`: ticks the bot plays before a second look.
 * `--beat`: every car first takes three hits as hard as the fire axe's. `--car ID`: only this placement. Ends with 1 when it finds one.
 */
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import type { InstancedMesh, Mesh, Object3D } from 'three';
import type { Game } from '../../src/game/Game';
import type { SSTestApi } from '../../src/debug/testApi';
import { browser } from '../filmlab/serve';

const args = process.argv.slice(2);
const arg = (name: string, otherwise: string) => {
  const i = args.indexOf('--' + name);
  return i < 0 ? otherwise : args.splice(i, 2)[1];
};
const flag = (name: string) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && !!args.splice(i, 1);
};
const dirs = arg('dist', 'dist').split(','), out = arg('out', 'test-results/ghost-cars'), late = Number(arg('late', '0')), most = Number(arg('cars', '6')), only = arg('car', ''), shots = flag('shots'), beat = flag('beat');
mkdirSync(out, { recursive: true });
const types: Record<string, string> = { '.js': 'text/javascript', '.html': 'text/html', '.webp': 'image/webp', '.png': 'image/png', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const server = createServer((q, r) => {
  const path = decodeURIComponent(q.url!.split('?')[0]), file = dirs.map(d => join(d, path === '/' ? 'index.html' : path)).find(f => existsSync(f) && statSync(f).isFile());
  if (!file) return void r.writeHead(404).end();
  r.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream');
  createReadStream(file).pipe(r);
});
await new Promise<void>(r => server.listen(0, '127.0.0.1', r));

type Car = { id: string; asset: string; x: number; z: number; y: number; half: number; solid: boolean; there: boolean; parts: number; cut: string; why: string; seen: boolean };
type Page = { __SS__: SSTestApi; ghost: { game: Game; cars(): Car[]; beside(car: Car): boolean; view(mode: 'game' | 'behind' | 'eyes', car: Car): void; strike(): number } };
/** Runs in the page. */
function install(): void {
  const w = window as unknown as Page, game = (w.__SS__.watchPeople() as unknown as { game: Game }).game;
  const carLike = (id: string) => /^(veh\.|vehicle\.|prop\.l10-.*(sedan|helicopter))/.test(id);
  const solidAt = (x: number, y: number, z: number) => !game.world.solids.clear({ x, y, z }, 0.3, 1, false);
  /** Every mesh of a car that this picture draws, by its middle. */
  const drawn = () => {
    const found: { x: number; y: number; z: number; triangles: number }[] = [], { camera } = game.view.view;
    const M = camera.matrixWorld.constructor as new () => typeof camera.matrixWorld, V = camera.position.constructor as new () => typeof camera.position;
    let root: Object3D = game.view.diagnostics().districts!.lodBatches[0].hero;
    while (root.parent) root = root.parent;
    const walk = (node: Object3D, car: boolean) => {
      if (!node.visible) return;
      const id = String((node.userData.assetId as string | undefined) ?? node.name.replace(/^inst:/, ''));
      car ||= carLike(id);
      const mesh = node as Mesh & InstancedMesh;
      if (car && mesh.isMesh && mesh.geometry) {
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        const range = mesh.geometry.drawRange.count, triangles = Math.min(range, mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3;
        const add = (matrix: InstanceType<typeof M>) => {
          if (Math.abs(matrix.determinant()) < 1e-9) return;
          const p = mesh.geometry.boundingBox!.getCenter(new V() as never).applyMatrix4(matrix);
          found.push({ x: p.x, y: p.y, z: p.z, triangles });
        };
        // The static batches switch `isInstancedMesh` off (StaticInstanceAttributes), but keep the matrices.
        if (mesh.instanceMatrix)
          for (let i = 0; i < mesh.count; i++) {
            const one = new M();
            mesh.getMatrixAt(i, one);
            add(new M().multiplyMatrices(mesh.matrixWorld, one));
          }
        else add(mesh.matrixWorld);
      }
      for (const child of node.children) walk(child, car);
    };
    walk(root, false);
    return found;
  };
  w.ghost = {
    game,
    cars() {
      const { world } = game, meshes = drawn(), cars: Car[] = [], me = world.entities.get(1)!.transform;
      const { camera } = game.view.view, V = camera.position.constructor as new (x: number, y: number, z: number) => typeof camera.position;
      const add = (id: string, asset: string, x: number, y: number, z: number, half: number) => {
        const near = meshes.filter(m => Math.hypot(m.x - x, m.z - z) < half + 0.3 && m.y > y - 0.5 && m.y < y + 4);
        const s = new V(x, y + 0.8, z).project(camera), ahead = new V(x, y + 0.8, z).applyMatrix4(camera.matrixWorldInverse).z < 0;
        let cut = '', why = 'no placement';
        for (const e of game.view.diagnostics().districts?.lodBatches ?? [])
          for (const r of e.refs) {
            if (e.id !== asset || Math.hypot(r.position.x + e.origin[0] - x, r.position.z + e.origin[1] - z) > 0.3) continue;
            if (r.userData.occluder) cut = r.userData.lensOccluder ? 'lens' : 'disc';
            const { propEnabled, destructed, interiorHidden } = r.userData as Record<string, unknown>;
            why = JSON.stringify({ propEnabled, destructed, interiorHidden, in: [e.hero, e.near, e.far].map(g => `${g.references.includes(r)}/${g.visible}/${g.children.length}`), far: Math.round(Math.hypot(camera.position.x - x, camera.position.z - z)) });
          }
        cars.push({
          id, asset, x, y, z, half, cut, why, parts: near.reduce((n, m) => n + m.triangles, 0),
          solid: solidAt(x, Math.max(0.7, y + 0.7), z), there: true, seen: ahead && Math.abs(s.x) < 0.8 && Math.abs(s.y) < 0.95 && Math.hypot(x - me.x, z - me.z) < 45,
        });
      };
      const props = world.systems.props?.items ?? [];
      for (const d of world.systems.districts?.districts ?? [])
        for (const p of d.decay.placements) {
          if (!carLike(p.assetId)) continue;
          const item = props.find(i => i.id === `${d.id}/${p.id}`), at = item?.pose.p ?? [p.position[0] + d.origin[0], p.position[1], p.position[2] + d.origin[1]];
          const half = item ? Math.max(item.half[0], item.half[2]) : 3.5;
          add(p.id, p.assetId, at[0], at[1], at[2], half);
          if (item && !item.body.isEnabled()) cars.at(-1)!.there = false;
        }
      for (const [id, hull] of world.solids.diagnostics().hulls) {
        const t = hull.entity.transform;
        add(`#${id}`, hull.entity.archetype, t.x, t.y, t.z, Math.max(...hull.boxes.map(b => Math.abs(b.x) + b.halfX)));
      }
      return cars;
    },
    beside(car) {
      for (const far of [1.3, 1.8, 2.5, 3.5])
        for (const turn of [1, 3, 0, 2, 1.5, 0.5, 2.5, 3.5]) {
          // From where the car is free: out along the turn until she fits.
          const a = (turn * Math.PI) / 2;
          for (let d = 0.5; d < car.half + 2; d += 0.25) {
            const x = car.x + Math.cos(a) * d, z = car.z + Math.sin(a) * d;
            if (solidAt(x, 0.7, z)) continue;
            if (d > far + car.half) break;
            w.__SS__.teleport('player', { x: car.x + Math.cos(a) * (d + 0.15), z: car.z + Math.sin(a) * (d + 0.15) });
            const me = game.world.entities.get(1)!.transform;
            if (Math.hypot(me.x - car.x, me.z - car.z) < car.half + 3) return true;
            break;
          }
        }
      return false;
    },
    view(mode, car) {
      const { view } = game.view, me = game.world.entities.get(1)!.transform;
      view.perspective?.choose(mode);
      const wanted = Math.atan2(car.z - me.z, car.x - me.x), look = view.look as { heading: number; turn?(right: number, down: number): void } | undefined;
      if (look?.turn) look.turn(wanted - look.heading, 0);
    },
    strike() {
      const { world } = game;
      let n = 0;
      for (const p of world.systems.props?.items ?? [])
        if (carLike(p.assetId))
          for (let i = 0; i < 3; i++) {
            const t = world.entities.get(p.entityId)!.transform;
            world.requireCombat().damage.apply({ sourceId: 1, targetId: p.entityId, attackId: 900_000 + ++n, actionId: 'weapon.fire-axe', origin: { x: t.x, z: t.z + 1.5 }, direction: { x: 0, z: -1 }, base: 67, multiplier: 1, type: 'bullet', knockback: 0, stagger: 0 });
          }
      return n;
    },
  };
}
let bad = 0;
const b = await browser([]);
try {
  const page = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  page.on('pageerror', e => console.log('ERROR', String(e.stack ?? e).slice(0, 500)));
  await page.addInitScript('globalThis.__name = f => f');
  await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/?film&cameras=1&testApi=1&renderer=webgpu&quality=high&audio=muted&dpr=1`);
  await page.waitForFunction('!!window.__SS__', undefined, { timeout: 420_000 });
  await page.evaluate(() => (window as unknown as Page).__SS__.ready);
  for (const level of args) {
    await page.evaluate(id => (window as unknown as Page).__SS__.loadLevel(id, { seed: 1, ...(id === 'L1' ? {} : { progression: `${id}-default` as never }) }), level);
    const begin = page.getByRole('button', { name: /begin mission/i }).first();
    if (await begin.isVisible()) await begin.click();
    await page.evaluate(install);
    await page.evaluate(() => { const s = (window as unknown as Page).__SS__; s.cheats.god(true); s.resume(); });
    for (const moment of late ? ['start', 'late'] : ['start']) {
      if (moment === 'late') {
        const phase = await page.evaluate(async n => {
          const s = (window as unknown as Page).__SS__;
          (window as unknown as Page).ghost.game.view.view.perspective?.choose('game');
          s.bot.start('complete');
          s.pause();
          for (let i = 0, end = performance.now() + 240_000; i < n && performance.now() < end && s.missions.state()?.phase === 'playing'; i += 60) await s.step(60);
          s.bot.stop();
          s.resume();
          return `tick ${s.tick()} ${s.missions.state()?.phase}`;
        }, late);
        console.log(level, 'late:', phase);
      }
      if (beat) console.log(level, 'blows', await page.evaluate(() => (window as unknown as Page).ghost.strike()));
      await page.waitForTimeout(1500);
      const all = await page.evaluate(() => (window as unknown as Page).ghost.cars());
      const gone = all.filter(c => !c.there), here = await page.evaluate(() => { const t = (window as unknown as Page).ghost.game.world.entities.get(1)!.transform; return { x: t.x, z: t.z }; });
      const tour = all.filter(c => !only || c.id === only).sort((p, q) => Math.hypot(p.x - here.x, p.z - here.z) - Math.hypot(q.x - here.x, q.z - here.z)).slice(0, most);
      console.log(level, moment, `${all.length} cars, taken away: ${gone.map(c => `${c.id} (${c.x.toFixed(1)}, ${c.z.toFixed(1)})`).join(', ') || 'none'}`);
      bad += gone.length;
      const missing = new Map<string, string>(), counted = new Set<string>();
      for (const car of tour) {
        if (!(await page.evaluate(c => (window as unknown as Page).ghost.beside(c), car))) { console.log(level, moment, car.id, 'no room beside it'); continue; }
        for (const mode of ['game', 'behind', 'eyes'] as const) {
          await page.evaluate(([m, c]) => (window as unknown as Page).ghost.view(m as 'game', c as Car), [mode, car]);
          await page.waitForTimeout(550);
          await page.evaluate(([m, c]) => (window as unknown as Page).ghost.view(m as 'game', c as Car), [mode, car]);
          await page.waitForTimeout(350);
          for (const c of await page.evaluate(() => (window as unknown as Page).ghost.cars())) {
            if (!c.seen) continue;
            counted.add(c.id);
            if (c.solid && c.there && c.parts < 100) missing.set(`${mode} ${c.id}`, `${c.asset} at ${c.x.toFixed(1)}, ${c.z.toFixed(1)}: stands in the way, ${c.parts} triangles drawn ${c.why}`);
            if (c.id === car.id && c.cut) console.log(level, moment, mode, c.id, 'opened:', c.cut);
          }
          const picture = await page.screenshot({ type: 'jpeg', quality: 80, timeout: 120_000 });
          if (shots) writeFileSync(`${out}/${level}-${moment}-${car.id.replace(/[^\w-]+/g, '_')}-${mode}.jpg`, picture);
          // A street the mission has not opened is black: whatever is counted there proves nothing.
          if (mode !== 'eyes' && picture.length < 60_000) console.log(level, moment, mode, car.id, 'BLACK PICTURE, nothing proved');
        }
      }
      console.log(level, moment, `${tour.length} visited, ${counted.size} cars looked at, not drawn: ${missing.size || 'none'}`);
      for (const [key, what] of missing) console.log('  ', key, what);
      bad += missing.size;
    }
  }
} finally {
  await b.close();
  server.close();
}
process.exit(bad ? 1 : 0);
