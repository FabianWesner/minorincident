import { airborneFootTrack, footVerticalStepMaxCm, footYaw, summarizeMotion, type MotionFrame } from '../../src/debug/scenelab/motion';
import { uncappedArgs } from '../perf/uncapped';
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { get } from 'node:http';
import { devices, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { attachErrorGuard } from '../../tests/e2e/fixtures';
import type { SceneSpec } from '../../src/debug/scenelab/spec';
import { launchBrowser } from '../browser-pool/client';

/** Scene Lab browser session: one headless Chromium page with the real game on a private Vite server.
 * Shared by the CLI runner (cli.ts) and the MCP server (mcp.ts). Never port 3300. */
export const port = Number(process.env.SCENE_PORT ?? 3341);
if (port === 3300) throw new Error('Scene Lab must not use the shared dev-server port 3300');
export const origin = `http://127.0.0.1:${port}`;
export type Backend = 'webgl2' | 'webgpu';
/** `query`: extra game URL parameters, e.g. { skin: '0' } for the rigid courier (A/B checks). */
export interface SessionOptions {
  /** Pixel 7 touch emulation for phone timing. */ phone?: boolean;
  deviceScaleFactor?: number;
  backend?: Backend;
  tier?: 'high' | 'low';
  viewport?: { width: number; height: number };
  seed?: number;
  query?: Record<string, string>;
  /** E18 native timing: Chrome without the refresh-rate ceiling (still headless). */ nativeFrameTiming?: boolean;
  log?: (line: string) => void;
}

let server: ChildProcess | null = null;
let serverStarting: Promise<void> | undefined;
// A fresh request avoids retaining an Undici socket across owned Vite restarts
// (Node 26 on macOS can throw setTypeOfService EINVAL on that retired socket).
const up = () =>
  new Promise<boolean>(resolve => {
    const request = get(origin, { agent: false }, response => {
      response.resume();
      resolve(response.statusCode === 200);
    });
    request.on('error', () => resolve(false));
    request.setTimeout(1000, () => {
      request.destroy();
      resolve(false);
    });
  });
/** Reuse a running Scene Lab server, else start Vite (dev: current sources; SCENE_SERVER=preview serves dist/). */
async function ensureServer(log: (line: string) => void): Promise<void> {
  if (await up()) return;
  if (serverStarting) return serverStarting;
  serverStarting = (async () => {
    const preview = process.env.SCENE_SERVER === 'preview';
    log(`starting ${preview ? 'vite preview' : 'vite dev'} on ${origin}`);
    // Own the Vite process directly so stopServer does not leave an npx child serving a deleted remote job.
    server = spawn(
      process.execPath,
      [
        resolve('node_modules/vite/bin/vite.js'),
        ...(preview ? ['preview', ...(process.env.SCENE_DIST ? ['--outDir', process.env.SCENE_DIST] : [])] : []),
        '--host',
        '127.0.0.1',
        '--port',
        String(port),
        '--strictPort',
        '--configLoader',
        'runner',
      ],
      { stdio: 'ignore', detached: false },
    );
    for (let i = 0; i < 120 && !(await up()); i++) await new Promise(r => setTimeout(r, 500));
    if (!(await up())) {
      server.kill();
      server = null;
      throw new Error(`Scene Lab server did not start on ${port}`);
    }
  })().finally(() => {
    serverStarting = undefined;
  });
  return serverStarting;
}
export function stopServer(): void {
  server?.kill();
  server = null;
}

/** Read a spec file (JSON) or accept an object. Relative `extends` paths are merged shallowly. */
export function readSpec(path: string): SceneSpec {
  const spec = JSON.parse(readFileSync(path, 'utf8')) as SceneSpec & { extends?: string };
  if (spec.extends) {
    const base = readSpec(resolve(dirname(path), spec.extends));
    delete spec.extends;
    return { ...base, ...spec };
  }
  return spec;
}

export class SceneSession {
  page!: Page;
  private browser!: Browser;
  private context?: BrowserContext;
  private ownsBrowser = false;
  private opened = false;
  get isOpen() {
    return this.opened && !this.page?.isClosed();
  }
  private presentationZoom?: number;
  private sceneUrl = '';
  private guard!: ReturnType<typeof attachErrorGuard>;
  readonly options: Required<Omit<SessionOptions, 'log'>> & { log: (line: string) => void };
  constructor(options: SessionOptions = {}) {
    this.options = {
      phone: options.phone ?? false,
      deviceScaleFactor: options.deviceScaleFactor ?? 1,
      backend: options.backend ?? 'webgl2',
      tier: options.tier ?? 'high',
      viewport: options.viewport ?? { width: 1280, height: 720 },
      seed: options.seed ?? 1,
      query: options.query ?? {},
      nativeFrameTiming: options.nativeFrameTiming ?? false,
      log: options.log ?? (line => console.error(`[scene] ${line}`)),
    };
  }
  get errors(): string[] {
    return this.guard?.errors ?? [];
  }
  /** A supplied browser is borrowed: close() releases only this session's isolated context. */
  async open(browser?: Browser): Promise<void> {
    await ensureServer(this.options.log);
    const webgpu = this.options.backend === 'webgpu';
    // macOS: ANGLE/Metal gives real-GPU WebGL2 headless. WebGPU needs the unsafe flag and may still fall back.
    const args = webgpu
      ? ['--enable-unsafe-webgpu', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal']
      : process.platform === 'darwin'
        ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
        : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
    // Native frame-budget probes measure uncapped cadence, as the E18 browser specs do.
    if (process.env.SCENE_UNCAPPED === '1' || this.options.nativeFrameTiming) args.push(...uncappedArgs());
    this.ownsBrowser = !browser;
    this.browser =
      browser ?? (await launchBrowser({ headless: true, args, ...(this.options.nativeFrameTiming ? { channel: 'chrome' } : {}) }));
    const context = await this.browser.newContext({
      ...(this.options.phone ? devices['Pixel 7'] : {}),
      viewport: this.options.viewport,
      deviceScaleFactor: this.options.deviceScaleFactor,
    });
    this.context = context;
    this.page = await context.newPage();
    this.guard = attachErrorGuard(this.page);
    this.opened = true;
    const query = new URLSearchParams({
      test: '1',
      scenelab: '1',
      profile: '1',
      dpr: '1',
      quality: this.options.tier,
      audio: 'muted',
      seed: String(this.options.seed),
    });
    if (!webgpu) query.set('renderer', 'webgl');
    for (const [key, value] of Object.entries(this.options.query)) query.set(key, value);
    this.sceneUrl = `${origin}/?${query}`;
    await this.page.goto(this.sceneUrl);
    await this.page.waitForFunction(() => !!window.__SS__ && !!window.__SCENE__, null, { timeout: 120_000 });
    await this.page.evaluate(async () => {
      await window.__SS__!.ready;
      window.__SS__!.pause();
    });
    // The legacy multi-spec page retains player zoom. Preserve that job-local
    // presentation setting across leases: it also controls fog/DOF at photo poses.
    if (this.presentationZoom !== undefined) await this.page.evaluate(zoom => window.__SS__!.camera.zoom(zoom), this.presentationZoom);
    // Story/HUD overlays are not part of an isolated scene.
    await this.page.addStyleTag({
      content:
        '#hud:not([data-scene-hud]),.hud:not([data-scene-hud]),.story-bubble,html:not([data-scene-hud]) .mission-subtitle,[data-testid=mission-button]{visibility:hidden!important}',
    });
  }
  /** Switch from isolation to a real registered mission; use Inspection for camera and time. */
  async inspectLevel(level: string, bot = false) {
    await this.page.goto(
      `${origin}/?test=1&debug=true&inspect=1&level=${encodeURIComponent(level)}&bot=${bot ? 'complete' : 'ghost'}&renderer=webgl&profile=1&audio=muted&quality=${this.options.tier}&seed=${this.options.seed}`,
    );
    await this.page.waitForFunction(() => !!window.__SS__, null, { timeout: 120_000 });
    await this.page.evaluate(async () => {
      await window.__SS__!.ready;
    });
    return this.page.evaluate(() => window.__SS__!.inspect.anchors());
  }
  async load(spec: SceneSpec) {
    if (!(await this.page.evaluate(() => !!window.__SCENE__))) {
      await this.page.goto(this.sceneUrl);
      await this.page.waitForFunction(() => !!window.__SCENE__, null, { timeout: 120_000 });
      await this.page.evaluate(async () => {
        await window.__SS__!.ready;
        window.__SS__!.pause();
      });
    }
    await this.page.evaluate(
      ({ hud, tier }) => {
        document.documentElement.toggleAttribute('data-scene-hud', hud);
        // Full UI applies persisted settings at level load; pin the requested QA tier there too.
        window.__SS__!.settings.set({ quality: tier });
      },
      { hud: !!spec.hud, tier: this.options.tier },
    );
    const scene = await this.page.evaluate(s => window.__SCENE__!.load(s), spec);
    const actual = await this.page.evaluate(() => window.__SS__!.getState().render.quality);
    if (actual !== this.options.tier) throw new Error(`Scene quality ${actual}, requested ${this.options.tier}`);
    return scene;
  }
  async step(frames: number) {
    return this.page.evaluate(n => window.__SCENE__!.step(n), frames);
  }
  async ready() {
    await this.page.evaluate(() => (window.__SCENE__ ? window.__SCENE__.ready() : window.__SS__!.screenshotReady()));
  }
  async metrics() {
    return this.page.evaluate(() => window.__SCENE__!.metrics());
  }
  async clipping() {
    return this.page.evaluate(() => window.__SCENE__!.clipping());
  }
  async describe() {
    return this.page.evaluate(() => window.__SCENE__!.describe());
  }
  /** Full-viewport PNG after streaming settles. */
  async screenshot(path: string): Promise<Buffer> {
    await this.ready();
    mkdirSync(dirname(path), { recursive: true });
    return this.page.screenshot({ path, type: 'png' });
  }
  /** Low-res JPEG of the current frame for a contact sheet (waits for streaming like a screenshot). */
  async snapshot(): Promise<Buffer> {
    await this.ready();
    return this.page.screenshot({ type: 'jpeg', quality: 72 });
  }
  /** One JPG grid of labelled cells ("f<frame>"), composed on a canvas in a scratch page; the file stays under maxKb. */
  async makeSheet(
    cells: { frame: number; jpeg: Buffer }[],
    path: string,
    cellWidth = 320,
    maxKb = 380,
  ): Promise<{ path: string; cells: number; kb: number }> {
    const scratch = await this.page.context().newPage();
    try {
      const data = cells.map(c => ({ frame: c.frame, src: `data:image/jpeg;base64,${c.jpeg.toString('base64')}` }));
      const b64 = await scratch.evaluate(
        async ({ data, cellWidth, maxKb }) => {
          const images = await Promise.all(
            data.map(
              d =>
                new Promise<HTMLImageElement>((res, rej) => {
                  const i = new Image();
                  i.onload = () => res(i);
                  i.onerror = rej;
                  i.src = d.src;
                }),
            ),
          );
          const aspect = images[0].height / images[0].width,
            h = Math.round(cellWidth * aspect),
            n = images.length;
          const cols = n <= 4 ? n : n <= 12 ? 4 : 6,
            rows = Math.ceil(n / cols),
            gap = 2;
          const c = document.createElement('canvas');
          c.width = cols * cellWidth + (cols - 1) * gap;
          c.height = rows * h + (rows - 1) * gap;
          const g = c.getContext('2d')!;
          g.fillStyle = '#000';
          g.fillRect(0, 0, c.width, c.height);
          g.imageSmoothingQuality = 'high';
          g.font = 'bold 14px monospace';
          g.textBaseline = 'top';
          images.forEach((img, i) => {
            const x = (i % cols) * (cellWidth + gap),
              y = Math.floor(i / cols) * (h + gap);
            g.drawImage(img, x, y, cellWidth, h);
            const label = `f${data[i].frame}`,
              w = g.measureText(label).width + 8;
            g.fillStyle = 'rgba(0,0,0,.7)';
            g.fillRect(x, y, w, 18);
            g.fillStyle = '#ffe14d';
            g.fillText(label, x + 4, y + 2);
          });
          let q = 0.8,
            url = c.toDataURL('image/jpeg', q);
          while (url.length * 0.75 > maxKb * 1024 && q > 0.3) {
            q -= 0.1;
            url = c.toDataURL('image/jpeg', q);
          }
          return url.slice(url.indexOf(',') + 1);
        },
        { data, cellWidth, maxKb },
      );
      const buffer = Buffer.from(b64, 'base64');
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, buffer);
      return { path, cells: cells.length, kb: Math.round(buffer.length / 1024) };
    } finally {
      await scratch.close();
    }
  }
  async close(): Promise<void> {
    if (!this.opened) return;
    this.opened = false;
    if (process.env.MI_BROWSER_POOL === '1' && !this.page.isClosed())
      this.presentationZoom = await this.page
        .evaluate(() => (window.__SS__!.getState().render.camera as { targetZoom: number }).targetZoom)
        .catch(() => this.presentationZoom);
    this.guard?.dispose();
    if (this.ownsBrowser) await this.browser?.close();
    else await this.context?.close();
    this.context = undefined;
  }
}

/** Box-filtered thumbnail (PNG), for inline MCP images. */
export function thumbnail(png: Buffer, width = 360): Buffer {
  const src = PNG.sync.read(png),
    k = Math.max(1, Math.ceil(src.width / width)),
    w = Math.floor(src.width / k),
    h = Math.floor(src.height / k),
    out = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (let c = 0; c < 4; c++) {
        let sum = 0;
        for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) sum += src.data[((y * k + dy) * src.width + x * k + dx) * 4 + c];
        out.data[(y * w + x) * 4 + c] = sum / (k * k);
      }
  return PNG.sync.write(out);
}

