// Plays the recorded moment on and lists every living body that is drawn more than half a metre from where the game has it.
// And every body the game knocks down whose hip does not come down here (below 45 % of its height when standing) before the game has it up again.
// Every hundred ticks the nearest infected with both legs loses one, now and then both: the moment itself has too few of them. The nearest resident and infected on their feet are knocked down for as short a time as the game ever does.
// `const legs = 0` for the moment as recorded.
//   GPU=short node --import tsx tools/filmqa/street.mts tools/filmmotion/crowd/street/apart.js OUT at=ADDRESS     (ADDRESS: crowd.mts ... serve)
const { film, __SS__: a } = window;
const most = 0.5, ticks = 1500, legs = 100, apart = new Map(), legless = new Map(), ways = {}, all = [];
const begun = a.tick();
let bodies = 0;
const knocks = new Map(), stood = [];
for (let k = 0; k < ticks; k++) {
  if (legs && k % legs === 20) {
    const me = a.getEntity(1).transform, near = o => Math.hypot(o.e.transform.x - me.x, o.e.transform.z - me.z);
    const o = [...film.all.values()].filter(o => o.e.infected && o.e.health.current > 0 && !o.e.body?.missing.length && !o.d.figure.sheet.heavy && !o.out).sort((x, y) => near(x) - near(y))[0], both = k % (4 * legs) === 20, parts = [['shinL'], ['legR'], ['shinR'], ['legL']][Math.floor(k / legs) % 4];
    if (o) { o.e.body = { v: 1, missing: both ? ['shinL', 'legR'] : parts, wounds: [] }; o.e.infected.legLost = both; if (both) o.e.combat.staggerUntil = a.tick() + 87; }
  }
  if (legs && k % legs === 60) {
    const me = a.getEntity(1).transform, now = a.tick(), near = o => Math.hypot(o.e.transform.x - me.x, o.e.transform.z - me.z);
    const next = is => [...film.all.values()].filter(o => o.e.id !== 1 && o.e.health.current > 0 && !o.out && o.d.figure.mode === 'up' && is(o.e)).sort((x, y) => near(x) - near(y))[0]?.e;
    const r = next(e => e.civilian && !e.infected && !/down|grabbed|rising/.test(e.civilian.state)), z = next(e => e.infected && !e.body?.missing.length);
    if (r) r.civilian.knockedUntil = r.combat.staggerUntil = now + 90;
    if (z) { z.combat.staggerUntil = now + 54; z.combat.reaction = { index: 0, started: now, until: now + 54, direction: { x: 1, z: 0 }, from: { ...z.transform }, to: { ...z.transform }, heavy: true }; }
  }
  await qa.go(1);
  for (const [id, o] of film.all) {
    const e = o.e, f = o.d.figure, t = e.transform;
    if (!o.out && f.dead && f.body.asleep && !(a.tick() % 60)) (ways.dead ??= []).push(Math.hypot(f.skin.hip[0] - t.x, f.skin.hip[2] - t.z));
    const r = e.combat?.reaction, until = Math.max(e.survivor?.knockdown?.until ?? 0, e.civilian?.knockedUntil ?? 0, e.escort?.knockedUntil ?? 0, r?.heavy ? r.until : 0), key = id + ' ' + until;
    const alive = !e.corpse && e.health.current > 0 && e.infected?.state !== 'dead';
    if (alive && !o.out && until > a.tick()) {
      const n = knocks.get(key) ?? knocks.set(key, { id, who: o.who, from: a.tick(), lasts: until - a.tick(), until, low: 9, was: f.mode + (a.tick() > begun + 1 ? '' : ', at the start of the moment') }).get(key);
      n.low = Math.min(n.low, (f.skin.hip[1] - film.ground.land(f.skin.hip[0], f.skin.hip[2])) / f.s.at[0][1]);
      n.seen = a.tick();
    }
    if (alive && !o.out && until === a.tick()) stood.push(f.mode === 'up' ? '' : `${id} ${o.who} ${f.mode} ${f.legs ? '' : 'legless'} ${knocks.get(key)?.lasts}`);
    if (o.out || e.corpse || e.health.current <= 0 || e.infected?.state === 'dead') continue;
    // Where the picture has it, between its last two ticks.
    const k = (o.phase + 1) / (o.by || 1), [x, z] = [0, 2].map(c => o.d.hipWas[c] + (o.d.hip[c] - o.d.hipWas[c]) * k), far = Math.hypot(x - t.x, z - t.z);
    bodies++;
    all.push(far);
    (ways[f.mode] ??= []).push(far);
    if (o.d.size > 0 && o.laid) (ways.unseen ??= []).push(far);
    const lost = (e.body?.missing ?? []).filter(m => /leg|shin|foot/.test(m)).join();
    if (lost) {
      const l = legless.get(id) ?? legless.set(id, { lost, from: a.tick(), ticks: 0, way: 0, fast: 0, most: 0, x: t.x, z: t.z, modes: {} }).get(id), v = Math.hypot(t.x - l.x, t.z - l.z);
      l.lost = lost; l.ticks++; l.way += v; l.fast = Math.max(l.fast, v * 60); l.most = Math.max(l.most, far); l.x = t.x; l.z = t.z; l.modes[f.mode] = (l.modes[f.mode] ?? 0) + 1;
    }
    if (far <= most) continue;
    const s = apart.get(id) ?? apart.set(id, { who: o.who, from: a.tick(), ticks: 0, worst: 0, modes: {} }).get(id);
    s.ticks++; s.to = a.tick(); s.modes[f.mode] = (s.modes[f.mode] ?? 0) + 1;
    if (far > s.worst) { s.worst = +far.toFixed(2); s.at = a.tick(); s.does = e.infected?.state ?? e.civilian?.state; }
  }
}
const middle = v => { v.sort((x, y) => x - y); return { n: v.length, half: +v[v.length >> 1].toFixed(3), p99: +v[Math.floor(v.length * 0.99)].toFixed(2), worst: +v[v.length - 1].toFixed(2) }; };
const ends = [...knocks.values()].filter(n => n.low > 0.45);
return { knocked: { all: knocks.size, resident: [...knocks.values()].filter(n => n.who === 'resident').length, shorter: [...knocks.values()].filter(n => n.lasts < 100).length, notUpInTime: stood.filter(x => x).join('; ') + ' of ' + stood.length, neverLow: ends.map(n => `${n.id} ${n.who} from ${n.from} for ${n.lasts}, seen until ${n.seen}, lowest ${n.low.toFixed(2)}, first ${n.was}${n.seen < n.until - 1 ? ', not seen to its end' : ''}`) },
  ticks: [a.tick() - ticks, a.tick()], seen: bodies, apart: [...apart].map(([id, s]) => ({ id, ...s })), by: Object.fromEntries(Object.entries(ways).map(([k, v]) => [k, middle(v)])),
  legless: [...legless].map(([id, l]) => `${id} ${l.lost} from ${l.from} ${l.ticks} ticks, ${(l.way / l.ticks * 60).toFixed(2)} m/s, up to ${l.fast.toFixed(1)}, apart ${l.most.toFixed(2)}, ${JSON.stringify(l.modes)}`) };
