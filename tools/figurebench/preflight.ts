// Finds what the judges cap a figure for, before a judge looks:
//   npx tsx tools/figurebench/preflight.ts [--dist <folder>] [--raw <file>] [--from <raw file>] [key…]
// Without keys: every figure. --from judges saved measurements again without a browser.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { figures } from './catalog';
import { openViewer } from './viewer';
import { probe, type Report } from './preflightProbe';
import { judge, type Finding } from './preflightRules';
const args = process.argv.slice(2);
const option = (name: string, fallback: string) => {
  const at = args.indexOf(name);
  return at < 0 ? fallback : args.splice(at, 2)[1];
};
const out = 'test-results/figurebench/preflight/';
mkdirSync(out, { recursive: true });
const dist = option('--dist', 'tools/figurebench/dist/').replace(/\/?$/, '/'),
  raw = option('--raw', out + 'raw.json'),
  from = option('--from', '');
const unknown = args.filter(key => !figures.some(f => f.key === key));
if (unknown.length) throw Error('No such figure: ' + unknown.join(', '));
const results: Record<string, Report> = from ? JSON.parse(readFileSync(from, 'utf8')) : {};
let fails = 0;

function report(name: string) {
  const [key, lod] = name.split(' ');
  const found = judge(key, lod, results[name]);
  const failed = found.filter(f => f.level === 'fail');
  fails += failed.length;
  console.log(name, failed.length ? 'FAIL' : found.length ? 'look' : 'ok');
  // One line per check and part; the clips share it.
  const lines = new Map<string, Finding[]>();
  for (const f of found) {
    const id = f.level + f.check + f.part;
    lines.set(id, [...(lines.get(id) ?? []), f]);
  }
  for (const [f, ...more] of lines.values())
    console.log(
      `  ${f.level} ${f.check}: ${f.part} ${f.text}, ${f.clip} at ${f.t.toFixed(2)} s` +
        (more.length
          ? `; also ${more
              .slice(0, 6)
              .map(m => m.clip)
              .join(', ')}${more.length > 6 ? ' +' + (more.length - 6) : ''}`
          : ''),
    );
  return [...lines.values()].map(l => l[0]).filter(f => f.t !== undefined && f.clip !== 'cuts');
}

if (from)
  Object.keys(results)
    .filter(name => !args.length || args.includes(name.split(' ')[0]))
    .forEach(report);
else {
  const { frame, errors, close } = await openViewer(dist);
  try {
    await frame.evaluate(() => window.bench.stop());
    for (const f of figures.filter(f => !args.length || args.includes(f.key)))
      for (const lod of ['lod0', 'lod1', 'lod2']) {
        const name = f.key + ' ' + lod;
        results[name] = await frame.evaluate(probe, { key: f.key, lod, rate: lod === 'lod0' ? 60 : 20 });
        const shots = report(name).slice(0, 8);
        if (errors.length) throw Error(errors.join('\n'));
        if (!shots.length) continue;
        const jpg = await frame.evaluate(shoot, shots);
        writeFileSync(out + name.replace(' ', '.') + '.jpg', Buffer.from(jpg.split(',')[1], 'base64'));
      }
  } finally {
    await close();
    writeFileSync(raw, JSON.stringify(results));
  }
  console.log('Pictures of the findings and the measurements: ' + out);
}
console.log(fails ? fails + ' faults' : 'No faults');
process.exitCode = fails ? 1 : 0;

/** In the page: the moment of each finding, side by side. */
function shoot(shots: Finding[]) {
  const { bench } = window;
  const size = 300,
    sheet = document.createElement('canvas'),
    ctx = sheet.getContext('2d')!;
  sheet.width = size * Math.min(4, shots.length);
  sheet.height = (size + 20) * Math.ceil(shots.length / 4);
  ctx.fillStyle = '#45535b';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.fillStyle = 'white';
  ctx.font = '12px monospace';
  bench.resize(size, size);
  shots.forEach((s, i) => {
    const x = (i % 4) * size,
      y = Math.floor(i / 4) * (size + 20);
    bench.choose(bench.actor().clips.findIndex(c => c.name === s.clip));
    bench.seek(s.t);
    bench.frame('full');
    bench.render();
    ctx.drawImage(bench.canvas, x, y + 20, size, size);
    ctx.fillText(`${s.level} ${s.check} ${s.part} ${s.clip} ${s.t.toFixed(2)}`, x + 4, y + 14);
  });
  return sheet.toDataURL('image/jpeg', 0.88);
}
