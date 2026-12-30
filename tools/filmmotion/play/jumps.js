// Jumps in one tick: sh tools/filmmotion/play/jumps.sh BUILD BASE OUT   (about 2 min per build; the table is part of every page build)
// Flips: a limb that turns 60 degrees or more about its own line in one tick, beyond what its line itself swings.
// largest turn and shift of every body part in one tick, over all actions of the page; also single-tick jumps (what a tick has over both its neighbours)
const { lab } = window;
const PART = { hip: ['hip'], trunk: ['torso', 'chest'], neck: ['neck'], head: ['head'], 'upper arm': ['armL', 'armR'], forearm: ['foreArmL', 'foreArmR'], hand: ['handL', 'handR'], thigh: ['legL', 'legR'], shin: ['shinL', 'shinR'], foot: ['footL', 'footR'], toe: ['toeL', 'toeR'] };
const UNDER = { armL: ['armL', 'foreArmL', 'handL'], foreArmR: ['foreArmR', 'handR'], legL: ['legL', 'shinL', 'footL', 'toeL'], shinR: ['shinR', 'footR', 'toeR'], head: ['head', 'neck'] };
lab.run(false); const out = [], raw = [], seeds = 6, flips = [], NEXT = { arm: 'foreArm', foreArm: 'hand', hand: 'middle' }, unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const shotAt = b => { const f = lab.me.figure, X = f.body.X, r = f.s.radius[b]; lab.me.puppet.shot(b, [X[b * 3], X[b * 3 + 1] + (b === 3 ? r * 0.4 : 0), X[b * 3 + 2] + r], [0, 0, -1], b === 3 ? 0.35 : 0.65); };
const hit = n => () => { lab.me.hold('bat'); lab.me.puppet.strike(n); }, bare = n => () => lab.me.puppet.strike(n), P = () => lab.me.puppet, F = () => lab.me.figure;
const A = [['stand', 300, {}], ['walk, stop', 300, { 0: () => P().goal = { x: -8, z: -3, run: false } }], ['run, stop', 300, { 0: () => P().goal = { x: -8, z: 6, run: true } }], ['turn round', 200, { 0: () => P().goal = { x: -8, z: -14, run: false } }],
  ...[['front', 0, -1], ['back', 0, 1], ['left', 1, 0], ['right', -1, 0]].flatMap(([n, x, z]) => [[`push ${n} 1.1`, 240, { 0: () => P().shove(x, z, 1.1) }], [`push ${n} 2.4 and up`, 520, { 0: () => P().shove(x, z, 2.4) }]]),
  ['forehand', 150, { 0: hit('forehand') }], ['backhand', 150, { 0: hit('backhand') }], ['overhead', 150, { 0: hit('overhead') }], ['shoot', 200, { 0: () => { lab.me.hold('pistol'); P().strike('aim'); }, 50: () => P().shoot(), 90: () => P().shoot(), 130: () => P().lower() }],
  ...['shove', 'throw', 'claw', 'bite', 'slam', 'roar'].map(n => [n, 200, { 0: bare(n) }]),
  ['shot shoulder', 240, { 0: () => shotAt(4) }], ['shot belly', 240, { 0: () => shotAt(1) }], ['shot leg', 240, { 0: () => shotAt(11) }], ['shot head', 420, { 0: () => shotAt(3) }], ['Fall and up', 520, { 0: () => F().fall(0, 0) }],
  ['Blast and up', 560, { 0: () => { const f = F(), i = f.intent, a = i.yaw + 0.5; f.blast([i.x + Math.sin(a), f.world.top(i.x, i.z), i.z + Math.cos(a)], 7.5); f.fall(-Math.sin(a) * 2, -Math.cos(a) * 2); } }],
  ['Die', 420, { 0: () => F().die() }], ['die front', 420, { 0: () => F().die(0, -1) }], ['die behind', 420, { 0: () => F().die(0, 1) }], ['die left', 420, { 0: () => F().die(1, 0) }], ['die right', 420, { 0: () => F().die(-1, 0) }], ['Fall, then Die', 420, { 0: () => F().fall(0, 0), 45: () => F().die() }],
  ['pulled by the hand', 360, { 0: () => { const i = F().intent; P().grab(9 in F().s.radius ? 5 : 5, [0, 0, 0], [i.x + 0.5, 1.4, i.z + 0.8]); }, 120: () => P().release() }]];
