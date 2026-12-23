// What a measurement of preflightProbe.ts means. Limits were fitted on builds the judges had capped or passed
// (results/reuse-experiment-2/report.md of the workbench folder lists them): a fail is a fault they capped for, a warning is worth a look.
import type { Clip, Report } from './preflightProbe';
export type Finding = { level: 'fail' | 'warn'; check: string; clip: string; t: number; part: string; value: number; text: string };
const cm = (m: number) => (m * 100).toFixed(0) + ' cm';

export function judge(key: string, lod: string, r: Report) {
  const found: Finding[] = [];
  const near = lod === 'lod0';
  const cut = (c: Clip) => c.name.startsWith('cut.');
  const add = (value: number, warn: number, fail: number, check: string, c: Clip, t: number, part: string, text: string) => {
    if (value >= warn) found.push({ level: value >= fail ? 'fail' : 'warn', check, clip: c.name, t, part, value, text });
  };
  // Flesh and red cloth share a colour: with this much of it the paint cannot tell them apart.
  const redCloth = r.gore > 0.025 * r.triangles || r.clips.some(c => !cut(c) && c.wound > 170);
  const intact = r.clips.filter(c => !cut(c));
  const tightest = Math.max(...intact.map(c => c.stretch));
  for (const c of r.clips) {
    add(-c.low, near ? 0.03 : 0.045, near ? 0.05 : 0.07, 'floor', c, c.lowAt, c.lowPart, cm(-c.low) + ' under the road');
    if (c.name === 'crawl') add(c.legs, 0.06, near ? 0.1 : 0.15, 'float', c, 0, 'legs', 'legs never closer than ' + cm(c.legs));
    // Shared motion snaps an elbow by up to 0.27 m on accepted figures, and far tiers are sampled too coarsely.
    if (near) add(c.jump - c.beside, 0.15, 0.4, 'jump', c, c.jumpAt, c.jumpPart, cm(c.jump) + ' in one frame');
    if (c.speed > 0) add(c.loop, 0.55, 0.8, 'loop', c, c.seconds, c.loopPart, cm(c.loop) + ' between last and first frame');
    // Some accepted figures close a cut with cloth too, so this only asks for a look.
    if (near && cut(c) && c.flesh < 3 && !r.ends.includes(c.name.slice(4)))
      add(1, 1, Infinity, 'no wound', c, 0, c.name.slice(4), 'only ' + c.flesh.toFixed(0) + ' cm2 of raw flesh shows after the cut');
    if (cut(c) && c.stretch > 1.4 * tightest)
      add(c.stretch, 0.3, 0.35, 'spike', c, c.stretchAt, c.stretchPart, 'an edge grows by ' + cm(c.stretch) + ' when cut');
    else if (!cut(c))
      add(c.stretch, near ? 0.24 : 0.35, near ? 0.3 : 0.45, 'torn', c, c.stretchAt, c.stretchPart, 'an edge grows by ' + cm(c.stretch));
    add(
      c.apart,
      near ? 0.05 : 0.1,
      near ? 0.085 : 0.2,
      'loose',
      c,
      c.apartAt,
      c.apartPart,
      'a part leaves its neighbour by ' + cm(c.apart),
    );
    // Infected wear painted wounds, and far tiers blur red things together: there it is only a hint.
    if (!cut(c))
      add(
        c.wound,
        25,
        !near || redCloth || key.startsWith('inf.') ? Infinity : 30,
        'wound',
        c,
        c.woundAt,
        c.woundPart,
        c.wound.toFixed(0) + ' cm2 of raw flesh on a whole body' + (redCloth ? ' (or red cloth)' : ''),
      );
  }
  // Faces only warn: on the judged builds neither the place nor the size of what moves told broken faces from good ones.
  for (const f of r.faces)
    if (f.area > 150)
      add(
        f.off,
        0.32,
        Infinity,
        'face',
        { name: f.clip } as Clip,
        f.t,
        f.offPart,
        (f.off * 100).toFixed(0) + '% of what the expression repaints is off the head',
      );
  const talk = r.faces.filter(f => /^(npc-gesture|npc-plead|civ-startle)$/.test(f.clip));
  if (talk.length && talk.every(f => f.area < 5))
    add(1, 1, Infinity, 'face', { name: talk[0].clip } as Clip, talk[0].t, 'mouth', 'nothing moves when it speaks');
  const whole = { name: 'cuts' } as Clip;
  if (near && r.clips.some(cut) && !r.gore && !r.caps.length) add(1, 1, 1, 'no flesh', whole, 0, 'all', 'no raw flesh on any cut');
  return found.sort((a, b) => (a.level === b.level ? b.value - a.value : a.level === 'fail' ? -1 : 1));
}
