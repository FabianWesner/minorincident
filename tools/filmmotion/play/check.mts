// Plays with the published folder through a plain static server at a sub-path, under a strict content policy, with a real mouse or fingers:
// node --import tsx tools/filmmotion/play/check.mts [webgpu|webgl] [desk|phone|broken|wounds|acts|first|again|mend|twins|wall|parts [who,..]|early [cpu slowdown] [Mbit/s]]
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { browser } from '../../filmlab/serve';
import { locked } from '../../filmqa/children';

const root = process.env.PLAY ?? '/Users/wesner/Workspace/mi-pixar/play', dir = '/Users/wesner/Workspace/mi-pixar/shots/play', backend = process.argv[2] ?? 'webgpu', mode = process.argv[3] ?? 'desk';
mkdirSync(dir, { recursive: true });
const types: Record<string, string> = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.webp': 'image/webp', '.glb': 'model/gltf-binary' };
let refuse = '';
const server = createServer((req, res) => {
  const path = decodeURIComponent(req.url!.split('?')[0]).replace('/some/place/', '/'), file = root + (path === '/' ? '/index.html' : path);
  res.setHeader('content-security-policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'");
  if (!req.url!.startsWith('/some/place/') || !existsSync(file) || (refuse && path.includes(refuse))) return void res.writeHead(404).end();
  res.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream');
  res.setHeader('content-length', statSync(file).size);
  createReadStream(file).pipe(res);
});
await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/some/place/`, b = await browser();
try {
  const phone = mode === 'phone', context = await b.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await context.newPage(), errors: string[] = [], outside: string[] = [];
  page.on('pageerror', e => errors.push(String(e.stack ?? e)));
  page.on('console', m => /error|warning/.test(m.type()) && errors.push(m.text().slice(0, 400)));
  page.on('request', r => r.url().startsWith(base) || outside.push(r.url()));
  if (mode === 'broken') refuse = 'zombie.glb';
  // COLD=1: a number nobody used before in every WebGL shader, so that no cache of the driver knows it, as on a first visit.
  if (process.env.COLD) await page.addInitScript(`{ const G = WebGL2RenderingContext.prototype, was = G.shaderSource, salt = (Math.random() * 1e-7).toFixed(14); G.shaderSource = function (s, t) { const k = t.lastIndexOf('}'); return was.call(this, s, t.slice(0, k) + (t.includes('fragColor') ? 'fragColor.r += ' : 'gl_Position.w += ') + salt + ';' + t.slice(k)); }; }`);
  const cdp = await context.newCDPSession(page);
  if (mode === 'desk') { await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: 50e6 / 8, uploadThroughput: 1e6 }); }
  // A slow line and a slow machine, and a visitor who clicks as soon as there is something to click.
  if (mode === 'early') {
    const slow = +(process.argv[4] ?? 4), line = +(process.argv[5] ?? 40);
    await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 30, downloadThroughput: (line * 1e6) / 8, uploadThroughput: 1e6 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
    await page.addInitScript(`{ const log = (window.story = []); let was = '', longest = 0, t0 = performance.now(); addEventListener('click', e => log.push([Math.round(performance.now()), 'CLICK ' + e.target.textContent.slice(0, 20), Math.round(performance.now() - e.timeStamp) + ' ms late']), true); setInterval(() => { const n = performance.now(); longest = Math.max(longest, n - t0); t0 = n; const l = document.querySelector('#load'), w = document.querySelector('#wait'), on = [...document.querySelectorAll('aside .row')].slice(0, 1).flatMap(r => [...r.children]).filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.textContent).join(); const now = [l && !l.hidden ? 'curtain: ' + document.querySelector('#say').textContent : 'open', 'marked ' + on, 'figure ' + (window.lab?.me?.who ?? '-')].join(' | '); if (now !== was) log.push([Math.round(n), now, 'longest stop ' + Math.round(longest)]), (was = now), (longest = 0); }, 30); }`);
    const at = Date.now(), files: string[] = [];
    page.on('requestfinished', r => files.push(`${Date.now() - at} ${r.url().split('/').slice(-2).join('/').slice(0, 40)}`));
    const tell = async (what: string) => { console.warn(`## ${what}`); for (const x of (await page.evaluate('story.splice(0)')) as unknown[][]) console.warn(x.join('  ')); };
    const button = (t: string) => page.locator('aside button', { hasText: new RegExp(`^${t}$`) }).first();
    for (const when of ['as soon as it opens', 'in a tab nobody looks at']) {
      await page.goto(base + (backend === 'webgl' ? '?backend=webgl' : ''));
      await button('Zombie').waitFor({ timeout: 90000 });
      await page.waitForFunction(() => (document.querySelector('#load') as HTMLElement).hidden, undefined, { timeout: 90000, polling: 20 });
      const box = (await button('Zombie').boundingBox())!;
      // A page in the background gets no frames.
      if (when.includes('nobody')) await page.evaluate(`{ window.frames_ = requestAnimationFrame; window.late = []; window.requestAnimationFrame = f => late.push(f); Object.defineProperty(document, 'hidden', { value: true, configurable: true }); }`);
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      if (when.includes('nobody')) {
        const t = Date.now();
        await page.waitForFunction(() => (window as any).lab.me.who === 'zombie', undefined, { timeout: 40000, polling: 50 }).catch(() => (console.warn('BAD nothing happens without frames'), (process.exitCode = 1)));
        console.warn(`without frames: ${Date.now() - t} ms`);
        await page.evaluate(`{ window.requestAnimationFrame = frames_; Object.defineProperty(document, 'hidden', { value: false, configurable: true }); late.splice(0).forEach(f => frames_(f)); }`);
      }
      await page.waitForFunction(() => (window as any).lab?.me?.who === 'zombie' && (document.querySelector('#load') as HTMLElement).hidden, undefined, { timeout: 40000 }).catch(() => (console.warn('BAD the zombie never came'), (process.exitCode = 1)));
      await page.waitForTimeout(1500);
      await tell(when);
      if (files.length) console.warn(files.splice(0).join('\n'));
      // Two quick ones: the last click wins.
      await button('Alpha').click(); await button('Resident').click();
      await page.waitForTimeout(9000);
      await tell('Alpha, then Resident at once');
      if ((await page.evaluate('lab.me.who')) !== 'resident') { console.warn('BAD not the last one clicked'); process.exitCode = 1; }
    }
    console.warn(errors.join('\n') || 'no errors');
    throw 'done';
  }
  let n = 0;
  const shot = async (name: string) => void (await page.screenshot({ path: `${dir}/${backend}-${mode}-${String(n++).padStart(2, '0')}-${name}.jpg`, type: 'jpeg', quality: 86, scale: phone ? 'device' : 'css' }));
  const state = async (what: string) => console.warn(what, JSON.stringify(await page.evaluate(() => { const { lab } = window as any, c = document.querySelector('canvas')!, i = lab.me.figure.intent; return { who: lab.me.who, mode: lab.me.figure.mode, x: +i.x.toFixed(2), z: +i.z.toFixed(2), a: +lab.eye.a.toFixed(2), d: +lab.eye.d.toFixed(2), pixels: `${c.width}x${c.height}`, meter: document.querySelector('#meter')!.textContent }; })));
  const begun = Date.now();
  await page.goto(base + (backend === 'webgl' ? '?backend=webgl' : ''));
  await page.waitForTimeout(350); await shot('loading');
  await page.waitForFunction(() => 'ready' in window || !(document.querySelector('#again') as HTMLElement).hidden, undefined, { timeout: 60000 });
  if (!(await page.evaluate(() => 'ready' in window))) console.warn('BAD it does not start:', await page.evaluate('failed ?? say.textContent'), errors.join('\n'));
  else await page.evaluate(locked());
  console.warn(`start ${Date.now() - begun} ms, by the page's own clock ${await page.evaluate(() => Math.round((window as any).ready))} ms`);
  const where = (bone: string) => page.evaluate(bone => { const { lab } = window as any, v = lab.me.model.bone(bone).getWorldPosition(new lab.eye.to.constructor()).project(lab.camera); return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight }; }, bone);
  const press = (name: string, exact = true) => page.getByRole('button', { name, exact }).first().click();
  const pause = (ms: number) => page.waitForTimeout(ms);
  await pause(900); await shot('start'); await state('start');
  if (mode === 'broken') {
    await page.locator('aside button', { hasText: 'Zombie' }).first().click(); await pause(2500); await shot('message');
    refuse = '';
    await press('Try again'); await pause(4000); await shot('after'); await state('after');
  } else if (phone) {
    const finger = (type: string, points: { x: number; y: number }[]) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: points.map((p, id) => ({ ...p, id })) });
    await page.touchscreen.tap(330, 770); await pause(1300); await shot('walk'); await state('tap to walk');
    const h = await where('handL'); await finger('touchStart', [h]); for (let i = 1; i < 12; i++) await finger('touchMove', [{ x: h.x + i * 9, y: h.y - i * 8 }]); await pause(400); await shot('hand'); await finger('touchEnd', []);
    await pause(900); await state('before pinch');
    await finger('touchStart', [{ x: 150, y: 500 }]); await finger('touchStart', [{ x: 150, y: 500 }, { x: 240, y: 500 }]); for (let i = 1; i < 14; i++) await finger('touchMove', [{ x: 150 - i * 4 + i * 3, y: 500 }, { x: 240 + i * 4 + i * 3, y: 500 }]); await finger('touchEnd', []);
    await pause(500); await shot('pinch'); await state('after pinch');
    await press('Portrait'); await pause(1300); await shot('portrait'); await press('Close'); await press('Controls'); await pause(900); await shot('controls'); await press('Portrait'); await pause(1200); await shot('controls-portrait');
  } else if (mode === 'wounds') {
    // Every face and every cut, with the buttons, as a visitor does it.
    for (const who of process.argv[4]?.split(',') ?? ['Heroine', 'Resident', 'Zombie', 'Alpha']) {
      const button = (t: string, nth = 0) => page.locator('aside button', { hasText: new RegExp(`^${t}$`) }).nth(nth).click();
      await button(who); await pause(3500); await press('Portrait'); await pause(1000);
      for (const f of ['Happy', 'Afraid', 'Angry', 'Pain', 'Sad', 'Tired']) { await button(f); await pause(900); await shot(`${who}-${f}`); }
      await button('Calm'); await press('Close'); await pause(900);
      await button('Left arm'); await pause(450); await shot(who + '-arm'); await button('Right arm'); await pause(1800); await shot(who + '-arms');
      await button('Head', 1); await pause(2200); await shot(who + '-head'); await button('Heal'); await pause(3500);
      await button('Left leg'); await pause(350); await shot(who + '-leg'); await pause(2500); await shot(who + '-leg-later'); await state(who);
    }
  } else if (mode === 'first') {
    // The longest standstill of the picture at each first use. `now`: does not wait for what the page loads in the background.
    const button = (t: string, nth = 0) => page.locator('aside button', { hasText: new RegExp(`^${t}$`) }).nth(nth), hurry = process.argv[4] === 'now';
    await page.evaluate(`{ window.gap = window.curtain = 0; let t = performance.now(); const f = () => { const n = performance.now(); if (!document.querySelector('#load').hidden) curtain += n - t; else gap = Math.max(gap, n - t); t = n; requestAnimationFrame(f); }; requestAnimationFrame(f); }`);
    const use = async (what: string, act: () => Promise<unknown>, ms = 1500) => { await page.evaluate(() => { const w = window as any; w.gap = w.curtain = 0; }); await act(); await pause(ms); const r = await page.evaluate(() => { const w = window as any; return [w.gap, w.curtain].map(Math.round); }); console.warn(`${what.padEnd(34)} worst ${String(r[0]).padStart(5)} ms${r[1] > 20 ? `, loading bar ${r[1]} ms` : ''}`); };
    await use('nothing, after the start', async () => hurry || page.waitForFunction(() => (window as any).lab.prepared !== false, undefined, { timeout: 90000 }), hurry ? 0 : 1500);
    for (const who of ['Heroine', 'Resident', 'Zombie', 'Alpha']) {
      if (who !== 'Heroine') await use(who, () => button(who).click(), 3500);
      await use(`${who}: bat`, () => button('Forehand').click()); await use(`${who}: pistol`, () => button('Shoot').click()); await use(`${who}: throw`, () => button('Throw').click());
      const foe = { Heroine: 'Alpha', Resident: 'Zombie', Zombie: 'Resident', Alpha: 'Zombie' }[who]!;
      await use(`${who}: against ${foe}`, () => button(foe, 1).click(), 3500); await use(`${who}: hits ${foe}`, () => button('Forehand').click()); await use(`${who}: opponent leaves`, () => button('None').click());
      await use(`${who}: left arm`, () => button('Left arm').click()); await use(`${who}: right arm`, () => button('Right arm').click()); await use(`${who}: left leg`, () => button('Left leg').click()); await use(`${who}: head`, () => button('Head', 1).click());
      await use(`${who}: heal`, () => button('Heal').click(), 2500); await use(`${who}: left arm again`, () => button('Left arm').click()); await use(`${who}: heal again`, () => button('Heal').click(), 2500);
    }
  } else if (mode === 'again') {
    // Copies of a figure share materials, geometry and bones' rest places. Everything shared, and the whole state of a new copy,
    // must be the same after eight rounds of pain, shots, blows, cuts and healing.
    await page.waitForFunction(() => (window as any).lab.prepared !== false, undefined, { timeout: 90000 });
    await page.evaluate(`{
      const sum = a => { let h = 2166136261; const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619); return h >>> 0; };
      const plain = (x, deep = 0) => x === null || typeof x !== 'object' ? (typeof x === 'function' ? undefined : x) : ArrayBuffer.isView(x) ? sum(x) : deep > 5 ? undefined : Array.isArray(x) ? x.map(y => plain(y, deep + 1)) : x.isColor || x.isVector2 || x.isVector3 ? x.toArray() : x.isNode || x.isTexture || x.isObject3D || x.isMaterial ? undefined : Object.fromEntries(Object.entries(x).filter(([k]) => k !== 'pupilSize' && k !== 'pupilRest').map(([k, y]) => [k, plain(y, deep + 1)]));
      // Every number the drawn shaders of the figure really read (all but matrices), taken from the renderer's own lists.
      const objects = lab.stage.renderer._objects, drawn = new Map(), get = objects.get;
      objects.get = function (object, material, ...more) { const r = get.call(this, object, material, ...more); if (!drawn.has(object)) drawn.set(object, new Set()); drawn.get(object).add(r); return r; };
      const uniforms = m => [...(drawn.get(m) ?? [])].flatMap(r => r.getBindings().flatMap(b => b.bindings).filter(g => g.name === 'object').flatMap(g => (g.uniforms ?? []).map(u => u.getValue()).filter(v => typeof v === 'number' || (v?.toArray && !v.elements)).map(v => (typeof v === 'number' ? v : v.toArray()))));
      const of = () => { const d = lab.me, out = {}; d.model.meshes.forEach((m, i) => { const g = m.geometry, p = out['mesh ' + i + ' ' + m.name] = {}; for (const [k, a] of Object.entries(g.attributes)) p[k] = sum(a.array); for (const [k, l] of Object.entries(g.morphAttributes)) p['shape ' + k] = l.map(a => sum(a.array)); p.index = g.index && sum(g.index.array); p.visible = m.visible; p.material = Object.fromEntries(Object.entries(m.material).filter(([k, x]) => /number|boolean|string/.test(typeof x) && !/version|uuid/.test(k))); p.extra = plain(m.material.userData); p.uniforms = uniforms(m); p.drawn = drawn.has(m); p.rest = m.skeleton?.boneInverses.map(b => b.elements.slice()); });
        out.skeleton = plain(d.skeleton); return out; };
      const fresh = () => { const d = lab.me, out = { lost: d.lost.length, pieces: d.gore.root.children.length, wounds: d.figure.wounds?.length, pain: d.figure.feel.pain, count: d.model.meshes.length, held: ['bat', 'pistol'].map(n => d.model.bone('held_' + n).visible) }; return out; };
      const diff = (a, b, at = '') => { if (a === b || (a !== a && b !== b)) return []; if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return [at + ': ' + JSON.stringify(a) + ' -> ' + JSON.stringify(b)]; return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(k => diff(a[k], b[k], at + '/' + k)); };
      const eyes = () => lab.me.model.meshes.map(m => m.material.userData).filter(u => u.pupilSize).map(u => u.pupilSize.value);
      const run = n => { for (let i = 0; i < n; i++) lab.me.tick(1 / 60); lab.me.show(1); };
      window.again = async (who, spoil) => {
        lab.run(false);
        const calm = async () => { await lab.choose('heroine' === who ? 'resident' : 'heroine'); await lab.choose(who); lab.me.shown.express(); run(1); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); lab.stage.render(); return { state: of(), fresh: fresh(), weights: lab.me.model.meshes.map(m => m.morphTargetInfluences?.map(w => +w.toFixed(5))), eyes: eyes() }; };
        const first = await calm(), sizes = [];
        for (let k = 0; k < 8; k++) {
          lab.me.shown.express('pain', 1, 9); run(60);
          const low = eyes()[0];
          lab.me.figure.hit(2, Array.from(lab.me.figure.body.X.slice(6, 9)), [0, 0, 60], 0.3);
          run(20);
          if (k % 2) for (const l of ['armL', 'shinR', 'foreArmR', 'head']) lab.me.cut(l), run(15);
          if (k === 7 && spoil) for (const m of lab.me.model.meshes) for (const r of drawn.get(m) ?? []) for (const u of r.getBindings().flatMap(b => b.bindings).filter(g => g.name === 'object').flatMap(g => g.uniforms ?? [])) if (typeof u.getValue() === 'number' && u.nodeUniform) u.nodeUniform.value *= 0.9;
          const now = await calm();
          sizes.push([low, now.eyes[0]]);
          if (k === 7) { const bad = diff(first, now); lab.run(true); return { first: first.eyes, sizes, bad: bad.slice(0, 12), n: bad.length, uniforms: Object.values(first.state).reduce((n, p) => n + (p.uniforms?.length ?? 0), 0) }; }
        }
      };
    }`);
    for (const who of ['heroine', 'resident', 'zombie', 'alpha']) {
      const r = (await page.evaluate(`again('${who}', ${process.argv.includes('spoil')})`)) as { first: number[]; sizes: number[][]; bad: string[]; n: number; uniforms: number };
      console.warn(`${who}: pupil new ${r.first.map(x => x.toFixed(4))}; in pain > chosen again ${r.sizes.map(s => s.map(x => x.toFixed(3)).join(' > ')).join(', ')}; ${r.uniforms} uniforms compared; ${r.n ? `${r.n} DIFFERENCES\n  ${r.bad.join('\n  ')}` : 'everything else the same'}`);
      if (r.n || !r.uniforms) process.exitCode = 1;
    }
  } else if (mode === 'twins') {
    // Two of the same kind on the page: each has pupils of its own, read from what is really drawn.
    await page.waitForFunction(() => (window as any).lab.prepared !== false, undefined, { timeout: 90000 });
    for (const who of ['zombie', 'alpha', 'resident', 'heroine']) {
      const r = (await page.evaluate(`(async () => {
        await lab.choose('${who}'); await lab.oppose('${who}'); lab.run(false);
        lab.me.shown.express('pain', 1, 9); lab.foe.shown.express();
        for (let i = 0; i < 60; i++) lab.me.shown.tick(1 / 60), lab.foe.shown.tick(1 / 60);
        const o = lab.stage.renderer._objects, get = o.get, seen = [];
        lab.me.show(1); lab.foe.show(1);
        const eye = d => d.model.meshes.find(m => m.material.userData.pupilSize), mine = eye(lab.me), other = eye(lab.foe), read = {};
        o.get = function (...a) { const x = get.apply(this, a); if (a[0] === mine || a[0] === other) seen.push([a[0], x]); return x; };
        lab.stage.scene.updateMatrixWorld(true); lab.stage.render(); o.get = get;
        for (const [m, x] of seen) for (const g of x.getBindings().flatMap(b => b.bindings).filter(g => g.name === 'object')) { const u = g.uniforms?.find(u => u.nodeUniform?.node === m.material.userData.pupilSize); if (u) read[m === mine ? 'me' : 'foe'] = g.buffer[u.offset]; }
        lab.run(true);
        return { drawn: seen.length, eyes: lab.me.model.meshes.filter(m => m.material.userData.pupilSize).map(m => m.name + ' ' + m.visible), read, want: { me: mine.userData.pupil, foe: other.userData.pupil } };
      })()`)) as { read: { me: number; foe: number }; want: { me: number; foe: number } };
      const ok = Math.abs(r.read.me - r.want.me) < 1e-4 && Math.abs(r.read.foe - r.want.foe) < 1e-4 && Math.abs(r.want.me - r.want.foe) > 0.01;
      console.warn(ok ? 'ok ' : 'BAD', who, JSON.stringify(r));
      if (!ok) process.exitCode = 1;
    }
    await shot('twins');
  } else if (mode === 'parts') {
    // Every cut of every figure: no corner without a number, no scrap left hanging above a neck without a head, the lost part in the picture.
    for (const who of process.argv[4]?.split(',') ?? (await page.evaluate(`fetch('./play.js').then(() => ['heroine', 'resident', 'zombie', 'alpha'])`)) as string[]) for (const limb of ['armL', 'foreArmR', 'legL', 'shinR', 'head', 'armL,foreArmR,head']) {
      const bad = (await page.evaluate(`(async () => {
        await lab.choose('${who}'); if (lab.me.lost.length) await lab.choose('${who}'); lab.run(false);
        const d = lab.me, neck = d.skeleton && d.model.bone('head'), bad = []; for (const l of '${limb}'.split(',')) { d.cut(l); lab.run(true); await new Promise(r => setTimeout(r, l === '${limb}' ? 0 : 900)); lab.run(false); }
        const look = (m, where) => { const g = m.geometry, X = g.attributes._rest ?? g.attributes.position; for (const [n, a] of Object.entries(g.attributes)) { let k = 0; for (let i = 0; i < a.array.length; i++) if (Number.isNaN(a.array[i])) k++; if (k) bad.push(where + ' ' + m.name + ' ' + n + ': ' + k + ' of ' + a.array.length + ' not a number'); } return X; };
        const whole = d.from.model.bone('head').getWorldPosition(new lab.eye.to.constructor()).y;
        for (const m of d.model.meshes) if (m.visible) { const X = look(m, 'body'); if (/head/.test('${limb}') && !/wound|bat|pistol/.test(m.name) && !/cloth/.test(m.material.name)) { let k = 0, w = [9, -9]; for (let i = 0; i < X.count; i++) if (X.getY(i) > whole + 0.06) k++, w = [Math.min(w[0], X.getY(i)), Math.max(w[1], X.getY(i))]; if (k) bad.push('left above the neck: ' + m.name + ' ' + m.material.name + ' ' + k + ' corners, ' + w.map(y => (y - whole).toFixed(3))); } }
        const parts = d.gore.meshes(); for (const m of parts) look(m, 'part'); if (!parts.length) bad.push('no lost part');
        lab.run(true); return bad;
      })()`)) as string[];
      console.warn(bad.length ? 'BAD' : 'ok ', who, limb, bad.join('; '));
      if (bad.length) process.exitCode = 1;
    }
  } else if (mode === 'wall') {
    // A wall (its middle at -3.6, 0.4) between lens and figure is glass, any other is solid; the lens keeps its distance.
    if (process.argv[4]) await page.evaluate(`lab.choose('${process.argv[4]}')`);
    for (const [x, z, a] of [[1.2, -2.4, 0.9], [-2.2, -1.2, -1.2], [-0.16, 0.52, Math.atan2(-4.76, -1.66)], [-2.9, 0.4, -Math.PI / 2], [-4.6, 0.6, Math.PI / 2], [0, 0, 0.6]]) {
      await page.evaluate(`{ const i = lab.me.figure.intent; i.x = ${x}; i.z = ${z}; lab.me.reset(lab.me.figure.world, ${x}, ${z}, 0.6); lab.eye.a = ${a}; lab.eye.e = 0.24; lab.eye.d = 5.2 * Math.max(0.9, lab.me.skeleton.height / 1.45); }`);
      await page.waitForTimeout(1500);
      const r = (await page.evaluate(`(() => { const c = lab.camera.position, X = lab.me.figure.body.X, w = lab.me.figure.world, to = [lab.eye.to.x, lab.eye.to.y, lab.eye.to.z], from = [c.x + to[0], c.y, c.z + to[2]]; const walls = []; lab.stage.scene.traverse(o => o.userData.box?.hy > 0.9 && walls.push(+o.userData.there.toFixed(2))); let hit = 0; for (let k = 0; k <= 200; k++) { const p = to.map((v, i) => v + (from[i] - v) * k / 200); if (w.depth([0, 0, 0], ...p) > 0) hit++; } return { hit, wall: walls[0], far: +Math.hypot(...from.map((v, i) => v - to[i])).toFixed(2) }; })()`)) as { hit: number; wall: number; far: number }, bad = r.hit ? r.wall > 0.15 : false;
      console.warn(bad ? 'BAD' : 'ok ', x, z, a.toFixed(2), JSON.stringify(r));
      if (bad || Math.abs(r.far - ((await page.evaluate('lab.eye.d * lab.eye.wide')) as number)) > 0.1) { console.warn('BAD hidden, or the lens moved'); process.exitCode = 1; }
      await shot(`wall-${process.argv[4] ?? ''}${x}`);
    }
  } else if (mode === 'mend') {
    // A figure whose numbers break comes back where it was; without that everybody would be gone until the page is loaded again.
    await page.waitForFunction(() => (window as any).lab.prepared !== false, undefined, { timeout: 90000 });
    for (const [what, act] of [['me', 'lab.me.figure.body.X.fill(NaN)'], ['me without an arm', "lab.me.cut('armL'); lab.me.figure.body.X.fill(NaN)"], ['the opponent', 'lab.foe.figure.body.X.fill(NaN)'], ['both', 'lab.me.figure.intent.x = NaN; lab.foe.figure.body.X.fill(NaN)']] as const) {
      await page.evaluate(`(async () => { lab.me.figure.intent.x = 0.8; await lab.oppose('zombie'); })()`);
      await page.waitForTimeout(500);
      await page.evaluate(`{ ${act} }`);
      await page.waitForTimeout(900);
      const now = (await page.evaluate(`({ me: lab.me.sound, foe: lab.foe?.sound, who: lab.me.who, foeIs: lab.foe?.who, x: lab.me.figure.intent.x, eye: lab.eye.to.x })`)) as { me: boolean; foe: boolean; x: number; eye: number };
      const ok = now.me && now.foe && Math.abs(now.x - 0.8) < 0.6 && Number.isFinite(now.eye);
      console.warn(ok ? 'ok ' : 'BAD', what, JSON.stringify(now));
      if (!ok) process.exitCode = 1;
      await shot(what.replaceAll(' ', '-'));
    }
  } else if (mode === 'acts') {
    // Every figure strikes, shoots, is shot, loses an arm and takes the stairs.
    for (const who of ['Heroine', 'Resident', 'Zombie', 'Alpha']) {
      const button = (t: string, nth = 0) => page.locator('aside button', { hasText: new RegExp(`^${t}$`) }).nth(nth).click();
      await button(who); await pause(3500);
      await button(who === 'Zombie' ? 'Resident' : 'Zombie', 1); await pause(3500);
      if (who === 'Zombie' || who === 'Alpha') await button(who === 'Alpha' ? 'Slam' : 'Claw'); else await button('Forehand');
      for (let i = 0; i < 4; i++) { await pause(130); await shot(`${who}-strike${i}`); }
      await pause(1500); await button('Heal'); await button('Pistol'); await pause(900); await button('Shoot'); await pause(60); await shot(who + '-shoot'); await pause(1200);
      await button('None'); await pause(400); await button('Nothing'); await button('Belly'); await pause(180); await shot(who + '-shot'); await pause(900); await shot(who + '-shot-later'); await button('Heal'); await pause(1200);
      // The goal is set directly: from here the stairs may lie outside the picture.
      const walk = (x: number, run: boolean) => page.evaluate(([x, run]) => { const { lab } = window as any; lab.eye.a = 0; lab.me.puppet.goal = { x, z: -0.5, run }; }, [x, run] as const);
      for (const run of [false, true]) {
        await walk(1.6, false); await pause(3500); await walk(4.9, run);
        for (let i = 0; i < (run ? 6 : 5); i++) { await pause(run ? 280 : 650); await shot(`${who}-stairs-${run ? 'run' : 'walk'}${i}`); }
        await state(`${who} ${run ? 'ran' : 'walked'}`); await pause(800);
      }
      await button('Left arm'); await pause(120); await shot(who + '-cut');
    }
  } else {
    await press('Portrait'); await pause(1400); await shot('portrait');
    for (const l of ['Studio', 'Night']) { await press(l); await pause(500); await shot('portrait-' + l); }
    await press('Day'); await press('Game view'); await pause(1400); await shot('game'); await state('game');
    await press('Night'); await pause(400); await shot('game-night'); await press('Day'); await press('Close'); await pause(1400);
    const h = await where('handL'); await page.mouse.move(h.x, h.y); await page.mouse.down(); await page.mouse.move(h.x + 130, h.y - 110, { steps: 12 }); await pause(500); await shot('hand'); await page.mouse.up(); await pause(800);
    await page.mouse.click(330, 640); await pause(900); await shot('walk'); await state('walk');
    await page.mouse.move(700, 450); await page.mouse.down({ button: 'right' }); await page.mouse.move(520, 480, { steps: 8 }); await page.mouse.up({ button: 'right' }); await page.mouse.wheel(0, -300); await pause(500); await state('turned');
    const f = await where('footR'); await page.mouse.move(f.x, f.y); await page.mouse.down(); await page.mouse.move(f.x + 60, f.y - 170, { steps: 10 }); await pause(500); await shot('foot'); await page.mouse.up(); await pause(3500); await state('after the foot');
    for (const who of ['Alpha', 'Zombie', 'Resident']) { await page.locator('aside button', { hasText: who }).first().click(); await pause(3800); await press('Portrait'); await pause(1300); await shot(who + '-portrait'); await press('Close'); await pause(1200); await shot(who); await state(who); }
    await page.locator('aside button', { hasText: 'Heroine' }).first().click(); await pause(1000);
    await page.locator('aside button', { hasText: 'Zombie' }).nth(1).click(); await pause(3500); await press('Forehand'); await pause(260); await shot('strike'); await press('Night'); await pause(900); await press('Shoot'); await pause(700); await press('Shoot'); await pause(100); await shot('shoot'); await state('two figures');
    await press('Hide'); await pause(500); await shot('folded');
  }
  await pause(1500); await state('end');
  console.warn(outside.length ? 'OUTSIDE: ' + outside.join(' ') : 'no request outside the folder');
  console.warn(errors.length ? 'MESSAGES:\n' + [...new Set(errors)].join('\n').slice(0, 3000) : 'no errors');
} catch (e) {
  if (e !== 'done') throw e;
} finally {
  await b.close();
  server.close();
}