/** WebM from JPEG frames via Playwright's bundled ffmpeg (same pipeline as tools/qa/acceptance/levels/L1/playeranim/game-capture.ts). */
export function encodeWebm(frames: Buffer[], path: string, fps = 20): void {
  const cache = `${homedir()}/Library/Caches/ms-playwright`;
  const ffmpeg =
    process.env.FFMPEG_BIN ??
    (existsSync(cache)
      ? readdirSync(cache)
          .filter(d => d.startsWith('ffmpeg-'))
          .sort()
          .map(d => `${cache}/${d}/ffmpeg-mac`)
          .find(existsSync)
      : undefined) ??
    'ffmpeg';
  execFileSync(
    ffmpeg,
    [
      '-y',
      '-loglevel',
      'error',
      '-f',
      'image2pipe',
      '-c:v',
      'mjpeg',
      '-framerate',
      String(fps),
      '-i',
      'pipe:0',
      '-c:v',
      'libvpx',
      '-b:v',
      '900k',
      '-crf',
      '20',
      path,
    ],
    { input: Buffer.concat(frames), maxBuffer: 1024 * 1024 * 64 },
  );
}
export const writeJson = (path: string, data: unknown) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data, null, 2));
};

/** Missing support and out-of-range wreck contacts fail the existing placement gate. */
export function wreckGroundFailures(gaps: readonly { id: string; gapCm: number | null }[]): string[] {
  return gaps.filter(g => g.gapCm === null || !Number.isFinite(g.gapCm) || g.gapCm > 8 || g.gapCm < -10).map(g => g.id);
}

