// The second row of the picture sheet: the figure walking, striking, shoved and lying, from the camera of the game, with its cloth and hair swinging. Any built figure, no list to enter it in.
//   node --import tsx tools/filmfig/kit/moves.mts NAME.glb OUT.jpg      (NAME.json with its motion lies beside it)
import { execFileSync } from 'node:child_process';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, open, serve, temp } from '../../filmlab/serve';

const [file, out] = process.argv.slice(2).map(a => resolve(a)), who = basename(file).replace('.glb', ''), motion = JSON.parse(readFileSync(file.replace('.glb', '.json'), 'utf8')).motion;
const page0 = resolve(dirname(fileURLToPath(import.meta.url)), '../../filmmotion'), dir = temp('moves'), child = motion.sheet === 'child' || motion.unharmed, s = JSON.stringify;
copyFileSync(page0 + '/page/index.html', dir + '/index.html');
writeFileSync(dir + '/main.ts', `import list from ${s(page0 + '/play/list.json')} with { type: 'json' };\nimport { enlist } from ${s(page0 + '/cast.ts')};\nObject.assign(list, { ${s(who)}: { button: ${s(who)} } });\nenlist(${s(who)}, ${s({ file, motion })} as never);\nvoid import(${s(page0 + '/page/main.ts')});\n`);
// [scene, second, side the camera stands on]; nobody hurts a child, in a picture neither
const shots: [string, number, number][] = child ? [['idle', 1.5, .6], ['idle', 2.5, 3.6], ['walk', 2.2, .8], ['walk', 2.5, 3.6], ['run', 2.2, 1.4]]
  : [['idle', 1.5, .6], ['walk', 2.2, .8], ['walk', 2.5, 3.6], ['run', 2.2, 1.4], ['forehand', .45, .6], ['shove', .35, 3.8], ['fall-back', 1.2, 1.2], ['die-front', 3, 1]];
const { origin, close } = await serve(0, dir), b = await browser([], 'short');
try {
  const page = await b.newPage({ viewport: { width: 800, height: 800 } }); await page.route(new RegExp(`/${who}\\.glb`), r => r.fulfill({ path: file, contentType: 'model/gltf-binary' }));
  const errors = await open(page, `${origin}/?headless=1&figure=${who}`), files: string[] = [];
  for (const [name, at, azimuth] of shots) {
    const [d] = await page.evaluate(o => (window as any).lab.film(o), { name, who, at: [at], azimuth, elevation: .63, w: 440, h: 440, ratio: 2 }) as string[], f = `${dir}/${files.length}.png`; writeFileSync(f, Buffer.from(d.split(',')[1], 'base64'));
    files.push('(', f, '-gravity', 'south', '-crop', '372x372+0+0', '+repage', '-gravity', 'southwest', '-font', '/System/Library/Fonts/Supplemental/Arial.ttf', '-pointsize', '16', '-fill', 'white', '-undercolor', '#0007', '-annotate', '+6+4', ` ${name} ${at} s `, ')');
  }
  execFileSync('magick', [...files, '+append', '-quality', '90', out]);
  if (errors.length) { console.log('ERRORS, the pictures are not to be trusted:\n' + [...new Set(errors)].join('\n').slice(0, 2000)); process.exitCode = 1; }
} finally { await b.close(); close(); }
