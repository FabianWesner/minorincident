// Turns measures.json into passed and failed: node tools/filmqa/findings.mjs [measures.json] -> findings.json beside it
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
const from = process.argv[2] ?? '/Users/wesner/Workspace/mi-pixar/qa/measures.json', all = JSON.parse(readFileSync(from, 'utf8')), out = [];
const add = (figure, check, where, value, limit, picture) => out.push({ figure, check, where, value, limit, picture });
// Heights the game expects, metres, and how wide the hair may be as a share of the height.
const tall = { heroine: 1.4, resident: 1.55, zombie: 1.6, alpha: 2.4 }, wide = { heroine: 0.3, resident: 0.3, zombie: 0.4, alpha: 0.24 };
const calm = {};
for (const [key, v] of Object.entries(all)) if (/look\/turn$/.test(key)) for (const n of v.notes) for (const [p, d] of Object.entries(n.deep ?? {})) { const k = n.who + p; calm[k] = Math.max(calm[k] ?? 0, d); }
for (const [key, v] of Object.entries(all)) {
  const [who, group, name] = key.split('/');
  if (group === 'sizes') {
    if (Math.abs(v.height / tall[who] - 1) > 0.05) add(who, 'height', 'rest', v.height, tall[who]);
    if (v.hair[0] / v.height > wide[who]) add(who, 'hair width / height', 'rest', +(v.hair[0] / v.height).toFixed(3), wide[who]);
    for (const m of v.materials) if (!m.map) add(who, 'material without picture', m.name, 'none', 'map');
    continue;
  }
  if (name === 'messages') { for (const m of v) add(who, 'console', group, m, ''); continue; }
  const s = v.stat, pic = v.file, limits = [['slide', 6, 'mm per tick', s.slideAt], ['turn', 90, `degrees per tick at ${s.turnJoint}`, s.turnAt]];
  if (!/faces|eyes|look|checks|perf/.test(group)) for (const [n, l, unit, at] of limits) if (s[n] > l) add(who, n, `${group}/${name} at ${at} s, ${unit}`, +s[n].toFixed(1), l, pic);
  let low = [0], deep = [0];
  for (const n of v.notes) {
    if (n.low > low[0] && !/hair|pony/i.test(n.lowAt ?? '')) low = [n.low, n];
    for (const [p, d] of Object.entries(n.deep ?? {})) { const over = d - (calm[n.who + p] ?? calm[n.who.replace(' (foe)', '') + p] ?? 0); if (over > deep[0]) deep = [over, n, p]; }
    // The bat is carried in one hand and gripped with both only around the hit.
    const beat = /(Forehand|Backhand|Overhead) ([\d.]+)/.exec(n.at ?? '');
    if (n.grip > 45 && beat && +beat[2] > 0.15 && +beat[2] < 0.45) add(who, 'left hand off the bat, mm', `${group}/${name} ${n.at}`, n.grip, 45, pic);
    if (n.eyes?.white > 1.5) add(who, 'burnt white near the eyes, %', `${group}/${name} ${n.at}`, n.eyes.white, 1.5, pic);
    if (n.sizes && Math.abs(n.last / n.first - 1) > 0.1) add(who, 'pupil does not keep its size', n.at, n.last, n.first, pic);
    if (n.over60 > 3) add(who, 'folds on the stairs, degrees', n.at, n.lean, 60, pic);
    if (n.hit === false) add(who, 'blow reaches nobody', n.at, n.speed, '> 0.5 m/s', pic);
    if (n.share > 0.2) add(who, 'corpse with a limb in the air', `${n.at}: ${n.worst[0]}`, n.worst[1], Math.round(tall[who] * 200), pic);
    if (n.lids && Math.max(0, ...Object.values(n.lids)) < 0.4) add(who, 'corpse with open eyes', n.at, Math.max(0, ...Object.values(n.lids)), 0.4, pic);
    if (n.gameFace) { const sum = r => Object.entries(n.share).filter(([k]) => r.test(k)).reduce((a, [, x]) => a + x, 0), face = sum(/^(skin|eye|teeth)/), hair = sum(/^hair/); if (n.eyePixels < 25 || hair > face * 2.5) add(who, 'face hidden from the game camera', n.at, `eye ${n.eyePixels} px, hair/skin ${(hair / face).toFixed(1)}`, 'eye >= 25 px, hair/skin <= 2.5', pic); }
    if (n.at === 'live face') { if (!n.shown || n.blink < 0.8) add(who, 'face does not live in the page', 'blink', n.blink, 0.8, pic); for (const [k, p] of Object.entries(n.parts)) if (!p.length) add(who, 'face does not answer', k, 0, '> 0.15', pic); }
    if (n.p95 > 20 || n.max > 50) add(who, 'frame time, ms', n.at, `p95 ${n.p95}, max ${n.max}`, 'p95 20, max 50', pic);
  }
  if (low[0] > 40) add(who, 'below the ground, mm', `${group}/${name} ${low[1].at} (${low[1].who}, ${low[1].lowAt})`, low[0], 40, pic);
  if (deep[0] > 60) add(who, 'limb inside a part, mm more than at rest', `${group}/${name} ${deep[1].at} (${deep[1].who}, ${deep[2]})`, deep[0], 60, pic);
}
writeFileSync(join(dirname(from), 'findings.json'), JSON.stringify(out, null, 1));
const count = {}; for (const f of out) { const k = `${f.figure.padEnd(9)} ${f.check}`; count[k] = (count[k] ?? 0) + 1; }
for (const [k, n] of Object.entries(count).sort()) console.log(String(n).padStart(4), k);