/** Turn spec expectations into pass/fail checks. */
export function evaluate(
  spec: SceneSpec,
  metrics: Awaited<ReturnType<SceneSession['metrics']>>,
  clipping: Awaited<ReturnType<SceneSession['clipping']>>,
  errors: string[],
) {
  const e = spec.expect ?? {},
    checks: { name: string; pass: boolean; value: number; limit: number }[] = [];
  for (const [actor, weapon] of Object.entries(e.actorWeapons ?? {})) {
    const pass = metrics.actors[actor]?.heldWeapon === weapon;
    checks.push({ name: `actorWeapon.${actor}.${weapon}`, pass, value: Number(pass), limit: 1 });
  }
  for (const [actor, state] of Object.entries(e.actorStates ?? {})) {
    const pass = metrics.actors[actor]?.state === state;
    checks.push({ name: `actorState.${actor}.${state}`, pass, value: Number(pass), limit: 1 });
  }
  for (const [actor, limit] of Object.entries(e.actorInViewMin ?? {})) {
    const value = metrics.actors[actor]?.inViewFrames ?? 0;
    checks.push({ name: `actorInView.${actor}`, pass: value >= limit, value, limit });
  }
  const add = (name: string, value: number, limit: number | undefined) => {
    if (limit !== undefined) checks.push({ name, pass: value <= limit, value, limit });
  };
  for (const [name, range] of Object.entries(e.cure ?? {})) {
    const value = metrics.cure?.[name as keyof NonNullable<typeof metrics.cure>];
    const numeric = typeof value === 'number' ? value : NaN;
    checks.push(
      { name: `cure.${name}.min`, pass: numeric >= range[0], value: numeric, limit: range[0] },
      { name: `cure.${name}.max`, pass: numeric <= range[1], value: numeric, limit: range[1] },
    );
  }
  for (const [field, ranges] of [
    ['health', e.actorHealth],
    ['travelM', e.actorTravel],
    ['maxX', e.actorMaxX],
  ] as const)
    for (const [actor, range] of Object.entries(ranges ?? {})) {
      const value = metrics.actors[actor]?.[field] ?? NaN;
      checks.push(
        { name: `${field}.${actor}.min`, pass: value >= range[0], value, limit: range[0] },
        { name: `${field}.${actor}.max`, pass: value <= range[1], value, limit: range[1] },
      );
    }
  add('collisionFailures', metrics.collision?.failures ?? Infinity, e.collisionFailuresMax);
  add('collisionPending', metrics.collision?.pending ?? Infinity, e.collisionPendingMax);
  add('propPenetrationFramesMax', metrics.propPenetration.framesMax, e.propPenetrationFramesMax);
  add('convoyOverlapFramesMax', metrics.convoyOverlapFrames, e.convoyOverlapFramesMax);
  add('consoleErrors', errors.length, e.consoleErrors ?? 0);
  add(
    'clipping',
    clipping.static.length + clipping.actors.length + clipping.heldProps.length + (clipping.gunBodies?.length ?? 0),
    e.clippingMax,
  );
  add('heldPropIntersections', clipping.heldProps.length, e.heldPropIntersectionsMax);
  const holds = Object.values(metrics.heldProps.holds ?? {}) as { heightMin: number; straightMax: number; samples: number }[];
  // A gate on an empty set fails: the mug or phone must actually be drawn in a hand.
  if (e.heldPropHoldMin !== undefined) {
    const value = holds.length ? Math.min(...holds.map(h => h.heightMin)) : -1;
    checks.push({ name: 'heldPropHold', pass: value >= e.heldPropHoldMin, value, limit: e.heldPropHoldMin });
  }
  if (e.heldPropArmStraightMax !== undefined) {
    const value = holds.length ? Math.max(...holds.map(h => h.straightMax)) : Infinity;
    checks.push({ name: 'heldPropArmStraight', pass: value <= e.heldPropArmStraightMax, value, limit: e.heldPropArmStraightMax });
  }
  if (e.seeThroughNeverCut)
    for (const prefix of e.seeThroughNeverCut) {
      const hit = (metrics.seeThrough?.cutPlacements ?? []).filter(id => id.startsWith(prefix));
      checks.push({ name: `seeThroughNeverCut:${prefix}`, pass: hit.length === 0, value: hit.length, limit: 0 });
    }
  add('seeThroughLowProps', metrics.seeThrough?.cutLowProps.length ?? 0, e.seeThroughLowPropsMax);
  if (e.seeThroughOpenFramesMin !== undefined)
    checks.push({
      name: 'seeThroughOpenFrames',
      pass: (metrics.seeThrough?.frames ?? 0) >= e.seeThroughOpenFramesMin,
      value: metrics.seeThrough?.frames ?? 0,
      limit: e.seeThroughOpenFramesMin,
    });
  if (e.heldPropSamplesMin !== undefined)
    checks.push({
      name: 'heldPropSamples',
      pass: metrics.heldProps.samples >= e.heldPropSamplesMin,
      value: metrics.heldProps.samples,
      limit: e.heldPropSamplesMin,
    });
  add('staticOverlap', clipping.static.length, e.staticOverlapMax);
  const airborne = new Set<string>();
  for (const [actor, requirement] of Object.entries(e.airborneFootActors ?? {})) {
    const proof = airborneFootTrack(metrics.actors[actor]?.track ?? [], spec.frames ?? Infinity, requirement.feet);
    const pass = proof.complete && proof.clearanceMinCm >= 1.2 && proof.travelMinM >= requirement.travelMinM;
    checks.push({ name: `airborneFeet.${actor}`, pass, value: proof.complete ? proof.travelMinM : -1, limit: requirement.travelMinM });
    if (pass) airborne.add(actor);
  }
  const motion = Object.values(metrics.actors).map(a => a.motion);
  add('footSlideMaxCm', Math.max(0, ...motion.map(m => m.slideMaxCm)), e.footSlideMaxCm);
  if (e.footSlideP95MaxCm !== undefined) {
    const p95 = motion.map(m => m.slideP95Cm).filter((value): value is number => value !== null && Number.isFinite(value));
    add('footSlideP95MaxCm', p95.length ? Math.max(...p95) : airborne.size ? 0 : Infinity, e.footSlideP95MaxCm);
  }
  for (const actor of e.footSlideActors ?? []) {
    const value = metrics.actors[actor]?.motion.slideP95Cm ?? (airborne.has(actor) ? 0 : Infinity);
    checks.push({ name: `footSlideP95Cm.${actor}`, pass: value <= (e.footSlideP95MaxCm ?? 3), value, limit: e.footSlideP95MaxCm ?? 3 });
    if (e.footSlideMaxCm !== undefined) {
      const maximum = metrics.actors[actor]?.motion.slideMaxCm ?? Infinity;
      checks.push({ name: `footSlideMaxCm.${actor}`, pass: maximum <= e.footSlideMaxCm, value: maximum, limit: e.footSlideMaxCm });
    }
  }
  for (const window of e.footSlideWindows ?? []) {
    const frames = (metrics.actors[window.actor]?.track ?? []).filter(f => f.frame >= window.from && f.frame <= window.to);
    const samples: MotionFrame[] = frames.map(f => ({
      ...f,
      feet: f.feet.map(foot => ({
        heel: foot.heel,
        toe: foot.toe,
        yaw: footYaw(foot.heel, foot.toe),
      })),
    }));
    const summary = summarizeMotion(samples),
      complete = frames.length === window.to - window.from + 1;
    const speed = complete && frames.every(f => Number.isFinite(f.speed) && f.speed! >= window.speedMinMs && f.speed! <= window.speedMaxMs);
    const name = `${window.actor}.${window.from}-${window.to}`;
    checks.push({
      name: `footWindowMotion.${name}`,
      pass: speed && summary.contacts >= window.contactsMin,
      value: complete ? summary.contacts : -1,
      limit: window.contactsMin,
    });
    add(`footWindowP95Cm.${name}`, summary.slideP95Cm ?? Infinity, e.footSlideP95MaxCm ?? 3);
  }
  for (const [actor, requirement] of Object.entries(e.footVerticalStepActors ?? {})) {
    const frames = (metrics.actors[actor]?.track ?? []).map(f => ({
      ...f,
      feet: f.feet.map(foot => ({
        heel: foot.heel,
        toe: foot.toe,
        yaw: footYaw(foot.heel, foot.toe),
      })),
    }));
    add(`footVerticalStepCm.${actor}`, footVerticalStepMaxCm(frames, spec.frames ?? Infinity, requirement.feet), requirement.maxCm);
  }
  add('footSinkMaxCm', Math.max(0, ...motion.map(m => m.sinkMaxCm)), e.footSinkMaxCm);
  add(
    'footJitterRunMax',
    Math.max(
      0,
      ...Object.values(metrics.actors)
        .filter(a => a.kind === 'courier')
        .map(a => a.motion.jitterRunMax),
    ),
    e.footJitterRunMax,
  );
  add('attackBodyOverlapMaxCm', metrics.attackOverlap?.depthCm ?? Infinity, e.attackBodyOverlapMaxCm);
  add('bodyOverlapMaxCm', Math.max(0, ...(metrics.bodies ?? []).map(b => b.depthCm)), e.bodyOverlapMaxCm);
  add(
    'courierAttachmentGapMaxCm',
    metrics.courierAttachments?.samples ? metrics.courierAttachments.gapMaxCm : Infinity,
    e.courierAttachmentGapMaxCm,
  );
  add('animalLimbGapMaxCm', metrics.animalLimbs?.samples ? metrics.animalLimbs.gapMaxCm : Infinity, e.animalLimbGapMaxCm);
  add('corgiTongueIdleOutMax', metrics.corgiTongue?.idleSamples ? metrics.corgiTongue.idleOutFrames : Infinity, e.corgiTongueIdleOutMax);
  add(
    'corgiTongueMovingInMax',
    metrics.corgiTongue?.movingSamples ? metrics.corgiTongue.movingInFrames : Infinity,
    e.corgiTongueMovingInMax,
  );
  add('corgiCourierOverlapMaxCm', metrics.companion?.samples ? metrics.companion.overlapMaxCm : Infinity, e.corgiCourierOverlapMaxCm);
  add('corgiRunLagMaxM', metrics.companion?.runningSamples ? metrics.companion.runLagMaxM : Infinity, e.corgiRunLagMaxM);
  add('undrawnFramesMax', Math.max(0, ...Object.values(metrics.actors).map(a => a.missedInViewFrames)), e.undrawnFramesMax);
  add('megaCruiseErrorMax', metrics.megaAlpha?.cruiseError ?? Infinity, e.megaCruiseErrorMax);
  add('megaStepMaxM', metrics.megaAlpha?.stepMaxM ?? Infinity, e.megaStepMaxM);
  const atLeast = (name: string, value: number, limit: number | undefined) => {
    if (limit !== undefined) checks.push({ name, pass: value >= limit, value, limit });
  };
  atLeast(
    'specialActiveMin',
    metrics.specials?.filter(s => s.stage === 'active' && (!e.specialActiveMove || s.move === e.specialActiveMove)).length ?? 0,
    e.specialActiveMin,
  );
  atLeast('aimShotsMin', metrics.aim?.shots ?? 0, e.aimShotsMin);
  atLeast('aimHitShareMin', metrics.aim?.hitShare ?? 0, e.aimHitShareMin);
  add('aimIntentErrorMaxDeg', metrics.aim?.shots ? metrics.aim.intentErrorMaxDeg : Infinity, e.aimIntentErrorMaxDeg);
  atLeast('courierHpMin', Object.values(metrics.actors).find(a => a.kind === 'courier')?.health ?? 0, e.courierHpMin);
  atLeast('megaCoarseFramesMin', metrics.megaAlpha?.modes.coarse ?? 0, e.megaCoarseFramesMin);
  atLeast('megaDetailedFramesMin', metrics.megaAlpha?.modes.detailed ?? 0, e.megaDetailedFramesMin);
  if (spec.minigun && spec.hud && (metrics.minigun?.mountedFrames ?? 0) > 0) {
    atLeast('minigunHudMountedFrames', metrics.minigun?.hudFrames ?? 0, metrics.minigun!.mountedFrames);
    add('minigunHudHeatErrorMax', metrics.minigun?.hudHeatErrorMax ?? Infinity, 1);
  }
  atLeast('minigunRoundsMin', metrics.minigun?.rounds ?? 0, e.minigunRoundsMin);
  atLeast('minigunHeatPeakMin', metrics.minigun?.heatPeak ?? 0, e.minigunHeatPeakMin);
  atLeast('minigunLockedFramesMin', metrics.minigun?.lockedFrames ?? 0, e.minigunLockedFramesMin);
  atLeast('minigunMountedFramesMin', metrics.minigun?.mountedFrames ?? 0, e.minigunMountedFramesMin);
  atLeast('minigunFeetMin', metrics.minigun?.feetMin ?? -1, e.minigunFeetMin);
  if (e.groundingMaxCm !== undefined)
    add(
      'groundingMaxCm',
      Math.max(metrics.grounding?.corpseOffMaxCm ?? Infinity, metrics.grounding?.pickupOffMaxCm ?? Infinity),
      e.groundingMaxCm,
    );
  if (e.groundingCorpsesMin !== undefined)
    checks.push({
      name: 'groundingCorpsesMin',
      pass: (metrics.grounding?.corpses ?? 0) >= e.groundingCorpsesMin,
      value: metrics.grounding?.corpses ?? 0,
      limit: e.groundingCorpsesMin,
    });
  if (e.groundingPickupsMin !== undefined)
    checks.push({
      name: 'groundingPickupsMin',
      pass: (metrics.grounding?.pickups ?? 0) >= e.groundingPickupsMin,
      value: metrics.grounding?.pickups ?? 0,
      limit: e.groundingPickupsMin,
    });
  add('yawDriftMaxDeg', Math.max(0, ...motion.map(m => m.yawDriftMaxDeg)), e.yawDriftMaxDeg);
  add(
    'torsoPitchMaxDeg',
    Math.max(0, ...motion.map(m => Math.max(Math.abs(m.torsoPitchMaxDeg ?? 0), Math.abs(m.torsoPitchMinDeg ?? 0)))),
    e.torsoPitchMaxDeg,
  );
  add('clickMissMax', metrics.clicks.misses, e.clickMissMax);
  for (const [kind, minimum] of [
    ['infected', e.infectedVarietyMin],
    ['pedestrian', e.pedestrianVarietyMin],
  ] as const)
    if (minimum !== undefined) {
      const m = metrics.variety[kind],
        value = m.figures ? Math.min(...m.per20.map(g => g.distinct)) : 0;
      checks.push({ name: `${kind}VarietyMin`, pass: value >= minimum, value, limit: minimum });
    }
  if (e.sameLookShareMax !== undefined)
    add('sameLookShareMax', Math.max(...Object.values(metrics.variety).map(m => m.largestSameLookShare)), e.sameLookShareMax);
  if (e.infectedModelShareMax !== undefined)
    add('infectedModelShareMax', metrics.variety.infected.largestModelShare, e.infectedModelShareMax);
  add('appearanceChangesMax', Math.max(0, ...(metrics.appearance ?? []).map(a => a.looks.length - 1)), e.appearanceChangesMax);
  for (const [name, value, minimum] of [
    ['appearanceActorsMin', (metrics.appearance ?? []).length, e.appearanceActorsMin],
    ['appearanceCorpsesMin', (metrics.appearance ?? []).filter(a => a.corpseFrames > 0).length, e.appearanceCorpsesMin],
  ] as const)
    if (minimum !== undefined) checks.push({ name, pass: value >= minimum, value, limit: minimum });
  add('drawCallsMax', metrics.perf.drawCalls.max ?? 0, e.drawCallsMax);
  add('trianglesMax', metrics.perf.triangles.max ?? 0, metrics.quality === 'low' ? (e.trianglesMaxLow ?? e.trianglesMax) : e.trianglesMax);
  const actors = Object.values(metrics.actors);
  add('emergeOutsideMax', actors.filter(a => a.emerge && (a.firstDrawn?.outM ?? 1) > 0.05).length, e.emergeOutsideMax);
  add('lodPlaceholderFramesMax', metrics.lodPlaceholders.frames, e.lodPlaceholderFramesMax);
  add('farLodCloseMax', Math.max(0, ...actors.map(a => a.farLodCloseFrames)), e.farLodCloseMax);
  add('actorHitsMax', clipping.actors.length, e.actorHitsMax);
  add('doorClosedFramesMax', Math.max(0, ...Object.values(metrics.doors ?? {}).map(d => d.closedFrames)), e.doorClosedFramesMax);
  add('propSinkMaxCm', metrics.props.sinkMaxCm, e.propSinkMaxCm);
  add('wreckGroundOffendersMax', wreckGroundFailures(metrics.props.wrecks ?? []).length, 0);
  const pursuit = Object.values(metrics.pursuit?.actors ?? {});
  add('stuckActorFramesMax', Math.max(0, ...pursuit.map(p => p.stuckRunMax)), e.stuckActorFramesMax);
  add('lostTargetNearFramesMax', Math.max(0, ...pursuit.map(p => p.lostNearFrames)), e.lostTargetNearFramesMax);
  add('overshootMaxM', Math.max(0, ...pursuit.map(p => p.overshootMaxM)), e.overshootMaxM);
  if (e.courierSwingsMin !== undefined)
    checks.push({
      name: 'courierSwingsMin',
      pass: (metrics.pursuit?.courierSwings ?? 0) >= e.courierSwingsMin,
      value: metrics.pursuit?.courierSwings ?? 0,
      limit: e.courierSwingsMin,
    });
  if (e.hullWindupsMin !== undefined)
    checks.push({
      name: 'hullWindupsMin',
      pass: (metrics.pursuit?.hullWindups ?? 0) >= e.hullWindupsMin,
      value: metrics.pursuit?.hullWindups ?? 0,
      limit: e.hullWindupsMin,
    });
  if (e.courierAttacksMin !== undefined)
    checks.push({
      name: 'courierAttacksMin',
      pass: (metrics.pursuit?.courierAttacks ?? 0) >= e.courierAttacksMin,
      value: metrics.pursuit?.courierAttacks ?? 0,
      limit: e.courierAttacksMin,
    });
  if (e.firstBiteFrameMax !== undefined) {
    const f = metrics.pursuit?.firstBiteFrame ?? -1;
    checks.push({ name: 'firstBiteFrameMax', pass: f >= 0 && f <= e.firstBiteFrameMax, value: f, limit: e.firstBiteFrameMax });
  }
  if (e.propGroundSamplesMin !== undefined)
    checks.push({
      name: 'propGroundSamplesMin',
      pass: metrics.props.samples >= e.propGroundSamplesMin,
      value: metrics.props.samples,
      limit: e.propGroundSamplesMin,
    });
  const wheels = Object.values(metrics.wheels ?? {}).flat();
  add('vehicleYawRateMaxDegS', Math.max(0, ...Object.values(metrics.vehicles).map(v => v?.yawRateMaxDegS ?? 0)), e.vehicleYawRateMaxDegS);
  add(
    'vehicleRideRemainingMaxM',
    Math.max(0, ...Object.values(metrics.vehicles).map(v => v?.rideRemainingM ?? 0)),
    e.vehicleRideRemainingMaxM,
  );
  add('vehicleBodyOverlapsMax', Math.max(0, ...Object.values(metrics.vehicles).map(v => v?.bodyOverlaps ?? 0)), e.vehicleBodyOverlapsMax);
  add('wheelSinkMaxCm', Math.max(0, ...wheels.map(w => -w.gapMinCm)), e.wheelSinkMaxCm);
  add('wheelFloatMaxCm', Math.max(0, ...wheels.map(w => w.gapMaxCm)), e.wheelFloatMaxCm);
  add('bikeUndrawnFramesMax', (metrics.bike?.missedFrames ?? 0) + (metrics.bike?.offFrames ?? 0), e.bikeUndrawnFramesMax);
  add('wheelSpikeMaxCm', Math.max(0, ...wheels.map(w => w.hubSpikeCm)), e.wheelSpikeMaxCm);
  add('vehicleTiltMaxDeg', Math.max(0, ...Object.values(metrics.vehicles).map(v => v?.tiltMaxDeg ?? 0)), e.vehicleTiltMaxDeg);
  add('vehicleSlipMaxDeg', Math.max(0, ...Object.values(metrics.vehicles).map(v => v?.slipMaxDeg ?? 0)), e.vehicleSlipMaxDeg);
  add(
    'headlightsDarkFramesMax',
    Math.max(0, ...Object.values(metrics.vehicles).map(v => v?.headlightsDarkFrames ?? 0)),
    e.headlightsDarkFramesMax,
  );
  add('vehicleHealthMax', Math.max(0, ...Object.values(metrics.vehicles).map(v => v?.health ?? 0)), e.vehicleHealthMax);
  return { pass: checks.every(c => c.pass), checks };
}
