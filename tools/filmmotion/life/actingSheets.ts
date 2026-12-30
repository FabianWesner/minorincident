// node --import tsx tools/filmmotion/life/actingSheets.ts [residents|infected|feelings|walk]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { pixar } from '../../filmlab/root';
import { load } from '../load';
import { find } from '../recipes';
import { moodOf, size, Words, write } from '../crowd/street/letter';
import { poseOf, Portrait, sheet } from './portrait';
import { Double, register, Scene } from './scene';

const folder = pixar + '/step5/acting', temp = folder + '/tmp';
mkdirSync(temp, { recursive: true });
const looks = [17, 20, 95, 243, 2, 382, 26, 367, 135, 335];
const danger = { fear: 0.32, anger: 0.24, resolve: 0.18 };
const calm = { fear: 0, anger: 0, resolve: 0 };
type Row = Parameters<typeof sheet>[2][number];
function scene(name: string, look: number, feelings = danger) {
  const o = new Scene(name);
  o.me.agent = { key: 40, rng: 123, look };
  o.me.feelings = { ...feelings, at: 0 };
  if (o.me.infected) {
    Object.assign(o.me.infected, { state: 'chase' });
    o.list.get(1)!.transform.z = 3.2;
  } else if (feelings === danger) o.add(100, 'infected', 0, 3.2, { infected: { state: 'chase' } });
  return o;
}
function check(o: Scene) {
  const d = new Float64Array(size), m = o.body.shown.life.mood!;
  write(o.me, d, 0, new Words(), m);
  assert.deepEqual(moodOf(d, 0), m);
}
function unchanged() {
  register('heroine');
  for (const name of ['heroine', 'clerk']) {
    const a = scene(name, 17), b = scene(name, 95);
    delete a.me.feelings;
    if (name === 'clerk') delete b.me.feelings;
    for (let k = 0; k < 90; k++) { a.tick({}); b.tick({}); }
    assert.deepEqual(poseOf(a.body.figure, a.body.shown.life), poseOf(b.body.figure, b.body.shown.life));
    const d = new Float64Array(size);
    write(a.me, d, 0, new Words(), a.body.shown.life.mood);
    const reset = moodOf(d, 0, { ...a.body.shown.life.mood!, anger: 1, slow: 1, focus: 1, lurk: 1 })!;
    assert.equal(reset.anger, undefined);
    assert.equal(reset.slow, undefined);
  }
}
function partners() {
  const o = scene('clerk', 20, { ...danger, resolve: 0.8 });
  o.add(100, 'infected', 0, 3, { infected: { state: 'chase' } });
  const b = o.add(41, 'civilian', 1, 0, { civilian: { state: 'calm' }, feelings: { ...o.me.feelings } });
  for (const [e, partner] of [[o.me, b], [b, o.me]] as const)
    Object.assign(e, { mind: { intent: 'attack together', since: 0, target: 100, partner: partner.id } });
  const other = new Double('clerk');
  o.moves.enter(b, 'clerk', other);
  for (let k = 1; k <= 50; k++) {
    o.tick({});
    if (k === 16 || k === 50) for (const body of [o.body, other]) {
      const w = body.shown.life.mood!.watch!;
      assert(Math.abs(w[2] - (k === 16 ? 0 : 3)) < 0.5);
      if (k === 16) assert(Math.abs(w[0] - (body === other ? 0 : 1)) < 0.5);
    }
  }
}
function draw(title: string) {
  const name = title === 'infected' ? 'clerk-infected' : 'clerk';
  register(name);
  const height = load(name).s.height, portrait = new Portrait(find(name).file, temp);
  const rows: Row[] = [];
  function frame(o: Scene, label: string, close = false, walk = false) {
    const pose = poseOf(o.body.figure, o.body.shown.life), w = walk ? 196 : 232, h = close ? 232 : 368;
    const view = close ? { azimuth: 0.4, elevation: 0.08, tall: 0.46 * height / 1.45 }
      : { azimuth: walk ? 1.12 : 0.6, elevation: 0.72, tall: height * h / 330, lift: -0.39 * height };
    return { img: portrait.draw(pose, { ...view, w, h }), w, h, label };
  }
  if (title === 'walk') {
    const cycles: number[] = [];
    for (const [label, look] of [['timid', 17], ['brave', 20], ['dull', 243]] as const) {
      const o = scene(name, look), line: Row = [], { gait } = o.body.figure;
      const feet = gait.feet.map(f => ({ ...f }));
      for (let k = 1; k <= 120; k++) {
        o.me.transform.z = k / 60;
        o.list.get(100)!.transform.z = 3.2 + k / 60;
        o.tick({});
        gait.feet.forEach((f, i) => {
          const prev = feet[i];
          if (!prev.swing && !f.swing) assert(Math.hypot(f.x - prev.x, f.z - prev.z) < 1e-6);
          Object.assign(prev, f);
        });
        if (k >= 60 && k % 10 === 0) line.push(frame(o, label + ' ' + k, false, true));
      }
      cycles.push(gait.cycle);
      rows.push(line);
    }
    console.log('cycles at 1 m/s', cycles);
    assert(cycles[0] < cycles[1] && cycles[1] < cycles[2]);
  } else {
    if (title === 'feelings') { unchanged(); partners(); }
    const cases = title === 'feelings' ? ['calm', 'fear', 'anger', 'resolve'].map(label => ({ look: 335, label, feelings: label === 'calm' ? calm : { ...calm, [label]: 1 } }))
      : looks.map(look => ({ look, label: 'look ' + look, feelings: danger }));
    for (let i = 0; i < cases.length; i += 5) {
      const close: Row = [], game: Row = [];
      for (const { look, label, feelings } of cases.slice(i, i + 5)) {
        const o = scene(name, look, feelings);
        for (let k = 0; k < 150; k++) o.tick({});
        check(o);
        close.push(frame(o, label, true));
        game.push(frame(o, label));
      }
      rows.push(close, game);
    }
  }
  sheet(folder + '/' + title + '.jpg', temp, rows);
}
/** What each decides, told by the body: three natures, standing and on the way as the game moves them. */
function plans() {
  for (const [name, all] of [['clerk', ['flee', 'hide', 'freeze', 'attack together', 'fetch', 'cheer']], ['clerk-infected', ['rush', 'circle', 'wait', 'fall back', 'call']]] as const) {
    register(name);
    const height = load(name).s.height, portrait = new Portrait(find(name).file, temp), rows: Row[] = [];
    for (const plan of all) {
      const line: Row = [];
      for (const look of [17, 20, 243]) for (const goes of [0, plan === 'hide' || plan === 'freeze' || plan === 'wait' || plan === 'cheer' ? 0 : 1]) {
        const o = scene(name, look), way = plan === 'flee' || plan === 'fall back' ? -1 : 1;
        if (o.me.civilian) o.me.civilian.state = plan === 'flee' && goes ? 'flee' : 'alarmed';
        Object.assign(o.me, { mind: { intent: plan, since: 0, stage: goes ? 'go' : 'look', target: o.me.infected ? 1 : 100 } });
        for (let k = 1; k <= 110; k++) { o.me.feelings!.at = k; if (goes) o.me.transform.z += (way * 2.2) / 60; o.tick({}); }
        const pose = poseOf(o.body.figure, o.body.shown.life);
        for (const close of goes ? [false] : [true, false]) line.push({ img: portrait.draw(pose, close ? { azimuth: 0.4, elevation: 0.08, tall: 1.3 * height, lift: -0.42 * height, w: 200, h: 230 } : { azimuth: 0.6, elevation: 0.72, tall: (height * 230) / 200, lift: -0.45 * height, w: 170, h: 230 }), w: close ? 200 : 170, h: 230, label: plan + ' ' + look + (goes ? ' goes' : '') });
        if (plan === 'hide' || plan === 'freeze' || plan === 'wait' || plan === 'cheer') break;
      }
      rows.push(line);
    }
    sheet(`${folder}/plans-${name}.jpg`, temp, rows);
  }
}
if (!process.argv[2] || process.argv[2] === 'plans') plans();
for (const name of ['feelings', 'residents', 'infected', 'walk']) if (!process.argv[2] || process.argv[2] === name) draw(name);
