// Does the heroine's ponytail whip or pop while she falls and gets up? node --import tsx tools/filmqa/probe.mts "$(cat tools/filmqa/tail-whip.js)" BUILD
// 16 seeded starts with the weakest shove backwards (play-b13 must fail there), then three other ways and powers from four moments each; 5.5 s, until she stands again.
// Everything as the head sees it, so a fast head does not count, and without the first 0.1 s, which is the shove itself.
// cm = furthest a tail joint or the tip moves in one tick, deg = most a piece of the tail turns in one tick.
const step = 1 / 60, out = {}, V = lab.eye.to.constructor;
const one = (a, power) => {
  lab.frame(0);
  const H = lab.me.model.bone('head'), bones = lab.me.figure.s.joints.filter(n => /^pony/.test(n)).map(n => lab.me.model.bone(n)), last = bones[bones.length - 1];
  if (bones.length < 2) throw new Error('no tail joints');
  const read = () => { const p = H.getWorldPosition(new V()), q = H.getWorldQuaternion(H.quaternion.clone()).invert(); return [...bones.map(b => b.getWorldPosition(new V())), last.localToWorld(last.position.clone())].map(v => v.sub(p).applyQuaternion(q)); };
  const y = lab.me.figure.intent.yaw + a; lab.me.puppet.shove(Math.sin(y), Math.cos(y), power);
  let was, cm = [0, 0], deg = 0;
  for (let k = 0; k < 330; k++) {
    lab.me.tick(step); lab.frame(0); const now = read();
    if (was && k > 6) now.forEach((p, i) => { const far = p.distanceTo(was[i]) * 100; if (far > cm[0]) cm = [far, k / 60]; if (i) deg = Math.max(deg, p.clone().sub(now[i - 1]).angleTo(was[i].clone().sub(was[i - 1])) * 57.3); });
    was = now;
  }
  return [Math.round(cm[0]), cm[1], Math.round(deg)];
};
const line = rows => `cm ${rows.map(r => r[0]).join(' ')} | deg ${rows.map(r => r[2]).join(' ')} | at ${rows.map(r => r[1].toFixed(1)).join(' ')} s`;
for (const [name, a] of [['back', Math.PI], ['front', 0]]) {
  const rows = [];
  for (let seed = 1; seed <= 16; seed++) { await qa.who('heroine'); lab.me.reset(lab.me.figure.world, -8, -9, 0, seed); for (let k = 0; k < 40; k++) lab.me.tick(step); rows.push(one(a, 1.8)); }
  out[`${name} 1.8, 16 starts`] = line(rows);
}
for (const power of [2.4, 3.2]) for (const [name, a] of [['front', 0], ['back', Math.PI], ['left', Math.PI / 2], ['right', -Math.PI / 2]]) {
  const rows = [];
  for (let m = 0; m < 4; m++) { await qa.who('heroine', undefined, { x: -8, z: -8 }); for (let k = 0; k < 30 + m * 11; k++) lab.me.tick(step); rows.push(one(a, power)); }
  out[`${name} ${power}`] = line(rows);
}
return out;
