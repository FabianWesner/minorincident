// c7: L8 -> L9 handover from a current-head L8 completion save (tools/playtest/play.ts campaign-completion.json).
// usage: node tools/qa/accept/c7-l9-handover.mjs <low|high> <completion.json> <outdir>
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { launchBrowser } from '../../browser-pool/client.ts';
const [tier, completionPath, outDir] = process.argv.slice(2); assert(['low','high'].includes(tier));
const sha = b => createHash('sha256').update(b).digest('hex');
const completionBytes = readFileSync(completionPath), campaign = JSON.parse(completionBytes).campaign;
const out = resolve(outDir); mkdirSync(out, { recursive: true });
const socket = createServer(); await new Promise(r => socket.listen(0,'127.0.0.1',r)); const port = socket.address().port; await new Promise(r => socket.close(r)); assert.notEqual(port, 3300);
const server = spawn(process.execPath, [resolve('node_modules/vite/bin/vite.js'),'preview','--host','127.0.0.1','--port',String(port),'--strictPort','--configLoader','runner'], { stdio: 'ignore' });
const browser = await launchBrowser({ headless: true, args: ['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist'] });
const errors = [], captures = [], samples = [], commands = []; let setup, result;
try {
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${port}`)).ok) break; } catch {} await delay(100); }
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 }), timer = setTimeout(() => void context.close(), 8*60_000);
  try {
    const page = await context.newPage(); page.setDefaultTimeout(120000); page.on('pageerror', e => errors.push(e.stack ?? e.message)); page.on('console', m => { if (m.type()==='error') errors.push(m.text()); });
    await page.addInitScript('window.__name=f=>f');
    await page.goto(`http://127.0.0.1:${port}/?test=1&ui=1&scenelab=1&renderer=webgl&quality=${tier}&audio=muted&preload=0&dpr=1&controls=wasd`);
    await page.waitForFunction(() => !!window.__SS__ && !!window.__SCENE__);
    setup = await page.evaluate(async campaign => { const a = window.__SS__, g = window.__SCENE__.game; await a.ready; await g.continueCampaign(campaign, 8); a.pause(); return { level: g.world.scenario, backend: a.perf().backend, quality: a.getState().render.quality, residentEntities: g.world.entities.size, transport: structuredClone(campaign.transport) }; }, campaign);
    await delay(6000); await page.evaluate(() => window.__SS__.pause());
    result = await page.evaluate(async campaign => {
      const a = window.__SS__, g = window.__SCENE__.game, start = performance.now(); await g.continueCampaign(campaign, 9); const end = performance.now(); a.pause();
      g.driver = null; g.ui.show(null); g.input.release(); g.world.clearInput(); window.__driveFrames = []; g.input.tap = f => { window.__driveFrames.push({ tick: g.world.tick, drive: { ...f.drive }, brake: f.brake }); };
      const w = g.world, car = w.entities.get(w.missions.l9.state.carId);
      return { ms: end - start, level: w.scenario, active: w.vehicles.active, carId: car.id, hp: car.health.current, passengers: structuredClone(car.vehicle.passengers ?? []), transport: structuredClone(campaign.transport), loadingVisible: !document.querySelector('[data-testid="level-transition"]').hidden };
    }, campaign);
    const snap = () => page.evaluate(() => { const g = window.__SCENE__.game, w = g.world, c = w.vehicles.cars.get(w.missions.l9.state.carId); return { tick: w.tick, active: w.vehicles.active, car: { x: c.entity.transform.x, z: c.entity.transform.z, hp: c.entity.health.current }, speed: c.physics.speed, player: structuredClone(w.entities.get(1).transform), companions: [...w.entities.iterate()].filter(e => e.companion).map(e => ({ id: e.id, hidden: !!e.hidden, t: { ...e.transform } })), hud: document.querySelector('[data-testid="vehicle-durability"]')?.textContent, inputs: window.__driveFrames.splice(0) }; });
    const photo = async label => { for (const z of [.5, 1.5]) { await page.evaluate(async z => { window.__SS__.camera.zoom(z); await window.__SS__.screenshotReady(); }, z); const file = resolve(out, `${tier}-${label}-z${z}.jpg`); await page.screenshot({ path: file, type: 'jpeg', quality: 88 }); captures.push({ file, sha256: sha(readFileSync(file)), label, zoom: z, state: await snap() }); } };
    samples.push(await snap()); await photo('arrival'); await page.locator('canvas').first().focus(); await page.keyboard.down('KeyW'); commands.push({ tick: samples.at(-1).tick, keys: ['KeyW'] });
    for (let i = 0; i < 30; i++) { await page.evaluate(() => window.__SS__.step(1)); samples.push(await snap()); }
    await photo('half-second');
    for (let i = 0; i < 40; i++) { await page.evaluate(() => window.__SS__.step(6)); samples.push(await snap()); }
    await photo('drive-4s'); await page.keyboard.up('KeyW');
    console.log(tier, { ms: result.ms, carId: result.carId, hp: result.hp, errors });
  } finally { clearTimeout(timer); await context.close(); }
} catch (error) { errors.push(String(error)); }
finally { await browser.close(); server.kill('SIGTERM'); writeFileSync(`${out}/${tier}-handover.json`, JSON.stringify({ completion: { file: completionPath, sha256: sha(completionBytes) }, setup, result, samples, commands, captures, errors }, null, 2) + '\n'); }
process.exitCode = errors.length ? 1 : 0;
