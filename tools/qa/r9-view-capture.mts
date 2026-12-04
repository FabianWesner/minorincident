import { SceneSession, stopServer } from '../scenelab/session';
import { mkdirSync, writeFileSync } from 'node:fs';
const out = process.env.CAPTURE_OUT!;
mkdirSync(out, { recursive: true });
const session = new SceneSession({ backend: 'webgl2', tier: 'high', viewport: { width: 1280, height: 720 }, seed: 1, query: { ui: process.env.CAPTURE_MODE === "compact" ? "0" : "1" } });
const shots: Record<string, unknown> = {};
try {
  await session.open();
  await session.page.evaluate(() => { for (const s of document.querySelectorAll('style')) if (s.textContent?.includes('#hud:not([data-scene-hud])')) s.remove(); document.querySelector('.menus')?.setAttribute('style', 'display:none'); });
  for (const [mode, full] of [[process.env.CAPTURE_MODE ?? 'full', process.env.CAPTURE_MODE !== 'compact']] as const) {
    await session.page.evaluate(async fullUi => {
      await window.__SS__!.loadLevel('L1');
      window.__SS__!.missions.begin();
      window.__SS__!.pause();
      await window.__SS__!.step(1);
      document.documentElement.setAttribute('data-scene-hud', '');
      document.body.dataset.uiScreen = 'game';
      document.body.classList.toggle('full-ui', fullUi);
      await window.__SS__!.screenshotReady();
    }, full);
    const proof = await session.page.evaluate(() => ({
      body: document.body.className,
      missionTrackerCount: document.querySelectorAll('.mission-tracker').length,
      hudTrackerCount: document.querySelectorAll('.hud-tracker').length,
      missionTrackerText: document.querySelector('.mission-tracker')?.textContent ?? null,
      hudTrackerText: document.querySelector('.hud-tracker')?.textContent ?? null,
      phase: window.__SS__!.missions.state()?.phase ?? null,
    }));
    await session.page.screenshot({ path: `${out}/l1-${mode}.png`, type: 'png' });
    shots[`l1-${mode}`] = proof;
  }
  await session.page.evaluate(async () => {
    await window.__SS__!.loadLevel('L10', { checkpoint: 'cure-complex' });
    window.__SS__!.missions.setState('l10-finale-beat-6', true);
    window.__SS__!.teleport('player', { x: 3350, z: 111 });
    window.__SS__!.pause();
    await window.__SS__!.step(1);
    window.__SS__!.missions.setState('cure-installed', true);
    const mega = window.__SS__!.query({}).find(e => e.infected?.pursuit);
    if (mega) window.__SS__!.teleport('player', { x: mega.transform.x + 3, z: mega.transform.z });
    window.__SS__!.pause();
      await window.__SS__!.step(1);
    document.documentElement.setAttribute('data-scene-hud', '');
    document.body.dataset.uiScreen = 'game';
    document.body.classList.add('full-ui');
    await window.__SS__!.screenshotReady();
  });
  shots.l10 = await session.page.evaluate(() => ({
    pursuers: window.__SS__!.query({}).filter(e => e.infected?.pursuit).map(e => ({id:e.id, hidden:e.hidden, transform:e.transform})),
    bossVisible: document.querySelector('.hud-boss-bar')?.getAttribute('hidden') === null,
    bossText: document.querySelector('.hud-boss-bar')?.textContent ?? null,
    phase: window.__SS__!.missions.state()?.phase ?? null,
    checkpoint: window.__SS__!.missions.state()?.checkpoint ?? null,
    consoleErrors: window.__SCENE__?.metrics().consoleErrors ?? [],
  }));
  await session.page.screenshot({ path: `${out}/l10-boss.png`, type: 'png' });
  writeFileSync(`${out}/proof.json`, JSON.stringify(shots, null, 2));
} finally {
  await session.close();
  stopServer();
}
