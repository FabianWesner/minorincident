import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { SceneSession, stopServer } from '../../scenelab/session';
import type { Game } from '../../../src/Game';

const out = 'test-results/f12-porows/mega-bar';
mkdirSync(out, { recursive: true });
const captures: { tier: 'high' | 'low'; cureInstalled: boolean; file: string; sha256: string; worldBars: number; bossHudHidden: boolean; mega: unknown }[] = [];
for (const tier of ['high', 'low'] as const) {
  const session = new SceneSession({ tier, backend: 'webgl2', viewport: { width: 1280, height: 720 }, query: { test: '1' } });
  try {
    await session.open();
    await session.page.evaluate(async () => {
      await window.__SS__!.loadLevel('L10', { seed: 1 });
      window.__SS__!.missions.begin(); window.__SS__!.pause(); window.__SS__!.camera.follow(); window.__SS__!.camera.zoom(1.5);
      const game = (window.__SCENE__ as unknown as { game: Game }).game, world = game.world, player = world.entities.get(1)!;
      const id = world.megaPursuit!.introduce({ x: player.transform.x + 8, z: player.transform.z });
      const mega = world.entities.get(id)!;
      if (!mega.infected?.pursuit) throw new Error('Expected the introduced test Mega to carry the pursuit role');
      (window as unknown as { f12MegaId: number }).f12MegaId = id;
      await window.__SS__!.step(2);
    });
    for (const cureInstalled of [false, true]) {
      const state = await session.page.evaluate(async cureInstalled => {
        const game = (window.__SCENE__ as unknown as { game: Game }).game, world = game.world;
        world.missions!.state.states['cure-installed'] = cureInstalled;
        world.missions!.state.states['cure-released'] = false;
        await window.__SS__!.step(2);
        game.view.frame(1 / 60);
        const mega = world.entities.get((window as unknown as { f12MegaId: number }).f12MegaId)!;
        const bars = world.scenario === 'L10' ? Reflect.get(game.view, 'healthBars') as { snapshot(): { bars: { id: number }[] } } | null : null;
        return { mega: { id: mega.id, hp: mega.health.current, hidden: mega.hidden, pursuit: mega.infected?.pursuit, distance: Math.hypot(mega.transform.x - world.entities.get(1)!.transform.x, mega.transform.z - world.entities.get(1)!.transform.z) }, worldBars: bars?.snapshot().bars.filter(bar => bar.id === mega.id).length ?? -1,
          bossHudHidden: !!document.querySelector('.mega-boss-bar')?.hasAttribute('hidden') };
      }, cureInstalled);
      const file = `${out}/${tier}-${cureInstalled ? 'after' : 'before'}-cure.png`;
      await session.ready();
      const bytes = await session.page.screenshot({ path: file, type: 'png' });
      captures.push({ tier, cureInstalled, file, sha256: createHash('sha256').update(bytes).digest('hex'), ...state });
    }
    if (session.errors.length) throw new Error(`${tier} browser console errors: ${JSON.stringify(session.errors)}`);
  } finally { await session.close(); await stopServer(); }
}
writeFileSync(`${out}/manifest.json`, JSON.stringify({ method: 'Headless production L10 renderer, same introduced Mega and camera for paired cure=false/true captures at each quality tier; only cure-installed changes between frames.', captures }, null, 2) + '\n');
console.log(JSON.stringify(captures));
