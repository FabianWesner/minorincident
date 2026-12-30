// Does the head jerk while crawling? node --import tsx tools/filmqa/probe.mts "$(cat tools/filmqa/crawl-head.js)" BUILD
// Head against the chest over 8 s of crawling after 5 cuts: largest turn in one tick, largest change of that turn from tick to tick (a jerk), largest turn within 0.1 s, range of the face above the level.
const { lab } = window;
const out = {}, step = 1 / 60, V = lab.eye.to.constructor, q = n => { const b = lab.me.model.bone(n), r = b.quaternion.clone(); b.getWorldQuaternion(r); return r; };
for (const who of ['heroine', 'resident']) for (const limbs of [['shinL'], ['shinR'], ['legL', 'legR'], ['legR', 'foreArmL'], ['legL', 'armR']]) {
  await qa.who(who, undefined, { x: -8, z: -8 }); for (let k = 0; k < 30; k++) lab.me.tick(step); lab.frame(0);
  const y = lab.me.figure.intent.yaw, own = new V(Math.sin(y), 0, Math.cos(y)).applyQuaternion(q('head').invert());
  limbs.forEach(l => lab.lose(l)); for (let k = 0; k < 156; k++) lab.me.tick(step);
  const i = lab.me.figure.intent; lab.me.puppet.goal = { x: i.x + 30 * Math.sin(i.yaw), z: i.z + 30 * Math.cos(i.yaw), run: false }; for (let k = 0; k < 120; k++) lab.me.tick(step);
  const rel = [], face = []; for (let k = 0; k < 480; k++) { lab.me.tick(step); lab.frame(0); rel.push(q('chest').invert().multiply(q('head'))); face.push(Math.asin(own.clone().applyQuaternion(q('head')).y) * 57.3); }
  const turn = n => rel.slice(n).map((r, k) => r.angleTo(rel[k]) * 57.3), one = turn(1), tenth = turn(6), jerk = one.slice(1).map((v, k) => Math.abs(v - one[k])), top = a => { const m = Math.max(...a); return `${m.toFixed(1)} at ${(a.indexOf(m) / 60).toFixed(2)} s`; };
  out[`${who} -${limbs.join('-')}`] = `one tick ${top(one)}, jerk ${top(jerk)}, in 0.1 s ${top(tenth)}, face ${Math.round(Math.min(...face))} to ${Math.round(Math.max(...face))}, mean ${Math.round(face.reduce((a, b) => a + b) / face.length)}`;
}
return out;
