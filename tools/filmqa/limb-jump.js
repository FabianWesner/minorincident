// Does a hand, foot or the head jump while somebody gets up? node --import tsx tools/filmqa/probe.mts "$(cat tools/filmqa/limb-jump.js)" BUILD
// All four figures, pushed four ways at two powers from four moments each, 6 s. Pictures 0.1 s apart miss a jump of one tick, this does not.
// Counted from 0.8 s on, after the fall: furthest way in one tick in cm, and how much further than the ticks before and after it (a jump stands alone, a fast swing does not).
const { lab } = window;
const step = 1 / 60, out = {};
for (const who of ['heroine', 'resident', 'zombie', 'alpha']) {
  const rows = [];
  for (const power of [1.8, 3]) for (const [name, a] of [['front', 0], ['back', Math.PI], ['left', Math.PI / 2], ['right', -Math.PI / 2]]) for (let m = 0; m < 4; m++) {
    await qa.who(who, undefined, { x: -8, z: -8 }); for (let k = 0; k < 30 + m * 11; k++) lab.me.tick(step);
    const f = lab.me.figure, y = f.intent.yaw + a; lab.me.puppet.shove(Math.sin(y), Math.cos(y), power);
    for (const j of ['handL', 'handR', 'footL', 'footR', 'head']) {
      rows.push({ j, at: f.s.joints.indexOf(j), way: [], was: undefined, name: `${name} ${power} moment ${m}` });
    }
    const now = rows.slice(-5);
    for (let k = 0; k < 360; k++) { lab.me.tick(step); for (const r of now) { const p = [...f.skin.place[r.at]]; r.way.push(r.was ? Math.hypot(...p.map((v, i) => v - r.was[i])) * 100 : 0); r.was = p; } }
  }
  const hits = rows.flatMap(r => r.way.map((v, k) => ({ v, k, alone: v - Math.max(r.way[k - 1] ?? 0, r.way[k + 1] ?? 0), r })).filter(h => h.k >= 48)), say = h => `${h.r.j} ${h.v.toFixed(0)} cm, alone ${h.alone.toFixed(0)}, ${(h.k / 60).toFixed(2)} s, ${h.r.name}`;
  out[who] = { furthest: say(hits.reduce((a, b) => (b.v > a.v ? b : a))), jumps: hits.filter(h => h.alone > 6).length, worst: hits.filter(h => h.alone > 6).sort((a, b) => b.alone - a.alone).slice(0, 5).map(say) };
}
return out;
