/** PO 11-29 (L2 P1): Fire Station 3 keeps one sign and a stable roof while the courier walks past; the fire engine keeps a
 * closed roof with the crew and courier aboard. Real L2 load, follow camera, HIGH then LOW, both backends, zoom 1 and 1.5.
 * Usage: SCENE_PORT=5461 TIER=high npx tsx tools/qa/l2-roof-sign-capture.ts webgl2 (one backend/tier per run fits the 10-min
 * browser reservation; TRUCK=0 skips the ride). */
import { mkdirSync, writeFileSync } from 'node:fs';
import { SceneSession, stopServer } from '../scenelab/session';
import { stationPoint } from '../../src/levels/L2/data';

type Game = import('../../src/Game').Game;
const out = process.env.OUT ?? 'test-results/l2-roof-sign';
const backends = (process.argv.slice(2).length ? process.argv.slice(2) : ['webgl2', 'webgpu']) as ('webgl2' | 'webgpu')[];
const rows: unknown[] = [];
// Station-local walk past the bays (x out of the bays, z along the facade): apron, inside the bay, apron far end, street.
const walk: [string, number, number][] = [['apron-south', 3.6, -6], ['bay', 0, -1.2], ['apron-mid', 3.6, 0], ['apron-north', 3.6, 5], ['street', 9, 0]];
try {
  for (const backend of backends) for (const tier of (process.env.TIER ? [process.env.TIER] : ['high', 'low']) as ('high' | 'low')[]) {
    const session = new SceneSession({ tier, backend, viewport: { width: 1280, height: 720 }, query: { ui: '1' } });
    const dir = `${out}/${backend}-${tier}`; mkdirSync(dir, { recursive: true });
    try {
      await session.open();
      await session.page.evaluate(async () => {
        const a = window.__SS__!;
        a.settings.set({ quality: a.getState().render.quality });
        await a.loadLevel('L2', { seed: 1, progression: 'L2-default' });
        a.missions.begin(); a.pause(); a.inspect.enable(false); a.camera.follow(); a.cheats.god(true);
        const style = document.createElement('style'); style.textContent = '.mission-subtitle { visibility: hidden !important; }'; document.head.append(style);
        document.documentElement.setAttribute('data-scene-hud', '');
        document.querySelectorAll('#hud,.hud').forEach(n => n.setAttribute('data-scene-hud', ''));
      });
      const shot = async (name: string, extra: () => unknown = () => null) => {
        for (const zoom of [1, 1.5]) {
          const detail = await session.page.evaluate(async zoom => {
            const a = window.__SS__!, g = (window.__SCENE__ as unknown as { game: Game }).game;
            a.camera.zoom(zoom); await a.step(2); await a.screenshotReady();
            const d = g.view.labProbes().districts as unknown as { lodBatches: { id: string; refs: { userData: Record<string, unknown> }[] }[]; getState(): { signs: string[]; signVisibility: unknown } } | undefined;
            const station = d?.lodBatches.filter(e => e.id === 'bld.fire-station').flatMap(e => e.refs.map(r => ({ roofHidden: !!r.userData.roofHidden, occluder: !!r.userData.occluder }))) ?? [];
            const l2 = g.world.missions!.state.l2!, truck = a.getState().render.vehicles.find(v => v.id === l2.truckId);
            const p = g.world.entities.get(1)!.transform;
            return { tick: g.world.tick, courier: [p.x, p.z], station, signs: d?.getState().signs ?? [], phase: l2.phase, seated: l2.seated,
              truckOccupants: (truck as { occupants?: unknown[] } | undefined)?.occupants?.length ?? 0 };
          }, zoom);
          const file = `${dir}/${name}-z${zoom}.png`;
          await session.page.screenshot({ path: file });
          rows.push({ backend, tier, name, zoom, ...detail, extra: extra(), file });
        }
      };
      for (const [name, lx, lz] of walk) {
        const [x, z] = stationPoint(lx, lz);
        await session.page.evaluate(async ({ x, z }) => { const a = window.__SS__!; a.teleport(1, { x, z }); await a.step(20); }, { x, z });
        await shot(`station-${name}`);
      }
      if (process.env.TRUCK === '0') continue;
      const state = () => session.page.evaluate(() => {
        const g = (window.__SCENE__ as unknown as { game: Game }).game;
        return { tick: g.world.tick, l2: g.world.missions!.state.l2! };
      });
      const wait = (n: number) => session.page.evaluate(n => window.__SS__!.step(n), n);
      let s = await state();
      while (!s.l2.alarmAt && s.tick < 40 * 60) { await wait(30); s = await state(); }
      if (!s.l2.alarmAt) throw new Error(`${tier}: station alarm did not fire`);
      await session.page.evaluate(() => {
        const g = (window.__SCENE__ as unknown as { game: Game }).game, board = g.world.missions!.def.anchors['l2-board'];
        window.__SS__!.teleport(1, { x: board.x, z: board.z });
      });
      await wait(2);
      await session.page.evaluate(() => window.__SS__!.input.set({ interact: true }));
      for (let i = 0; i < 50 && !(await state()).l2.boardingAt; i++) await wait(1);
      await session.page.evaluate(() => window.__SS__!.input.clear());
      s = await state();
      if (!s.l2.boardingAt) throw new Error(`${tier}: l2-board interaction did not start boarding`);
      while (s.l2.phase === 'alarm' && s.tick - (s.l2.boardingAt ?? s.tick) < 600) { await wait(10); s = await state(); }
      if (s.l2.phase !== 'ride') throw new Error(`${tier}: truck did not depart (${s.l2.phase})`);
      await wait(60); await shot('truck-ride-early');
      await wait(420); await shot('truck-ride-late');
      s = await state();
      while (s.l2.phase !== 'arrived' && s.tick < s.l2.departAt + 2400) { await wait(20); s = await state(); }
      await wait(30); await shot('truck-arrived');
      if (session.errors.length) throw new Error(session.errors.join('\n'));
    } finally { await session.close(); }
  }
} finally { stopServer(); mkdirSync(out, { recursive: true }); writeFileSync(`${out}/receipt-${backends.join('-')}-${process.env.TIER ?? 'all'}.json`, JSON.stringify(rows, null, 2)); }
