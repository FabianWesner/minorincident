// Old against rebuilt figure without knowing which is which.
//   make:   node --import tsx tools/filmqa/blind.mts make --name NAME --new PICTURES [--old PICTURES] --figure a,b [--kind look|movement] [--partial]
//   decode: node --import tsx tools/filmqa/blind.mts decode --name NAME      after the judge has filled in answers.json
// PICTURES is the --out folder of `sweep.mts --only reference`, taken with this same tool for both sides: same camera, light, moment.
// The judge gets only qa/blind/NAME. The key lies in qa/blind-key/NAME.json: the judge never opens that folder, and whoever makes the set does not judge it.
import { randomInt } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const arg = (n: string, d = '') => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const home = arg('home', '/Users/wesner/Workspace/mi-pixar/qa'), name = arg('name'), dir = join(home, 'blind', name), keyFile = join(home, 'blind-key', name + '.json');
if (!name) throw Error('--name');
type Key = { figure: string; sheet: string; kind: 'look' | 'movement'; X: 'old' | 'new'; Y: 'old' | 'new' };
type Answer = { X: number | null; Y: number | null; better: string; stop: string; why: string };
const looks = ['look-turn', 'look-portrait', 'look-details', 'look-hair', 'eyes-eyes-day', 'eyes-eyes-night', 'faces-faces-buttons', 'faces-faces-1', 'faces-faces-2', 'cuts-cut-close-1', 'body-idle-views'];
const moves = ['body-walk-run', 'body-start-stop-turn', 'body-stairs-kerb', 'body-legs-close', 'body-stairs-far', 'hits-shots', 'hits-push-front', 'hits-push-back', 'hits-blast-die-fall-rise', 'hits-corpse', 'hits-fall-wall-stairs', 'cuts-cut-move', 'cuts-crawl-low', 'actions-act-forehand-backhand', 'actions-act-overhead-shoot', 'actions-act-shove-throw', 'actions-act-claw-bite', 'actions-act-slam-roar'];
const mix = <T,>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

