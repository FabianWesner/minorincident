/**
 * Records what a player hears in a staged moment of the real game: the live production graph is tapped in a headless
 * browser (its output stays muted), with the event log beside it. Raw files go to PREVIEW_OUT (default $TMPDIR/mi-sound).
 * `--without-life` takes the same moment without small talk and distant sounds (the noise-floor baseline).
 * Usage: PREVIEW_PORT=3351 E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/audio/scene-preview.ts [--without-life] <scene…>
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { launchBrowser } from '../browser-pool/client';
import staged from './scenes.json' with { type: 'json' };

/** `bus`: record this bus alone. `stage`: page code that prepares the moment (api = window.__SS__). `walk`: whom the courier strolls to. */
interface Scene {
  level: string;
  seconds: number;
  settle?: number;
  checkpoint?: string;
  bus?: string;
  stage?: string;
  walk: string;
}
const scenes = staged as Record<string, Scene>;
const without = process.argv.includes('--without-life'),
  names = process.argv.slice(2).filter(arg => !arg.startsWith('--'));
for (const name of names) if (!scenes[name]) throw new Error(`Unknown scene ${name}; known: ${Object.keys(scenes).join(', ')}`);
const port = Number(process.env.PREVIEW_PORT ?? 3351),
  origin = `http://127.0.0.1:${port}`,
  out = process.env.PREVIEW_OUT ?? join(tmpdir(), 'mi-sound');
