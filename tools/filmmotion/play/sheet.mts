// Contact sheets of the page's figures: node --import tsx tools/filmmotion/play/sheet.mts eyes|far|faces|cuts|row|try [figure,..] [--tag x] [--models /Users/wesner/Workspace/mi-pixar/play-src] [--backend webgl]
//   eyes: 8 directions x 3 gazes, one sheet per light; far: the same from the game's camera; cuts: every limb, wound and piece; row: all figures at one scale
//   try: --shots '[["cut shinL", 12, {"at":"head","lift":0,"d":1.5,"yaw":0,"e":0}], ..]': a line for the page (or 'cut x'), ticks after it, the camera
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, open, serve, temp as folder } from '../../filmlab/serve';
import { locked } from '../../filmqa/children';

const a = process.argv.slice(2), opt = (n: string, d: string) => { const i = a.indexOf('--' + n); return i < 0 ? d : a.splice(i, 2)[1]; };
const models = opt('models', ''), tag = opt('tag', ''), backend = opt('backend', 'webgpu'), tries = JSON.parse(opt('shots', '[]')) as [string, number, object][], what = a[0], who = (a[1] ?? 'heroine,resident,zombie,alpha').split(','), dir = '/Users/wesner/Workspace/mi-pixar/shots/sheets', temp = folder('filmsheet');
mkdirSync(dir, { recursive: true }); 
const { origin, close } = await serve(0, resolve(dirname(fileURLToPath(import.meta.url)), '../page')), b = await browser();
let n = 0;
try {
  const px = what === 'far' ? 150 : what === 'eyes' ? 200 : what === 'row' ? 700 : 330, page = await b.newPage({ viewport: { width: px, height: px }, deviceScaleFactor: 1.5 }), errors = (models && (await page.route(/\/life\/\w+\.glb$/, r => r.fulfill({ path: `${models}/${r.request().url().split('/').pop()}` }))), await open(page, `${origin}/?headless=1&ratio=1.5&figure=${who[0]}${backend === 'webgl' ? '&backend=webgl' : ''}`));
  page.on('console', m => /EYEBALL|no wound/.test(m.text()) && console.warn(m.text()));
  await page.evaluate(locked());
  await page.addStyleTag({ content: 'aside{display:none!important}' });
  await page.evaluate(() => {
    const w = window as any, { lab } = w, V = lab.eye.to.constructor;
    w.gaze = [0, 0];
    w.tick = (k: number) => { for (let i = 0; i < k; i++) lab.me.tick(1 / 60); };
    w.choose = async (who: string) => { await lab.choose(who); const d = lab.me; d.figure.intent.yaw = 0; d.reset(d.figure.world, 0, 0, 0); if (!d.hooked) { const show = d.show.bind(d); d.hooked = true; d.show = (t: number) => { show(t); if (w.gaze) for (const e of ['eyeL', 'eyeR']) d.model.bone(e)?.quaternion.setFromAxisAngle(new V(-w.gaze[1], w.gaze[0], 0).normalize(), Math.hypot(...w.gaze as [number, number])); }; } w.tick(40); };
    // `at`: a joint, a wound or a place; `yaw` around the figure.
    w.shot = async (o: { at: string; lift: number; d: number; yaw: number; e: number }) => {
      const { me, eye, stage } = lab, p = new V();
      me.show(1); me.root.parent.position.set(0, 0, 0); me.root.parent.updateMatrixWorld(true);
      const target = o.at.startsWith('piece') ? me.gore.root.children.at(-1) : me.model.bone(o.at);
      if (o.at === 'middle') p.set(0, me.skeleton.height / 2, 0); else if (target) target.getWorldPosition(p);
      eye.to.copy(p); eye.to.y += o.lift; eye.a = o.yaw; eye.e = o.e; eye.d = o.d; eye.wide = 1;
      for (let i = 0; i < 2; i++) lab.frame(0);
      await new Promise(done => requestAnimationFrame(done));
      lab.frame(0);
      const c = document.querySelector('canvas')!, f = document.createElement('canvas');
      f.width = c.width; f.height = c.height;
      f.getContext('2d')!.drawImage(c, 0, 0);
      void stage;
      return f.toDataURL('image/jpeg', 0.92);
    };
  });
  const files: { f: string; t: string }[] = [], ev = (f: string) => page.evaluate(f);
  const shot = async (t: string, o: object) => { const f = `${temp}/${n++}.jpg`; writeFileSync(f, Buffer.from((await ev(`shot(${JSON.stringify(o)})`) as string).split(',')[1], 'base64')); files.push({ f, t }); };
  const sheet = (name: string, columns: number) => {
    const out = `${dir}/${name}${tag}${backend === 'webgl' ? '-webgl' : ''}.jpg`, rows: string[] = [];
    for (let i = 0; i < files.length; i += columns) {
      const row = `${temp}/row${n++}.png`;
      execFileSync('magick', [...files.slice(i, i + columns).flatMap(x => ['(', x.f, '-gravity', 'southwest', '-font', '/System/Library/Fonts/Supplemental/Arial.ttf', '-pointsize', '15', '-fill', 'white', '-undercolor', '#0008', '-annotate', '+4+4', x.t, ')']), '+append', row]);
      rows.push(row);
    }
    execFileSync('magick', [...rows, '-append', '-quality', '88', out]);
    files.length = 0;
    console.warn(out);
  };
  const size = async () => (await ev('lab.me.skeleton.height')) as number;
  if (what === 'row') { for (const w of who) { await ev(`gaze=null,choose('${w}')`); await shot(w, { at: 'middle', lift: 0.35, d: 7.5, yaw: 0.35, e: 0.1 }).catch(e => console.warn(e)); } sheet('row', 4); }
  else for (const w of who) {
    await ev(`choose('${w}')`);
    const h = await size(), big = w === 'alpha' ? 1.5 : w === 'zombie' ? 1.25 : 1;
    if (what === 'eyes' || what === 'far') for (const rig of ['studio', 'day', 'night']) {
      await ev(`lab.stage.use('${rig}')`);
      for (const [g, name] of [[[0, 0], 'front'], [[0.4, 0], 'left'], [[-0.25, 0.25], 'right up']] as const) for (let k = 0; k < 8; k++) {
        await ev(`gaze=${JSON.stringify(g)}`);
        await shot(`${name} ${k * 45}`, what === 'eyes' ? { at: 'eyeL', lift: 0, d: 0.95 * big, yaw: (k * Math.PI) / 4, e: 0.03 } : { at: 'middle', lift: 0.2, d: 19 * 0.35, yaw: (k * Math.PI) / 4, e: Math.PI * 0.2 });
      }
      sheet(`${what}-${w}-${rig}`, 8);
    }
    if (what === 'try') {
      await ev('gaze=null');
      for (const [line, ticks, camera] of tries) { await ev(line.startsWith('cut ') ? `choose('${w}').then(()=>lab.me.cut('${line.slice(4)}'))` : line || '0'); await ev(`tick(${ticks})`); await shot(`${line} +${ticks}`, camera); }
      sheet(`try-${w}`, 6);
    }
    if (what === 'faces') {
      await ev('gaze=null');
      for (const x of ['', 'happy', 'scared', 'angry', 'pain', 'sad', 'tired', 'roar']) { await ev(`lab.me.shown.express(${x ? `'${x}'` : ''}${x && ',1,Infinity'}),tick(45)`); await shot(x || 'calm', { at: 'head', lift: 0.12 * h * 0.7, d: 1.35 * big, yaw: 0.35, e: 0.04 }); }
      sheet(`faces-${w}`, 4);
    }
    if (what === 'cuts') {
      await ev('gaze=null');
      const near: Record<string, [string, number]> = { head: ['neck', 0.5], armL: ['armL', 1.1], armR: ['armR', -1.1], foreArmL: ['foreArmL', 0.9], foreArmR: ['foreArmR', -0.9], legL: ['legL', 0.6], legR: ['legR', -0.6], shinL: ['shinL', 0.6], shinR: ['shinR', -0.6] };
      for (const [limb, [bone, yaw]] of Object.entries(near)) {
        await ev(`choose('${w}').then(()=>lab.me.cut('${limb}')).then(()=>tick(6))`);
        await shot(limb, { at: bone, lift: limb === 'head' ? 0.03 : -0.05 * h, d: 1.5 * big, yaw, e: limb === 'head' ? 0.35 : 0.05 });
        await ev('tick(100)');
        await shot(limb + ' later', { at: 'middle', lift: -0.1 * h, d: 4.2 * big, yaw, e: 0.3 });
        await shot(limb + ' piece', { at: 'piece', lift: 0, d: 1.9 * big, yaw: yaw + 2.2, e: 0.5 });
      }
      sheet(`cuts-${w}`, 6);
    }
  }
  if (errors.length) console.warn('ERRORS', [...new Set(errors)].join('\n').slice(0, 2500));
} finally { await b.close(); close(); }
