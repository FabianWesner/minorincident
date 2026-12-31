// People at rest, on the CPU: close up and as the game shows them.   node --import tsx tools/filmmotion/life/restSheets.ts talk|stances|clips|waits [figure,…] [action,…]
import { mkdirSync } from 'node:fs';
import { pixar } from '../../filmlab/root';
import { load } from '../load';
import { find } from '../recipes';
import { type Rest, stances, type Stance } from '../core/repose';
import { poseOf, Portrait, sheet } from './portrait';
import { Matrix4, Quaternion, Vector3, type InstancedMesh } from 'three/webgpu';
import { RoutineProps } from '../../../src/render/npc/RoutineProps';
import { Held } from '../crowd/street/things';
import { things } from '../core/repose';
import { type Wait, waits } from '../core/waiting';
import { peace } from './moods';
import { Double, register, Scene } from './scene';

const folder = pixar + '/step5/calm', [what = 'talk', names = 'clerk,sam'] = process.argv.slice(2);
type Row = Parameters<typeof sheet>[2][number];
const natures: Record<string, Rest['nature']> = {
  bold: { courage: 0.85, temper: 0.5, company: 0.6, wits: 0.5, expression: 0.8 }, shy: { courage: 0.2, temper: 0.3, company: 0.15, wits: 0.6, expression: 0.25 },
  hot: { courage: 0.6, temper: 0.9, company: 0.5, wits: 0.4, expression: 0.7 }, kind: { courage: 0.5, temper: 0.2, company: 0.9, wits: 0.7, expression: 0.6 }, dull: { courage: 0.4, temper: 0.4, company: 0.4, wits: 0.1, expression: 0.1 },
};
const up = Math.PI / 2;
/** A group that waits, in the game's own terms, seen from the game's side: a row for every name, a picture every second and a half. */
if (what === 'group' || what === 'bench') {
  const all = names.split(','), apart = Number(process.argv[4] ?? (what === 'bench' ? 0.665 : 1.3)), rows: Row[] = all.map(() => []), temp = `${folder}/tmp-${all[0]}`;
  for (const n of all) register(n);
  mkdirSync(temp, { recursive: true });
  const o = new Scene(all[0]), them = all.map((n, i) => {
    const e = i ? o.add(40 + i * 7, 'civilian', 0, 0, { civilian: { state: 'calm' } }) : o.me, a = (i / all.length) * 2 * Math.PI;
    let d = o.body;
    if (i) o.moves.enter(e, n, (d = new Double(n)));
    if (process.argv[5]) Object.assign(e.civilian!, { ally: { role: process.argv[5] } });
    Object.assign(e.transform, { x: apart * Math.sin(a), z: apart * Math.cos(a), yaw: a + up + 0.5 * Math.sin(i * 5) });
    if (what === 'bench') o.seat(e, i * apart);
    return { d, e, portrait: new Portrait(find(n).file, temp) };
  });
  for (let k = 0; k < 20 * 60; k++) {
    o.tick({});
    if (k % 90 === 60) for (const [i, { d, e, portrait }] of them.entries()) rows[i].push({ img: portrait.draw(poseOf(d.figure, d.shown.life), { azimuth: what === 'bench' ? 0.4 : 0.785, elevation: 0.75, tall: d.figure.s.height * 1.8, center: [e.transform.x, 0.55 * d.figure.s.height, e.transform.z], w: 150, h: 200 }), w: 150, h: 200, label: `${(k / 60).toFixed(0)} ${o.moves.all.get(e.id)!.rest?.does ?? '-'}` });
  }
  sheet(`${folder}/${what}-${all.join('-')}.jpg`, temp, rows);
} else
/** Every waiting action, from the side and as the game shows it. */
if (what === 'waits') {
  for (const name of names.split(',')) {
    register(name);
    const temp = `${folder}/tmp-${name}`, rows: Row[] = [], only = process.argv[4]?.split(',') ?? Object.keys(waits), tall = load(name).s.height;
    mkdirSync(temp, { recursive: true });
    const portrait = new Portrait(find(name).file, temp);
    for (const does of only as Wait[]) {
      const o = new Scene(name, true), f = o.body.figure, line: Row = [], long = waits[does];
      for (let k = -60; k < long * 60 + 40; k++) {
        f.calm({ does: k < 0 || k > long * 60 ? 'stand' : does, turn: 1, said: Math.max(0, k) / 60, nature: natures.kind });
        f.repose!.only = 'hang';
        o.moves.all.get(40)!.mood = { ...peace(), watch: k > 0 && (does === 'point' || does === 'follow') ? [6, 1.6, 5] : undefined };
        o.tick({});
        const n = line.length / 2, at = [0.12, 0.27, 0.42, 0.55, 0.7, 0.85, 1.1][n];
        if (at === undefined || k < at * long * 60) continue;
        for (const game of [false, true]) line.push({ img: portrait.draw(poseOf(f, o.body.shown.life), { azimuth: game ? 0.7 : 0.5, elevation: game ? 0.75 : 0.1, tall: tall * (game ? 1.75 : 1.3), center: [0, 0.55 * tall, 0], w: game ? 150 : 190, h: 230 }), w: game ? 150 : 190, h: 230, label: game ? '' : `${does} ${(k / 60).toFixed(1)}` });
      }
      rows.push(line);
    }
    sheet(`${folder}/waits-${name}.jpg`, temp, rows);
  }
} else
if (what === 'things') {
  for (const name of names.split(',')) {
    register(name);
    const temp = `${folder}/tmp-${name}`, rows: Row[] = [], props = new RoutineProps(), held = new Held();
    mkdirSync(temp, { recursive: true });
    const tints: Record<string, number[]> = { coffee: [1.2, 1.1, 0.7, 1], phone: [0.1, 0.1, 0.3, 1], bag: [0.8, 0.5, 0.2, 1], parcel: [0.8, 0.4, 0.2, 1], 'watering-can': [0.3, 0.8, 0.7, 1], cane: [0.4, 0.2, 0.1, 1] };
    for (const [n, thing] of things.entries()) if (!process.argv[4] || process.argv[4].includes(thing)) for (const talks of thing === 'phone' ? [false, true] : [false]) {
      const portrait = new Portrait(find(name).file, temp), mesh = props.children.find(m => (m as InstancedMesh).geometry && props.meshes.get(thing) === m) as InstancedMesh, g = mesh.geometry;
      const at = g.index ? g.index.array : Array.from({ length: g.getAttribute('position').count }, (_, i) => i), joint = portrait.add(g.getAttribute('position').array, at, tints[thing]);
      const o = new Scene(name), line: Row = [], f = o.body.figure, c = o.me.civilian!;
      for (let k = 1; k <= 520; k++) {
        c.scheduleStep = 0; c.activityUntil = 9999; c.activityStarted = 100;
        c.schedule = [{ activity: talks ? 'chat' : thing === 'watering-can' ? 'water' : 'stand', anchor: '', target: { x: o.me.transform.x, z: o.me.transform.z }, ticks: 1, facing: { x: 0, z: 0.8 }, prop: thing }];
        if (k > 400) { o.me.transform.z += 1.2 / 60; c.schedule[0].activity = 'walk'; }
        o.tick({});
        const game = line.length % 2 === 1;
        if (![130, 131, 145, 150, 159, 160, 330, 331, 450, 470].includes(k)) continue;
        const pose = poseOf(f, o.body.shown.life);
        props.begin();
        held.lay({ skeleton: f.s, figure: f, visible: true, joint(j: number, p: { fromArray(a: ArrayLike<number>, n: number): unknown }, q: typeof p) { p.fromArray(pose.place[j], 0); q.fromArray(pose.turn[j], 0); } } as never, o.moves.all.get(40)!.rest, 40, props);
        const m = new Matrix4(), p = new Vector3(), q = new Quaternion();
        if (mesh.count) mesh.getMatrixAt(0, m); else m.setPosition(0, -9, 0);
        m.decompose(p, q, new Vector3());
        pose.place[joint] = p.toArray(); pose.turn[joint] = q.toArray();
        line.push({ img: portrait.draw(pose, { azimuth: game ? 0.7 : [0.3, 0, 0.9, 0, 0.3, 0, -0.9, 0, 1.4, 0.3][line.length], elevation: game ? 0.75 : 0.1, tall: f.s.height * (game ? 1.5 : 1.2), lift: -0.34 * f.s.height, w: 200, h: 270 }), w: 200, h: 270, label: `${thing} ${(k / 60).toFixed(1)} ${o.moves.all.get(40)!.rest!.lift?.toFixed(1) ?? ''}` });
      }
      rows.push(line);
      void n;
    }
    sheet(`${folder}/things-${name}.jpg`, temp, rows);
  }
} else
/** Calm acting gives way: out of a seat into a run, and out of a chat into pushing an infected off. */
if (what === 'alarm') {
  const rows: Row[] = [];
  for (const name of names.split(',')) for (const part of ['sit', 'chat'] as const) {
    register(name);
    const temp = `${folder}/tmp-${name}`, line: Row = [], o = new Scene(name), { me } = o, c = me.civilian!;
    mkdirSync(temp, { recursive: true });
    const portrait = new Portrait(find(name).file, temp);
    if (part === 'sit') me.transform.z = 0.9;
    for (let k = 0; k <= 320; k++) {
      c.scheduleStep = 0; c.activityUntil = 99999; c.activityStarted = 0;
      c.schedule = [{ activity: part, anchor: '', target: { x: 0, z: me.transform.z }, ticks: 1, seat: part === 'sit' ? { x: 0, z: 0 } : undefined, facing: { x: 0, z: 3 }, seatLift: 0, prop: 'coffee' } as never];
      if (k >= 200) {
        c.state = 'flee' as never; c.schedule = undefined;
        me.feelings = { fear: 0.6, anger: 0.2, resolve: 0.3, at: k } as never;
        if (part === 'sit') { me.mind = { intent: 'flee', since: 200, target: 100 }; if (k > 206) me.transform.z += 3.4 / 60; }
        else {
          me.mind = { intent: 'help', since: 200, target: 100, strikeTarget: 100, strikeAt: k < 226 ? 226 : k > 250 && k < 270 ? 270 : undefined };
          if (k === 200) o.add(100, 'infected', 0, 0.95, { infected: { state: 'bite' } });
        }
      }
      o.tick({});
      const row = o.moves.all.get(40)!;
      if (k >= 198 && k < 290 && (k - 198) % 7 === 0) {
        const p = poseOf(o.body.figure, o.body.shown.life);
        line.push({ img: portrait.draw(p, { azimuth: 1.2, elevation: 0.15, tall: 2.3, center: [p.place[0][0], 0.9, o.body.figure.skin.hip[2]], w: 180, h: 270 }), w: 180, h: 270, label: `${((k - 200) / 60).toFixed(2)} ${row.rest?.does ?? '-'} ${o.body.figure.actor.name ?? ''}` });
      }
    }
    rows.push(line);
  }
  sheet(`${folder}/alarm-${names.replaceAll(',', '-')}.jpg`, `${folder}/tmp-${names.split(',')[0]}`, rows);
} else
/** Up the step at the back of a car and away. */
if (what === 'climb') {
  const all = names.split(','), rows: Row[] = [];
  for (const name of all) for (const side of [0.9, 2.6]) {
    register(name);
    const temp = `${folder}/tmp-${name}`, line: Row = [];
    mkdirSync(temp, { recursive: true });
    const portrait = new Portrait(find(name).file, temp), o = new Scene(name), { me } = o, c = me.civilian!;
    for (let k = 0; k < 100; k++) {
      // As sim/vehicles/Boarding.ts does it: 24 ticks from the run to the door, 0.65 m up.
      const t = Math.max(0, Math.min(1, (k - 60) / 24)), w = t * t * (3 - 2 * t);
      if (k < 60) me.transform.z += 3 / 60;
      else { me.transform.z = 3 + 0.7 * w; me.transform.y = 0.7 + 0.65 * w; c.story = { clip: 'npc-sit-down', start: 60 } as never; me.passengerOf = 9; }
      if (t === 1 && k > 86) break;
      o.tick({});
      if (k >= 58 && (k - 58) % 4 === 0) line.push({ img: portrait.draw(poseOf(o.body.figure, o.body.shown.life), { azimuth: side, elevation: side > 2 ? 0.7 : 0.1, tall: 2.6, center: [0, 1.05, 3.4], w: 200, h: 270 }), w: 200, h: 270, label: `${k} ${o.moves.all.get(40)!.rest?.rise?.toFixed(2) ?? ''}` });
    }
    rows.push(line);
  }
  sheet(`${folder}/climb-${all.join('-')}.jpg`, `${folder}/tmp-${all[0]}`, rows);
} else
/** Two who chat, or one who sits down and gets up again, in the game's own terms: through moods.ts, rest.ts, settle.ts and moves.ts. */
if (what === 'chat' || what === 'sit' || what === 'lie') {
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
      if (what === 'lie') {
        // First on foot, then to bed and up again.
        c.story = sits ? { clip: 'death-side', start: 60 } as never : undefined;
        const poses = o.props.stagedPoses as Map<number, object>;
        if (sits) poses.set(e.id, { x: i * 3, y: seat + 0.7, z: 0, yaw: -up }); else poses.delete(e.id);
        continue;
      }
      c.scheduleStep = 0; c.activityUntil = 99999; c.activityStarted = sits ? 60 : k < 60 ? 0 : 600;
      c.schedule = [what === 'chat' ? { activity: 'chat', anchor: '', target: { x: e.transform.x, z: e.transform.z }, ticks: 1, facing: { x: 0, z: 0 } }
        : { activity: sits ? 'sit' : 'stand', anchor: '', target: { x: i * 3, z: 0.9 }, ticks: 1, seat: { x: i * 3, z: 0 }, facing: { x: i * 3, z: 3 }, seatLift: seat - 0.31 }];
    }
    o.tick({});
    const line = what === 'chat' ? k >= 120 && k % 78 === 0 : k >= 60 && (what === 'lie' ? k < 330 ? (k - 60) % 26 === 0 : k > 590 && k < 800 && k % 26 === 0 : k < 180 ? (k - 60) % 15 === 0 : k < 600 ? k % 140 === 0 : k < 720 && k % 15 === 0);
    if (!line) continue;
    const row: Row = [];
    for (const { d, portrait } of them) for (const game of [false, true]) {
      const w = game ? 190 : 260, h = 300, tall = d.figure.s.height;
      const y = d.figure.skin.place[d.figure.s.joints.indexOf('head')][1];
      row.push({ img: portrait.draw(poseOf(d.figure, d.shown.life), { azimuth: game ? 0.7 : 0.9, elevation: game ? 0.75 : 0.1, tall: tall * (game ? 1.5 : 1.25), lift: (what === 'lie' ? 0.35 : 0.55) * tall - y, w, h }), w, h, label: `${(k / 60).toFixed(1)} ${o.moves.all.get(d === o.body ? 40 : 47)?.rest?.does ?? ''}` });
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
      // The parts of scenes as the game gives them, faces and all; the rest by the figure's own terms.
      if (what === 'clips') o.me.civilian!.story = { clip: `npc-${label}`, start: 0 } as never;
      else f.calm({ ...rest, said: k / 60, turn: 1 });
      f.intent.look = undefined;
      o.tick({});
      if (what === 'clips') {
        // One second of it, eight pictures, and the same from the game's height.
        if (k >= 200 && k < 249 && (k - 200) % 7 === 0) line.push(shot(o, `${label} ${(k / 60).toFixed(2)}`, false, 0.9));
        if (k === 249) line.push(shot(o, label, true));
        continue;
      }
      if (k >= 90 && (k - 90) % 45 === 0 && line.length < 7) line.push(shot(o, `${label} ${(k / 60).toFixed(1)}`, line.length > 4, what === 'stances' ? [0.5, 1.4, -0.6, 2.6, 3.6][line.length] : undefined));
    }
    rows.push(line);
  }
  sheet(`${folder}/${what}-${name}.jpg`, temp, rows);
}
