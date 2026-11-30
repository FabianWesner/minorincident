import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { launchProfile } from '../browser-pool/client';
import { readFixture } from '../qa/fixture-io';
import { loadFixtureInPage } from '../qa/load-fixture';
/** HUD probe after a checkpoint resume: tsx tools/playtest/probe-resume-hud.ts <origin> <fixture> <outDir> [low|high] */
const [origin, fixture, out, quality = 'high'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const ctx = await launchProfile(mkdtempSync(`${tmpdir()}/hud-profile-`), { headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'], viewport: { width: 1280, height: 720 } });
try {
  const page = await ctx.newPage();
  await page.goto(`${origin}/?testApi=1&scenelab=1&renderer=webgl&dpr=1&audio=muted&quality=${quality}`);
  await page.waitForFunction(() => !!window.__SS__, null, { timeout: 180000 });
  console.log(JSON.stringify(await loadFixtureInPage(page, readFixture(fixture))));
  const flags = () => page.evaluate(() => {
    const g = (window.__SCENE__ as unknown as { game: { world: { storyLock: unknown; l7Departure?: { cinematic?: boolean } | null; missions: { state: { phase: string; cinematic?: unknown; epilogue?: unknown; l4?: { seated: boolean; phase: string } } } } } }).game;
    const m = g.world.missions.state, hud = document.querySelector('.hud');
    return { phase: m.phase, mCinematic: !!m.cinematic, epilogue: !!m.epilogue, storyLock: !!g.world.storyLock, l7: !!g.world.l7Departure?.cinematic, seated: m.l4?.seated, l4phase: m.l4?.phase, body: document.body.className, hudDisplay: hud && getComputedStyle(hud).display, hudHidden: (hud as HTMLElement | null)?.hidden };
  });
  console.log('paused', JSON.stringify(await flags()));
  await page.evaluate(() => { window.__SS__!.cheats.god(false); window.__SS__!.resume(); });
  await page.waitForTimeout(3000);
  console.log('running', JSON.stringify(await flags()));
  await page.screenshot({ path: `${out}/${quality}.png` });
} finally { await ctx.close(); }