const CUT = Object.keys(UNDER).map(l => ['cut ' + l, 480, { 0: () => lab.me.cut(l) }, l]);
for (const who of ['WHO']) { await lab.choose(who); await lab.choose(who); let dirty = false;
  for (const [name, n, does, limb] of [...A, ...CUT]) for (let seed = 1; seed <= (limb ? 2 : seeds); seed++) {
    if (dirty) { const other = who === 'zombie' ? 'heroine' : 'zombie'; await lab.choose(other); await lab.choose(who); dirty = false; }
    const me = lab.me; me.reset(me.figure.world, -8, -9, 0, seed); me.hold('none'); for (let k = 0; k < 40; k++) me.tick(1 / 60);
    const f = me.figure, J = f.s.joints, H = me.skeleton.height, L = Object.entries(PART).flatMap(([p, js]) => js.map(j => [p, j, J.indexOf(j)])).filter(x => x[2] >= 0 && !(limb && UNDER[limb].includes(x[1])));
    const T = L.map(() => []), M = L.map(() => []), phase = []; let land = -1; if (limb) dirty = true;
    for (let k = 0; k < n; k++) { does[k]?.(); const line = L.map(x => { const t = J.indexOf(x[1].slice(0, -1) in NEXT ? NEXT[x[1].slice(0, -1)] + x[1].at(-1) : ''); return t < 0 ? null : [t, unit([0, 1, 2].map(a => f.skin.place[t][a] - f.skin.place[x[2]][a]))]; }); const q = L.map(x => [...f.skin.world[x[2]]]), p = L.map(x => [...f.skin.place[x[2]]]); me.tick(1 / 60); const dead = !!f.dead; if (dead && land < 0 && f.skin.place[J.indexOf('hip')][1] < 0.2 * H) land = k; phase.push(!dead ? 'alive' : land >= 0 && k > land + 12 ? 'dead, down' : 'dead, falling');
      L.forEach((x, i) => { T[i].push(114.592 * Math.acos(Math.min(1, Math.abs(q[i].reduce((s, v, a) => s + v * f.skin.world[x[2]][a], 0))))); M[i].push(100 * Math.hypot(...p[i].map((v, a) => f.skin.place[x[2]][a] - v)));
        if (line[i]) { const [t, d] = line[i], e = unit([0, 1, 2].map(a => f.skin.place[t][a] - f.skin.place[x[2]][a])), swing = 57.296 * Math.acos(Math.max(-1, Math.min(1, d[0] * e[0] + d[1] * e[1] + d[2] * e[2]))); if (T[i][k] - swing >= 60) flips.push([who, phase[k], name, seed, +((k + 1) / 60).toFixed(2), x[1], Math.round(T[i][k]), Math.round(swing)]); } }); }
    // the tick in which the action itself is given counts too; the edges have one neighbour
    L.forEach((x, i) => { const best = {}; for (let k = 0; k < n; k++) { const b = best[phase[k]] ??= { turn: [-1], shift: [-1], jumpTurn: [-1], jumpShift: [-1] }, at = v => [+v.toFixed(1), name, seed, +((k + 1) / 60).toFixed(2), x[1]];
        const jt = T[i][k] - Math.max(T[i][k - 1] ?? 0, T[i][k + 1] ?? 0), js = M[i][k] - Math.max(M[i][k - 1] ?? 0, M[i][k + 1] ?? 0);
        if (T[i][k] > b.turn[0]) b.turn = at(T[i][k]); if (M[i][k] > b.shift[0]) b.shift = at(M[i][k]); if (jt > b.jumpTurn[0]) b.jumpTurn = at(jt); if (js > b.jumpShift[0]) b.jumpShift = at(js); }
      for (const [ph, b] of Object.entries(best)) raw.push([who, ph, x[0], name, seed, b.turn, b.shift, b.jumpTurn, b.jumpShift]); });
    out.push([who, name, seed, f.mode, !!f.dead]); } }
return { raw, out, flips };