if (port === 3300) throw new Error('Port 3300 belongs to the shared dev server');
mkdirSync(out, { recursive: true });
const server = spawn(
  process.execPath,
  [resolve('node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--configLoader', 'runner'],
  { stdio: ['ignore', 'ignore', 'inherit'] },
);
const record = String.raw`async ({ seconds, bus, walk }) => {
  const api = window.__SS__, graph = globalThis.__PREVIEW_GRAPH, ctx = graph.context;
  const { wave } = await import('/src/audio/synthesis.ts');
  graph.output.disconnect(ctx.destination); graph.output.gain.value = 1;
  // The bus alone keeps the master's level (gain 2), so it compares with the full mix.
  const tap = bus ? graph.ambienceFilter : graph.output, level = ctx.createGain(); level.gain.value = bus ? 2 : 1;
  const recorder = ctx.createScriptProcessor(4096, 4, 1), mute = ctx.createGain(); mute.gain.value = 0;
  // Channels 3 and 4 carry the music and the voices at the master's level: they show how far a voice stands above the score.
  // A scene that records one bus keeps the whole mix there instead, so the same sounds can be heard alone and in the game.
  const merger = ctx.createChannelMerger(4), both = ctx.createChannelSplitter(2), stems = [graph.buses.music, graph.voice].map(node => {
    const stem = ctx.createGain(); stem.gain.value = 2; stem.channelCount = 1; stem.channelCountMode = 'explicit'; node.connect(stem); return [node, stem];
  });
  tap.connect(level).connect(both); both.connect(merger, 0, 0); both.connect(merger, 1, 1);
  const whole = ctx.createChannelSplitter(2); if (bus) { graph.output.connect(whole); whole.connect(merger, 0, 2); whole.connect(merger, 1, 3); }
  else stems.forEach(([, stem], i) => stem.connect(merger, 0, 2 + i)); merger.connect(recorder); recorder.connect(mute).connect(ctx.destination);
  const chunks = [[], [], [], []]; let frames = 0;
  recorder.onaudioprocess = event => { for (let c = 0; c < 4; c++) chunks[c].push(event.inputBuffer.getChannelData(c).slice()); frames += event.inputBuffer.length; };
  api.audio.clearLog(); api.resume();
  const audio0 = ctx.currentTime, t0 = performance.now(), lines = []; let shown = '';
  const people = () => api.query({}).filter(e => e.civilian?.adult && !e.civilian.enclosureAnimal && e.civilian.state === 'calm' && !e.hidden && (walk === 'soldiers') === (e.civilian.ally?.role === 'soldier'));
  while (performance.now() - t0 < seconds * 1000) {
    const player = api.getEntity(1).transform; let move = { x: 0, z: 0 };
    if (walk !== 'stand') {
      const near = people().map(e => ({ x: e.transform.x - player.x, z: e.transform.z - player.z })).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
      if (near && Math.hypot(near.x, near.z) > 4) { const d = Math.hypot(near.x, near.z); move = { x: near.x / d, z: near.z / d }; }
    }
    api.input.set({ move, walk: true, aim: { x: 1, z: 0 }, aimSource: 'keyboard' });
    const subtitle = document.querySelector('.mission-subtitle'), id = subtitle && !subtitle.hidden ? subtitle.dataset.lineId ?? '' : '';
    if (id !== shown) { shown = id; lines.push({ time: ctx.currentTime - audio0, id, text: subtitle?.textContent ?? '' }); }
    await new Promise(r => setTimeout(r, 40));
  }
  api.input.clear(); api.pause(); recorder.onaudioprocess = null;
  const samples = chunks.map(parts => { const all = new Float32Array(frames); let at = 0; for (const part of parts) { all.set(part, at); at += part.length; } return all; });
  tap.disconnect(level); if (bus) graph.output.disconnect(whole); level.disconnect(); for (const [node, stem] of stems) { node.disconnect(stem); stem.disconnect(); } merger.disconnect(); recorder.disconnect(); mute.disconnect();
  graph.output.gain.value = 0; graph.output.connect(ctx.destination);
  const snapshot = api.audio.snapshot(), encode = parts => { const bytes = wave(parts, ctx.sampleRate); let binary = '';
    for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.subarray(i, i + 16384)); return btoa(binary); };
  return { wav: encode(samples.slice(0, 2)), stems: encode(samples.slice(2)), lines, errors: snapshot.errors, music: snapshot.music.state, voices: snapshot.voices, limit: snapshot.voiceLimit,
    cues: snapshot.cues.map(c => ({ ...c, time: c.time - audio0 })), player: api.getEntity(1).transform };
}`;
let browser: Awaited<ReturnType<typeof launchBrowser>> | undefined;
try {
  for (let i = 0; ; i++) {
    if (
      await fetch(origin).then(
        r => r.ok,
        () => false,
      )
    )
      break;
    if (i === 150) throw new Error('Vite did not start');
    await new Promise(r => setTimeout(r, 200));
  }
  browser = await launchBrowser({
    headless: true,
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
  });
  for (const name of names) {
    const scene = scenes[name];
    const context = await browser.newContext({ viewport: { width: 800, height: 600 } }),
      page = await context.newPage();
    page.setDefaultTimeout(180_000);
    page.on('console', message => {
      if (message.text().startsWith('near ')) console.log(message.text());
    });
    page.on('pageerror', error => console.error('pageerror:', error.message));
    const patch = async (file: string, from: string, to: string): Promise<void> => {
      await page.route(`**/src/audio/${file}.ts*`, async route => {
        const response = await route.fetch(),
          body = await response.text();
        if (!body.includes(from)) throw new Error(`${file}: instrumentation point missing`);
        await route.fulfill({ response, body: body.replace(from, to) });
      });
    };
    await patch('AudioGraph', 'this.setListener(this.listener);', 'this.setListener(this.listener); globalThis.__PREVIEW_GRAPH = this;');
    if (without) await patch('AudioService', 'this.life = new StreetLife(', 'this.life = null && new StreetLife(');
    await page.goto(`${origin}/?test=1&renderer=webgl&quality=${process.env.PREVIEW_QUALITY ?? 'high'}&dpr=1&audio=muted&seed=1`);
    await page.waitForFunction(() => !!window.__SS__);
    await page.evaluate(async () => {
      await window.__SS__!.ready;
      window.__SS__!.pause();
    });
    await page.evaluate(async ({ level, stage, checkpoint }) => {
      const api = window.__SS__!;
      await api.loadLevel(level, { seed: 1, ...(checkpoint ? { checkpoint } : {}) });
      api.missions.begin();
      api.cheats.god(true);
      await api.audio.unlock();
      api.settings.set({ muted: false });
      if (stage) await new Function('api', `return (async () => { ${stage} })()`)(api);
      api.pause();
    }, scene);
    // The background banks load now; the game itself waits.
    await page.waitForFunction(
      () => (globalThis as unknown as { __PREVIEW_GRAPH: { context: AudioContext } }).__PREVIEW_GRAPH.context.state === 'running',
    );
    if (scene.settle) await page.evaluate(ticks => window.__SS__!.step(ticks), scene.settle * 60);
    await page.waitForTimeout(6000);
    const result = (await page.evaluate(`(${record})(${JSON.stringify(scene)})`)) as {
      wav: string;
      stems: string;
      cues: { cue: string; variant: string; time: number }[];
      lines: unknown[];
      errors: string[];
    };
    const { wav, stems, ...log } = result,
      file = join(out, `${name}${without ? '.without' : ''}`);
    writeFileSync(`${file}.wav`, Buffer.from(wav, 'base64'));
    writeFileSync(`${file}.${scene.bus ? 'mix' : 'stems'}.wav`, Buffer.from(stems, 'base64'));
    writeFileSync(`${file}.json`, JSON.stringify(log, null, 1));
    console.log(`${name}: ${result.cues.length} cues, errors ${JSON.stringify(result.errors)}, lines ${JSON.stringify(result.lines)}`);
    for (const c of result.cues) if (/^(talk|far|voice|fx|ambient)\.|corgi/.test(c.cue)) console.log(`  ${c.time.toFixed(1)} ${c.cue}`);
    await context.close();
  }
} finally {
  await browser?.close();
  server.kill();
}
