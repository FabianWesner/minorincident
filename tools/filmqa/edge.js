// How deep limbs are inside the stairs when somebody crawls over their high edge: node --import tsx tools/filmqa/probe.mts "$(cat tools/filmqa/edge.js)" BUILD
// One run says little: a hand passes through for a moment, or not, depending on where the crawl began. So four starts each, looked at every 0.1 s.
// held: deepest for at least 0.2 s, mm, by the shortest way out, for each start, with limb and time; peak: deepest at any moment.
const { lab } = window;
const cuts = [['shinL'], ['shinR'], ['legL'], ['legR'], ['shinL', 'shinR'], ['legL', 'legR'], ['legL', 'foreArmR'], ['legR', 'foreArmL'], ['shinL', 'foreArmL'], ['legL', 'armR'], ['shinR', 'armL', 'foreArmR']], out = {}, step = 1 / 60;
for (const who of globalThis.whos ?? ['heroine', 'resident', 'zombie', 'alpha']) for (const limbs of cuts) {
  const held = [], peak = [], at = [];
  for (const from of [1.55, 1.65, 1.75, 1.85]) {
    await qa.who(who, undefined, { x: -8, z: -9 }); const top = lab.me.figure.world.boxes.filter(b => Math.abs(-0.5 - b.z) < Math.max(b.hx, b.hz) && b.x > 2 && b.x < 9 && b.hy < 2).sort((p, q) => q.y + q.hy - p.y - p.hy)[0];
    await qa.who(who, undefined, { x: top.x + top.hx - from, z: -0.5, yaw: Math.PI / 2 }); const go = n => { for (let k = 0; k < n; k++) lab.me.tick(step); };
    go(30); limbs.forEach(l => lab.lose(l)); go(156); lab.me.puppet.goal = { x: 30, z: -0.5, run: false };
    let h = [0], p = 0, last = [{}, {}];
    for (let k = 1; k <= 130; k++) { go(6); lab.frame(0); const g = qa.gaps(lab.me, true); for (const [n, v] of Object.entries(g)) { p = Math.max(p, -v); const d = Math.min(-v, ...last.map(x => -(x[n] ?? 9))); if (d > h[0]) h = [d, `${n} ${(k / 10).toFixed(1)} s`]; } last = [last[1], g]; }
    held.push(h[0]); peak.push(p); at.push(h[1]);
  }
  out[who + ' -' + limbs.join('-')] = `held ${held.join(' ')} | peak ${peak.join(' ')} | ${at.join(', ')}`;
}
return out;
