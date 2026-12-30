// People at rest, on the CPU: close up and as the game shows them.   node --import tsx tools/filmmotion/life/restSheets.ts talk|stances|clips [figure,…]
import { mkdirSync } from 'node:fs';
import { pixar } from '../../filmlab/root';
import { load } from '../load';
import { find } from '../recipes';
import { type Rest, stances, type Stance } from '../core/repose';
import { poseOf, Portrait, sheet } from './portrait';
import { Double, register, Scene } from './scene';

const folder = pixar + '/step5/calm', [what = 'talk', names = 'clerk,sam'] = process.argv.slice(2);
type Row = Parameters<typeof sheet>[2][number];
const natures: Record<string, Rest['nature']> = {
  bold: { courage: 0.85, temper: 0.5, company: 0.6, wits: 0.5, expression: 0.8 }, shy: { courage: 0.2, temper: 0.3, company: 0.15, wits: 0.6, expression: 0.25 },
  hot: { courage: 0.6, temper: 0.9, company: 0.5, wits: 0.4, expression: 0.7 }, kind: { courage: 0.5, temper: 0.2, company: 0.9, wits: 0.7, expression: 0.6 }, dull: { courage: 0.4, temper: 0.4, company: 0.4, wits: 0.1, expression: 0.1 },
};
const up = Math.PI / 2;
/** Two who chat, or one who sits down and gets up again, in the game's own terms: through moods.ts, rest.ts, settle.ts and moves.ts. */
if (what === 'chat' || what === 'sit') {
  const all = names.split(',');
  for (const n of all) register(n);
  const portraits = all.map(n => { const temp = `${folder}/tmp-${n}`; mkdirSync(temp, { recursive: true }); return new Portrait(find(n).file, temp); });
  const o = new Scene(all[0]), seat = Number(process.argv[4] ?? 0.3), rows: Row[] = [];
  const them = all.map((n, i) => {
    const e = i ? o.add(40 + i * 7, 'civilian', 0, 0, { civilian: { state: 'calm' } }) : o.me, a = (i / all.length) * 2 * Math.PI;
    let d = o.body;
    if (i) o.moves.enter(e, n, (d = new Double(n)));
    if (what === 'chat') Object.assign(e.transform, { x: 0.55 * Math.sin(a), z: 0.55 * Math.cos(a), yaw: a + up });
    else Object.assign(e.transform, { x: i * 3, z: 0.9, yaw: -up });
    return { n, e, d, portrait: portraits[i] };
  });
  for (let k = 0; k <= 900; k++) {
    for (const [i, { e }] of them.entries()) {
      const c = e.civilian!, sits = k > 60 && k < 600;
      c.scheduleStep = 0; c.activityUntil = 99999; c.activityStarted = sits ? 60 : k < 60 ? 0 : 600;
      c.schedule = [what === 'chat' ? { activity: 'chat', anchor: '', target: { x: e.transform.x, z: e.transform.z }, ticks: 1, facing: { x: 0, z: 0 } }
        : { activity: sits ? 'sit' : 'stand', anchor: '', target: { x: i * 3, z: 0.9 }, ticks: 1, seat: { x: i * 3, z: 0 }, facing: { x: i * 3, z: 3 }, seatLift: seat - 0.31 }];
    }
    o.tick({});
    const line = what === 'chat' ? k >= 120 && k % 78 === 0 : k >= 60 && (k < 180 ? (k - 60) % 15 === 0 : k < 600 ? k % 140 === 0 : k < 720 && k % 15 === 0);
    if (!line) continue;
    const row: Row = [];
    for (const { d, portrait } of them) for (const game of [false, true]) {
      const w = game ? 190 : 260, h = 300, tall = d.figure.s.height;
      const y = d.figure.skin.place[d.figure.s.joints.indexOf('head')][1];
      row.push({ img: portrait.draw(poseOf(d.figure, d.shown.life), { azimuth: game ? 0.7 : 0.9, elevation: game ? 0.75 : 0.1, tall: tall * (game ? 1.5 : 1.25), lift: 0.55 * tall - y, w, h }), w, h, label: `${(k / 60).toFixed(1)} ${o.moves.all.get(d === o.body ? 40 : 47)?.rest?.does ?? ''}` });
    }
    rows.push(row);
  }
  // Two moments beside each other.
  const wide: Row[] = [];
  for (let i = 0; i < rows.length; i += 2) wide.push([...rows[i], ...(rows[i + 1] ?? [])]);
  sheet(`${folder}/${what}-${all.join('-')}${what === 'sit' ? '-' + seat : ''}.jpg`, portraits.length ? `${folder}/tmp-${all[0]}` : '', wide);
} else for (const name of names.split(',')) {
  register(name);
  const height = load(name).s.height, temp = `${folder}/tmp-${name}`, rows: Row[] = [];
  mkdirSync(temp, { recursive: true });
  const portrait = new Portrait(find(name).file, temp);
  const shot = (o: Scene, label: string, game = false, from = 0.5) => {
    const w = 230, h = game ? 250 : 340;
    return { img: portrait.draw(poseOf(o.body.figure, o.body.shown.life), { azimuth: game ? 0.6 : from, elevation: game ? 0.72 : 0.12, tall: game ? height * 1.35 : height * 1.16, lift: -0.34 * height, w, h }), w, h, label };
  };
  const cases: [string, Rest][] = what === 'clips' ? (['plead', 'glance', 'hug', 'bang', 'press', 'give', 'sign', 'wave'] as const).map(does => [does, { does, turn: 1, said: 0, nature: natures.kind }])
    : what === 'stances' ? stances.map(n => [n, { does: 'listen', turn: 1, said: 0, nature: natures.kind }])
    : Object.entries(natures).map(([n, nature]) => [n, { does: what === 'talk' ? 'talk' : 'listen', turn: 1, said: 0, nature }]);
  for (const [label, rest] of cases) {
    const o = new Scene(name), line: Row = [], f = o.body.figure;
    f.calm(rest);
    if (what === 'stances') f.repose!.only = label as Stance;
    for (let k = 1; k <= 420; k++) {
      f.calm({ ...rest, said: k / 60, turn: 1 });
      f.intent.look = undefined;
      o.tick({});
      if (k >= 90 && (k - 90) % 45 === 0 && line.length < 7) line.push(shot(o, `${label} ${(k / 60).toFixed(1)}`, line.length > 4, what === 'stances' ? [0.5, 1.4, -0.6, 2.6, 3.6][line.length] : undefined));
    }
    rows.push(line);
  }
  sheet(`${folder}/${what}-${name}.jpg`, temp, rows);
}
