// A new figure without a film-level predecessor, judged as single sheets between those of a figure that has already passed (the standard).
//   make:   node --import tsx tools/filmqa/mixed.mts make --name NAME --pictures DIR --new figure-1|figure-2 --refs1 a.png,b.png --refs2 c.png [--character1] [--character2] [--child]     --about1 "one sentence" instead of --refs1 where no picture fits
//   decode: node --import tsx tools/filmqa/mixed.mts decode --name NAME      after the judge has filled in answers.json
// --part look|movement: only that half is judged, as a set of its own with its own judge and its own two sheets twice. Passed only when both halves are.
// DIR holds figure-1/ and figure-2/ from `sweep.mts --as figure-1|figure-2`, same page. Who is which is drawn by lot BEFORE the pictures are taken. --character1: refs1 is no painting, only a picture of who it is.
// Passed (fixed before the first round): mean of look and mean of movement not more than 2 below the standard's in the same round, no sheet more than 8 below, no stop remark the standard does not have too. Sheets only a child has (kid-*) are marked "alone": outside the mean, but a stop remark there fails. Two sheets come twice: more than 3 apart and the judge is unreliable.
import { randomInt } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';

const arg = (n: string, d = '') => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; }, has = (n: string) => process.argv.includes('--' + n);
const home = arg('home', '/Users/wesner/Workspace/mi-pixar/qa'), name = arg('name'), dir = join(home, 'blind', name), keyFile = join(home, 'blind-key', name + '.json');
if (!name) throw Error('--name');
type Card = { sheet: string; kind: 'look' | 'movement'; figure: string; twin?: string; alone?: boolean };
type Answer = { score: number | null; stop: string; why: string };
const looks = /^(look|eyes|faces)-|^cuts-cut-close|^body-idle-views/, harm = /^(hits|cuts|pairs|checks|actions)-/;
if (process.argv[2] === 'make') {
  if (existsSync(keyFile)) throw Error(`${name} exists already: take another name, a set is never made twice`);
  const from = arg('pictures'), fresh = arg('new'), both = ['figure-1', 'figure-2'];
  if (!both.includes(fresh)) throw Error('--new figure-1 or figure-2');
  const [a, b] = both.map(f => readdirSync(join(from, f)).filter(x => x.endsWith('.jpg')).map(x => x.slice(0, -4))), sheets = a.filter(s => b.includes(s)), alone = has('child') ? (fresh === 'figure-1' ? a : b).filter(s => s.startsWith('kid-')) : [], left = [...a, ...b].filter(s => !sheets.includes(s) && !alone.includes(s));
  if (left.length) throw Error('not there for both: ' + left.join(', '));
  if (has('child') && sheets.some(s => harm.test(s))) throw Error('a child is never wounded, hit or killed, and these sheets do that: ' + sheets.filter(s => harm.test(s)).join(', '));
  const cards: Card[] = sheets.flatMap(sheet => both.map(figure => ({ sheet, kind: looks.test(sheet) ? 'look' as const : 'movement' as const, figure })));
  // The repeats: one sheet of each figure, photographed again with `sweep --turn` into figure-1-again/ and figure-2-again/. The very same picture is recognised at once and says nothing about the judge.
  for (const figure of both) { const again = existsSync(join(from, figure + '-again')) ? readdirSync(join(from, figure + '-again')).filter(x => x.endsWith('.jpg')).map(x => x.slice(0, -4)) : [], own = cards.find(c => c.figure === figure && !c.twin && c.sheet === again[0]); if (again.length !== 1 || !own) throw Error(`${figure}-again must hold exactly one sheet that ${figure} has too, from a turned camera`); if (readFileSync(join(from, figure + '-again', again[0] + '.jpg')).equals(readFileSync(join(from, figure, again[0] + '.jpg')))) throw Error(`${figure}-again is the same picture, not a turned one`); cards.push({ ...own, twin: 'yes' }); }
  cards.push(...alone.map(sheet => ({ sheet, kind: 'movement' as const, figure: fresh, alone: true })));
  const part = arg('part'); if (part && part !== 'look' && part !== 'movement') throw Error('--part look or movement');
  if (part && cards.some(c => c.kind !== part)) throw Error(`--part ${part}, but these sheets are not: ` + [...new Set(cards.filter(c => c.kind !== part).map(c => c.sheet))].join(', '));
  if (has('child') && part !== 'look' && !alone.length) throw Error('the child\'s own sheets (kid-*) are missing');
  // Neither the two sheets of a pair nor a sheet and its twin stand next to each other: that would invite comparing.
  const fine = () => cards.every((c, i) => [1, 2, 3, 4].every(d => !cards[i + d] || cards[i + d].sheet !== c.sheet || (d > 2 && c.figure !== cards[i + d].figure))); let tries = 0;
  do { for (let i = cards.length - 1; i > 0; i--) { const j = randomInt(i + 1); [cards[i], cards[j]] = [cards[j], cards[i]]; } } while (!fine() && ++tries < 5000);
  if (!fine()) throw Error('no order found');
  mkdirSync(dir, { recursive: true }); mkdirSync(join(home, 'blind-key'), { recursive: true });
  const files = cards.map(c => readFileSync(join(from, c.figure + (c.twin ? '-again' : ''), c.sheet + '.jpg'))), long = Math.max(...files.map(f => f.length)), key: Record<string, Card> = {}, answers: Record<string, Answer> = {};
  // Every file the same length (zeros after the end of a JPG are not read) and the same date.
  cards.forEach((c, i) => { const id = `sheet-${String(i + 1).padStart(2, '0')}${c.alone ? '-alone' : ''}`, to = join(dir, id + '.jpg'); writeFileSync(to, Buffer.concat([files[i], Buffer.alloc(long - files[i].length)])); utimesSync(to, 1e9, 1e9); key[id] = c; answers[id] = { score: null, stop: '', why: '' }; });
  const about = both.map((f, i) => { const refs = arg(`refs${i + 1}`).split(',').filter(Boolean), what = has(`character${i + 1}`) ? 'character' : 'painting'; const who = arg(`about${i + 1}`); if (!refs.length && !who) throw Error(`--refs${i + 1} or --about${i + 1}`); if (!refs.length) return `- ${f} is meant to be: ${who}. There is no picture of it; measure against a finished animated film.`; refs.forEach((r, n) => { const to = join(dir, `${what}-${f}-${n + 1}${extname(r)}`); copyFileSync(r, to); utimesSync(to, 1e9, 1e9); }); return what === 'painting' ? `- ${f}: \`painting-${f}-*\` is the painting it should come up to.` : `- ${f}: there is no painting. \`character-${f}-*\` only shows who the figure is. Do not measure quality against it; measure against a finished animated film.`; });
  writeFileSync(keyFile, JSON.stringify({ from, new: fresh, part, cards: key }, null, 1));
  writeFileSync(join(dir, 'answers.json'), JSON.stringify({ sheets: answers, samePerson: '', samePersonWhy: '' }, null, 1));
  writeFileSync(join(dir, 'JUDGE.md'), `# For the judge

${cards.length} single sheets, \`sheet-01\` to \`sheet-${cards.length}\`, of two different figures, "figure-1" and "figure-2" (the name stands at the top of the sheet). Camera, light and moments are the same for both. The order is drawn by lot.${alone.length ? `

${alone.length} sheets end in \`-alone\`: only one of the figures has them, so there is nothing to compare. Score them and name defects like on all others.` : ''}

Some sheets may come again, also from a slightly different camera. Score such a sheet anew, by what you see now; do not look up or copy the earlier score. If you did recognise it, say so in \`why\`.

Score every sheet for itself, in the given order. Do not compare the two figures with each other and do not go back to change a score.

Judge with your eyes only: no pixel comparison, no checksum, no file size. Open nothing outside this folder: no key, no other pictures, no reports, no builds. Do not ask who made what. If you recognise a figure or a build, say so in \`why\` and score only what you see.

${about.join('\n')}

About the sheets, the same for both: the camera stands still, so scenery or the edge of the picture hides the figure in some cells; score what can be seen. An empty dark column is meant to be empty.

Open every sheet at full size. Then fill in \`answers.json\`:
- \`score\`: 0 to 100. 100 = a finished animated film.${part === 'look' ? '' : ' Movement sheets: weight, timing, clean poses.'}
- \`stop\`: the defect the product owner would stop and complain about, in a few words, otherwise empty.
- \`why\`: one plain sentence, naming the place.

After the last sheet, one more question. Do the two look like one and the same person, or like the same body with other clothes? \`samePerson\`: \`yes\`, \`partly\` or \`no\`; \`samePersonWhy\`: what makes them alike or different (face, build, posture${part === 'look' ? '' : ', way of moving'}).

Finish everything before anybody decodes it.
`);
  console.log(`${cards.length} sheets in ${dir}`);
} else if (process.argv[2] === 'decode') {
  const { cards, new: fresh, part } = JSON.parse(readFileSync(keyFile, 'utf8')) as { cards: Record<string, Card>; new: string; part?: string }, said = JSON.parse(readFileSync(join(dir, 'answers.json'), 'utf8')) as { sheets: Record<string, Answer>; samePerson: string; samePersonWhy: string };
  const bad = Object.keys(cards).filter(id => { const a = said.sheets[id]; return !a || typeof a.score !== 'number' || a.score < 0 || a.score > 100 || typeof a.stop !== 'string'; });
  if (bad.length || !['yes', 'partly', 'no'].includes(said.samePerson)) throw Error('not or wrongly answered: ' + [...bad, ...(['yes', 'partly', 'no'].includes(said.samePerson) ? [] : ['samePerson'])].join(', '));
  const all = Object.entries(cards).map(([id, c]) => ({ id, ...c, ...said.sheets[id] })), mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length, f = (x: number) => x.toFixed(1), faults: string[] = [], read: string[] = [];
  let sure = true; const known: string[] = [];
  for (const t of all.filter(c => c.twin)) { const o = all.find(c => !c.twin && c.sheet === t.sheet && c.figure === t.figure)!, d = Math.abs(o.score! - t.score!); sure &&= d <= 3; console.log(`twice: ${t.sheet} of the ${t.figure === fresh ? 'new figure' : 'standard'}: ${o.score} and ${t.score}${d > 3 ? '   TOO FAR APART' : ''}\n   ${o.why}\n   ${t.why}`); if (/same sheet|recogni[sz]|repeat|again|sheet-\d/i.test(o.why! + t.why!)) known.push(t.sheet); }
  if (known.length) console.log(`RECOGNISED by the judge, so no proof that he is steady: ${known.join(', ')}`);
  for (const kind of ['look', 'movement'] as const) {
    if (part && part !== kind) continue;
    const own = all.filter(c => c.kind === kind && !c.twin && !c.alone); if (!own.length) { faults.push(`${kind} not judged`); continue; }
    const neu = own.filter(c => c.figure === fresh), old = own.filter(c => c.figure !== fresh), n = mean(neu.map(c => c.score!)), o = mean(old.map(c => c.score!));
    console.log(`\n${kind}: standard ${f(o)}, new ${f(n)} (${f(n - o)})`); if (n < o - 2) faults.push(`mean of ${kind} ${f(o - n)} below the standard`);
    for (const c of neu) { const s = old.find(x => x.sheet === c.sheet)!; console.log(`  ${c.sheet}: ${s.score} / ${c.score} (${c.score! - s.score!})   ${c.why}`); if (s.score! - c.score! > 8) faults.push(`${c.sheet} ${s.score! - c.score!} below`); if (c.stop) read.push(`${c.sheet} new: ${c.stop} | standard: ${s.stop || 'no stop remark'}`); }
  }
  for (const c of all.filter(c => c.alone)) { console.log(`${c.sheet} (alone): ${c.score}   ${c.why}`); if (c.stop) faults.push(`${c.sheet}: ${c.stop}`); }
  for (const c of all.filter(c => c.twin && c.figure === fresh && c.stop)) read.push(`${c.sheet} new, second time: ${c.stop}`);
  console.log(`\nsame person: ${said.samePerson}: ${said.samePersonWhy}`); if (said.samePerson === 'yes') faults.push('reads as the same person as the standard'); else if (said.samePerson === 'partly') read.push('same person: partly');
  for (const r of read) console.log('READ ' + r);
  if (!sure) { console.log('JUDGE UNRELIABLE: another judge, this round does not count'); process.exitCode = 3; }
  else if (faults.length) { console.log('NOT PASSED: ' + faults.join('; ')); process.exitCode = 1; }
  else if (read.length) { console.log('OPEN: the scores are fine, the lines marked READ decide. A stop remark only the new figure has means NOT PASSED.'); process.exitCode = 2; }
  else console.log(part ? `PASS for ${part} only: passed when look and movement are both through` : 'PASS');
} else throw Error('make or decode');
