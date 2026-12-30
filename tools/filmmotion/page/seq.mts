// A strip of anything that the page can do: a line per job, code runs at its second.
//   node --import tsx tools/filmmotion/page/seq.mts 'name|who[:foe]|0:press("Leg");0.5:walk(3,0)|--n 12 --every 0.15 --from 0.3 --az 90 --tall 1.3'
// In the code: press(button), go(ahead, aside, run), me, foe, lab. Turned with the figure at the start; --az 0 looks at its face.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, open, serve } from '../../filmlab/serve';

const dir = '/Users/wesner/Workspace/mi-pixar/motion', temp = `${tmpdir()}/filmseq`;
mkdirSync(temp, { recursive: true });
const { origin, close } = await serve(0, dirname(fileURLToPath(import.meta.url))), b = await browser();
try {
  for (const job of process.argv.slice(2)) {
    const [name, cast, script, options = ''] = job.split('|'), [who, foe] = cast.split(':'), opt = (n: string, d: number) => Number(new RegExp(`--${n} (\\S+)`).exec(options)?.[1] ?? d);
    const n = opt('n', 12), every = opt('every', 0.15), from = opt('from', 0.1), page = await b.newPage({ viewport: { width: 520, height: 460 } }), errors = await open(page, `${origin}/?headless=1&figure=${who}${foe ? '&opponent=' + foe : ''}`), files: string[] = [];
    await page.evaluate(({ az, el, tall, script }) => {
      const w = window as any, { lab } = w, i = lab.me.figure.intent;
      (document.querySelector('aside') as HTMLElement).style.display = 'none';
      document.querySelectorAll('body > div').forEach(e => { if (!e.querySelector('canvas')) (e as HTMLElement).style.display = 'none'; });
      w.press = (t: string) => { const e = [...document.querySelectorAll('aside button')].find(e => e.textContent === t); if (!e) throw Error('no button ' + t); (e as HTMLElement).click(); };
      w.go = (f: number, r = 0, run = false) => { const i = lab.me.figure.intent, s = Math.sin(i.yaw), c = Math.cos(i.yaw); lab.me.puppet.goal = { x: i.x + s * f + c * r, z: i.z + c * f - s * r, run }; };
      w.me = lab.me; w.foe = lab.foe;
      const steps = script.split(';').filter(Boolean).map((s: string) => { const k = s.indexOf(':'); return { t: Number(s.slice(0, k)), f: new Function('press', 'go', 'me', 'foe', 'lab', s.slice(k + 1)) }; });
      for (let k = 0; k < 40; k++) lab.frame(1 / 60);
      lab.eye.a = i.yaw + az * Math.PI / 180; lab.eye.e = el; lab.eye.d *= tall * 1.25;
      let t = 0;
      w.on = () => { while (steps.length && steps[0].t <= t + 1e-6) steps.shift()!.f(w.press, w.go, lab.me, lab.foe, lab); lab.frame(1 / 60); t += 1 / 60; };
    }, { az: opt('az', 60), el: opt('el', 0.12), tall: opt('tall', 0.55), script });
    for (let i = 0; i < n; i++) {
      await page.evaluate(async k => { for (let i = 0; i < k; i++) { (window as any).on(); await new Promise(done => requestAnimationFrame(done)); } }, Math.round((i ? every : from) * 60));
      const file = `${temp}/${i}.png`;
      await page.screenshot({ path: file });
      files.push(file);
    }
    const rows: string[] = [];
    for (let i = 0; i < n; i += 6) { rows.push(`${temp}/row${i}.png`); execFileSync('magick', [...files.slice(i, i + 6), '+append', rows.at(-1)!]); }
    execFileSync('magick', [...rows, '-append', '-resize', '2000x', '-quality', '88', `${dir}/seq-${name}.jpg`]);
    console.warn(name, errors.length ? errors.slice(0, 3) : 'ok');
    await page.close();
  }
} finally { await b.close(); close(); }
