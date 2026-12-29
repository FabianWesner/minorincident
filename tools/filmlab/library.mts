// The pictures of the library (filmfig/library.sh): every part on its plain person, the same lamps, one crop for one kind.
//   npx tsx tools/filmlab/library.mts DIR [KIND | KIND/NAME ..]      takes only what is missing or older than its model
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { browser, open, serve } from './serve';

type View = { joint: string | null; dy: number; tall: number; az: number; el: number; side?: number; morph?: Record<string, number> };
type Item = { job: string; /** a finished figure that wears it */ file?: string; views: View[]; eyes?: { colors: string[]; glow?: number; white?: string } | null };
const [dir, ...ask] = process.argv.slice(2);
const { items } = JSON.parse(readFileSync(`${dir}/build/index.json`, 'utf8')) as { items: Record<string, Item> };
const time = (f: string) => (existsSync(f) ? statSync(f).mtimeMs : 0);
const glb = (q: Item) => q.file ?? `${dir}/build/${q.job}/${q.job}.glb`, picture = (i: string, v: number) => `${dir}/build/pictures/${i}-${v}.png`, note = (i: string) => `${dir}/build/pictures/${i}.json`;
const pages = new Map<string, string[]>();
for (const [i, q] of Object.entries(items)) {
  if ((ask.length && !ask.includes(i) && !ask.includes(i.split('/')[0])) || !time(glb(q)) || (!q.file && readFileSync(`${dir}/build/${q.job}/made.json`, 'utf8') === 'null')) continue;
  const same = existsSync(note(i)) && readFileSync(note(i), 'utf8') === JSON.stringify([q.views, q.eyes, q.file]);
  if (same && q.views.every((_, v) => time(picture(i, v)) > time(glb(q)))) continue;
  const key = q.eyes ? `${q.job}#${i}` : q.job; // the colour of an eye is a number of its material: the same person once more, no build
  pages.set(key, [...(pages.get(key) ?? []), i]);
}
if (!pages.size) process.exit(0);
/** the same file with the eyes of one entry */
function eyes(file: string, e: NonNullable<Item['eyes']>) {
  const b = readFileSync(file), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n).toString());
  for (const m of j.materials) if (/^eye/.test(m.name)) Object.assign(m.extras, { irisColor: e.colors[1], white: e.white ?? m.extras.white, glow: e.glow });
  const s = Buffer.from(JSON.stringify(j)), json = Buffer.concat([s, Buffer.alloc((4 - (s.length % 4)) % 4, 32)]), head = Buffer.from(b.subarray(0, 20));
  head.writeUInt32LE(20 + json.length + b.length - 20 - n, 8);
  head.writeUInt32LE(json.length, 12);
  const out = `${dir}/build/eyes.glb`;
  writeFileSync(out, Buffer.concat([head, json, b.subarray(20 + n)]));
  return out;
}
const { origin, close } = await serve(), b = await browser([], pages.size > 12 ? 'long' : 'short'), started = Date.now();
let taken = 0;
try {
  const page = await b.newPage({ viewport: { width: 800, height: 800 } });
  for (const [key, list] of pages) {
    const first = items[list[0]], file = first.eyes ? eyes(glb(first), first.eyes) : glb(first);
    const errors = await open(page, `${origin}/?headless=1&rig=studio&gaze=0.6&figure=/file${file}&id=${encodeURIComponent(key)}`);
    if (errors.length) throw Error(key + ': ' + errors[0]);
    for (const i of list) try {
      mkdirSync(dirname(picture(i, 0)), { recursive: true });
      for (const [v, view] of items[i].views.entries()) {
        const data = await page.evaluate(async ({ view, name }) => {
          const lab = (window as any).lab, only = view.joint === 'ball';
          let spot = view;
          if (only) {
            // One ball at a time, a metre above the ground; the lamps follow whatever can be seen.
            for (const m of lab.f.meshes) m.visible = m.name === name;
            const m = lab.f.meshes.find((q: any) => q.visible);
            if (!m) throw Error('no ball ' + name);
            m.position.y = 1;
            spot = { ...view, joint: null, dy: 1 };
          }
          for (const [k, w] of Object.entries(view.morph ?? {})) lab.morph(k, w);
          const s = await lab.shot({ camera: 'front', width: 800, height: 800, ratio: 2, spot });
          for (const k of Object.keys(view.morph ?? {})) lab.morph(k, 0);
          return s as string;
        }, { view, name: i.split('/')[1] });
        writeFileSync(picture(i, v), Buffer.from(data.split(',')[1], 'base64'));
        taken++;
      }
      writeFileSync(note(i), JSON.stringify([items[i].views, items[i].eyes, items[i].file]));
    } catch (e) { console.log('no picture of', i, String(e).split('\n')[0]); process.exitCode = 1; }
  }
  console.log(`${taken} pictures in ${((Date.now() - started) / 1000).toFixed(0)} s`);
} finally {
  await b.close();
  close();
}