if (process.argv[2] === 'make') {
  if (existsSync(keyFile)) throw Error(`${name} exists already: take another name, a set is never made twice`);
  const from = { old: arg('old', join(home, 'reference/pictures')), new: arg('new') }, cases: Key[] = [], left: string[] = [];
  for (const figure of arg('figure').split(',')) {
    const found: Key[] = [];
    for (const [kind, list] of [['look', looks], ['movement', moves]] as const) if (!arg('kind') || arg('kind') === kind) for (const sheet of list) {
      const has = (['old', 'new'] as const).map(k => existsSync(join(from[k], figure, sheet + '.jpg')));
      if (has[0] && has[1]) { const flip = randomInt(2) === 1; found.push({ figure, sheet, kind, X: flip ? 'new' : 'old', Y: flip ? 'old' : 'new' }); }
      else if (has[0] || has[1]) left.push(`${figure} ${sheet} (only in ${has[0] ? 'old' : 'new'})`);
    }
    if (!found.length) throw Error(`no pairs for ${figure}`);
    // Two pairs of the same build each: they show how much the judge's scores wander and whether he sees differences that are not there.
    for (const k of ['old', 'new'] as const) { const c = found[randomInt(found.length)]; found.push({ ...c, X: k, Y: k }); }
    cases.push(...found);
  }
  if (left.length && !process.argv.includes('--partial')) throw Error('not paired, take these pictures first or say --partial: ' + left.join(', '));
  mix(cases); mkdirSync(join(home, 'blind-key'), { recursive: true });
  const answers: Record<string, Answer> = {}, key: Record<string, Key> = {};
  cases.forEach((c, i) => {
    const id = `case-${String(i + 1).padStart(2, '0')}`; mkdirSync(join(dir, id), { recursive: true });
    // One build's files can all be a little larger, and dates tell the order: every file gets the same length (zeros after the end of a JPG are not read) and the same date.
    const files = (['X', 'Y'] as const).map(s => readFileSync(join(from[c[s]], c.figure, c.sheet + '.jpg'))), long = Math.max(...files.map(f => f.length));
    files.forEach((f, i) => { const to = join(dir, id, 'XY'[i] + '.jpg'); writeFileSync(to, Buffer.concat([f, Buffer.alloc(long - f.length)])); utimesSync(to, 1e9, 1e9); });
    key[id] = c; answers[id] = { X: null, Y: null, better: '', stop: '', why: '' };
  });
  // The paintings go into the set, or the judge has nothing to measure against. The resident is called pedestrian there.
  const targets = '/Users/wesner/Workspace/mi-pixar/targets';
  for (const figure of new Set(cases.map(c => c.figure))) {
    const own = readdirSync(targets).filter(f => f.startsWith((figure === 'resident' ? 'pedestrian' : figure) + '-') && f.endsWith('.png'));
    if (!own.length) throw Error('no painting of ' + figure);
    for (const f of own) copyFileSync(join(targets, f), join(dir, `painting-${figure}-${f.replace(/^[^-]+-/, '')}`));
  }
  writeFileSync(keyFile, JSON.stringify({ from, cases: key }, null, 1)); writeFileSync(join(dir, 'answers.json'), JSON.stringify(answers, null, 1));
  writeFileSync(join(dir, 'JUDGE.md'), `# For the judge

${cases.length} cases. Each folder holds X.jpg and Y.jpg: the same figure, camera, light and moment, from two builds. X and Y are drawn by lot in every case, so X is not the same build throughout.

Judge with your eyes only: no pixel comparison, no difference picture, no checksum, no file size. A score that comes from a tool is worth nothing here.

Open nothing outside this folder: no key, no other pictures, no reports, no builds. Do not ask who made what. If you recognise a build, say so in \`why\` and score only what you see.

Two things about the sheets themselves, the same for both sides: the camera stands still, so scenery or the edge of the picture hides the figure in some cells; score what can be seen. An empty dark column in the wound sheet is meant to be empty.

For each case open both pictures at full size, and the painting too: \`painting-*.png\` in this folder. Then fill in \`answers.json\`:
- \`X\`, \`Y\`: score 0 to 100 of that picture alone. 100 = the painting, or a finished animated film. Movement strips: weight, timing, clean poses.
- \`better\`: \`X\`, \`Y\` or \`equal\`. Say \`equal\` when you have to search for the difference.
- \`stop\`: \`X\`, \`Y\` or \`both\` if that picture has a defect the PO would stop and complain about, otherwise empty.
- \`why\`: one plain sentence, naming the place. With \`both\`, say for each side which defect it is: X has ..., Y has ....

Finish all cases before anybody decodes them.
`);
  console.log(`${cases.length} cases in ${dir}${left.length ? '\nnot paired: ' + left.join(', ') : ''}`);
} else if (process.argv[2] === 'decode') {
  const { cases } = JSON.parse(readFileSync(keyFile, 'utf8')) as { cases: Record<string, Key> }, answers = JSON.parse(readFileSync(join(dir, 'answers.json'), 'utf8')) as Record<string, Answer>;
  const bad = Object.keys(cases).filter(id => { const a = answers[id]; return !a || typeof a.X !== 'number' || typeof a.Y !== 'number' || !['X', 'Y', 'equal'].includes(a.better) || !['', 'X', 'Y', 'both'].includes(a.stop); });
  if (bad.length) throw Error('not or wrongly answered: ' + bad.join(', '));
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / (a.length || 1), f = (x: number) => x.toFixed(1);
  let ok = true;
  const twins = Object.entries(cases).filter(([, c]) => c.X === c.Y).map(([id]) => answers[id]), wander = mean(twins.map(a => Math.abs(a.X! - a.Y!)));
  console.log(`same build twice: ${twins.filter(a => a.better === 'equal').length} of ${twins.length} called equal, scores ${f(wander)} apart on average`);
  for (const figure of new Set(Object.values(cases).map(c => c.figure))) {
    const own = Object.entries(cases).filter(([, c]) => c.figure === figure && c.X !== c.Y).map(([id, c]) => { const a = answers[id], n = c.X === 'new' ? 'X' : 'Y', o = n === 'X' ? 'Y' : 'X'; return { id, ...c, was: a[o]!, now: a[n]!, wins: a.better === n, loses: a.better === o, stops: (a.stop === n || a.stop === 'both') && a.stop !== 'both', why: a.why }; });
    for (const kind of ['look', 'movement'] as const) {
      if (!Object.values(cases).some(c => c.kind === kind)) continue;
      const k = own.filter(c => c.kind === kind); if (!k.length) { console.log(`${figure} ${kind}: no pairs, NOT JUDGED`); ok = false; continue; }
      const was = mean(k.map(c => c.was)), now = mean(k.map(c => c.now)), lower = now < was; ok &&= !lower;
      console.log(`${figure} ${kind}: old ${f(was)}, rebuilt ${f(now)}; rebuilt better ${k.filter(c => c.wins).length}, equal ${k.filter(c => !c.wins && !c.loses).length}, worse ${k.filter(c => c.loses).length}${lower ? '   LOWER' : ''}`);
    }
    for (const c of own.filter(c => c.stops || c.was - c.now >= 5)) { ok = false; console.log(`   ${c.sheet} (${c.id}): ${c.was} to ${c.now}${c.stops ? ', new defect the PO would stop at' : ''}: ${c.why}`); }
  }
  // `both` may hide a new defect beside an old one: that needs a reader, not a script.
  const open = Object.entries(cases).filter(([id, c]) => c.X !== c.Y && answers[id].stop === 'both');
  for (const [id, c] of open) console.log(`   READ ${c.sheet} (${id}, rebuilt is ${c.X === 'new' ? 'X' : 'Y'}), both sides stopped: ${answers[id].why}`);
  if (ok && open.length) { console.log('OPEN: no fault in the scores, but the lines marked READ decide. A defect only the rebuilt figure has means NOT PASSED.'); process.exit(2); }
  console.log(ok ? 'PASS: the rebuilt figures are equal or better' : 'NOT PASSED: the old figures stay in use');
  process.exitCode = ok ? 0 : 1;
} else throw Error('make or decode');
