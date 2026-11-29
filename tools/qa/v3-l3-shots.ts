// KNOWN BROKEN (v3-l1l3): the scripted attack input never fires the handgun (0 shots); kept for the next lane to debug.
/** v3 L3 shots: bot to the armory handgun, then the courier holds the attack in the yard for 600 handgun shots (damage protected for observation). Frames each 100 shots, HUD ammo/reload probe, horde visibility counts. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { SceneSession, stopServer } from '../scenelab/session';
import { provenance } from './accept/probe';
import type { Game } from '../../src/Game';
const out = process.env.L3_SHOTS_OUT ?? 'test-results/v3/l3-shots';
mkdirSync(`${out}/captures`, { recursive: true });
const runs = [];
try { for (const tier of ['high', 'low'] as const) {
  const session = new SceneSession({ tier, backend: 'webgpu', query: { ui: '1' } });
  try {
    await session.open(); await session.page.evaluate('window.__name=f=>f');
    await session.page.evaluate(async tier => {
      const a = window.__SS__!; a.settings.set({ quality: tier }); await a.loadLevel('L3', { seed: 1, progression: 'L3-default' });
      a.missions.begin(); a.pause(); a.camera.follow(); a.camera.zoom(1); a.cheats.god(true); a.bot.start('complete', { street: 'auto' });
      document.documentElement.setAttribute('data-scene-hud', ''); document.querySelectorAll('#hud,.hud').forEach(n => n.setAttribute('data-scene-hud', ''));
      const w = (window.__SCENE__ as unknown as { game: Game }).game.world;
      for (let i = 0; i < 600 && !w.missions!.state.l3!.handgunAt; i++) await a.step(1);
      a.bot.stop(); a.input.clear();
      (window as unknown as { __shots: number }).__shots = 0;
      w.events.on('combat.attack', (e: { sourceId: number; actionId: string }) => { if (e.sourceId === 1 && e.actionId === 'weapon.handgun') (window as unknown as { __shots: number }).__shots++; });
    }, tier);
    const frames = []; const hudHits: string[] = [];
    let lastShotCount = -1, guard = 0;
    while (guard++ < 4000) {
      const sample = await session.page.evaluate(async () => {
        const a = window.__SS__!, game = (window.__SCENE__ as unknown as { game: Game }).game, w = game.world;
        for (let i = 0; i < 6; i++) { a.input.set({ activeAttack: true, mouseAttack: true, selectedWeaponKey: 2, left: { down: i === 0, held: true, up: false }, aim: { x: 1, z: 0 }, aimSource: 'keyboard' } as never); await a.step(1); }
        const shots = (window as unknown as { __shots: number }).__shots;
        const figures = a.crowdFigures(), living = w.infected!.active.filter(e => e.health.current > 0 && !e.hidden && !e.pendingAdmission);
        const drawn = living.filter(e => figures.find(f => f.id === e.id)?.drawn);
        const inView = drawn.filter(e => { const q = game.view.project(e.transform.x, e.transform.y + .4, e.transform.z); return Math.abs(q[0]) < 1 && Math.abs(q[1]) < 1 && Math.abs(q[2]) < 1; });
        const hud = Array.from(document.querySelectorAll('#hud .vitals, #hud [data-testid], .hud-weapon, .weapon-slot, #hud')).map(n => (n as HTMLElement).innerText ?? '').join(' | ');
        return { tick: w.tick, shots, living: living.length, drawn: drawn.length, inView: inView.length, hp: w.entities.get(1)!.health.current, hud: hud.slice(0, 400), ammoUi: /\bammo\b|magazine|\breload\b|\bclip\b/i.test(Array.from(document.querySelectorAll('#hud .vitals, .weapon-slot, [data-testid=weapon-slot], [data-testid=weapon-icon]')).map(n => (n as HTMLElement).innerText + ' ' + n.getAttribute('title')).join(' ')) };
      });
      if (sample.ammoUi) hudHits.push(`t${sample.tick}`);
      const bucket = Math.floor(sample.shots / 100);
      if (bucket !== lastShotCount && sample.shots >= 0) {
        lastShotCount = bucket; await session.page.evaluate(async () => window.__SS__!.screenshotReady());
        const file = `${out}/captures/${tier}-shots${String(sample.shots).padStart(3, '0')}-t${sample.tick}.png`; await session.page.screenshot({ path: file });
        frames.push({ file, sha256: createHash('sha256').update(readFileSync(file)).digest('hex'), sample });
      }
      if (sample.shots >= 600) break;
    }
    await session.page.evaluate(() => window.__SS__!.input.clear());
    runs.push({ tier, frames, hudAmmoHits: hudHits, maxLiving: Math.max(...frames.map(f => f.sample.living)), maxInView: Math.max(...frames.map(f => f.sample.inView)) });
    assert.deepEqual(session.errors, []); console.log(tier, frames.map(f => `${f.sample.shots}:${f.sample.living}/${f.sample.inView}`).join(' '), 'ammoUi hits', hudHits.length);
  } finally { await session.close(); }
} } finally { stopServer(); writeFileSync(`${out}/receipt.json`, JSON.stringify({ ...provenance(), runs }, null, 2) + '\n'); }
