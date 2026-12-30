// Crawling after every cut, as numbers: node --import tsx tools/filmqa/probe.mts "$(cat tools/filmqa/crawl.js)" BUILD
// Flat: 2.6 s to fall, 3.4 s to get going, then 6 s are measured. Edge: from the middle of the top of the stairs over the high edge, 14 s.
// `pace` cm/s, `rest` longest time in which the hip gets on less than 2 cm (s), `under` deepest part of the drawn figure inside the ground or the stairs, by the shortest way out (mm), looked at every 0.2 s.
const { lab } = window;
const mean = a => Math.round(a.reduce((x, y) => x + y, 0) / a.length);
const cuts = [['shinL'], ['shinR'], ['legL'], ['legR'], ['shinL', 'shinR'], ['legL', 'legR'], ['legL', 'foreArmR'], ['legR', 'foreArmL'], ['shinL', 'foreArmL'], ['legL', 'armR'], ['shinR', 'armL', 'foreArmR']];
const out = {}, step = 1 / 60;
const hip = () => { const f = lab.me.figure; return f.skin.place[f.s.joints.indexOf('hip')]; };
// Not drawn each tick, only when a measure needs the skin.
const tick = () => lab.me.tick(step);
// Where the face points, degrees above the level, against how the same head is held standing; and how far the chest is raised (hip to neck).
const V = lab.eye.to.constructor, turned = n => { const b = lab.me.model.bone(n), q = b.quaternion.clone(); b.getWorldQuaternion(q); return q; };
let own; const stand = () => { lab.frame(0); const y = lab.me.figure.intent.yaw; own = new V(Math.sin(y), 0, Math.cos(y)).applyQuaternion(turned('head').invert()); };
const deg = v => Math.asin(Math.max(-1, Math.min(1, v))) * 57.3, face = () => deg(own.clone().applyQuaternion(turned('head')).y);
const chest = () => { const f = lab.me.figure, a = f.skin.place[f.s.joints.indexOf('hip')], b = f.skin.place[f.s.joints.indexOf('neck')]; return deg((b[1] - a[1]) / Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])); };
const follow = (seconds, look) => {
  const from = [...hip()], under = [0, ''], faces = [], chests = []; let mark = [...hip()], still = 0, rest = 0;
  for (let k = 0; k < seconds * 60; k++) {
    tick(); const h = hip();
    if (Math.hypot(h[0] - mark[0], h[1] - mark[1], h[2] - mark[2]) > 0.02) { mark = [...h]; still = 0; } else rest = Math.max(rest, (still += step));
    if (look && k % 12 === 0) { lab.frame(0); faces.push(face()); chests.push(chest()); for (const [n, v] of Object.entries(qa.gaps(lab.me, true))) if (-v > under[0]) { under[0] = -v; under[1] = n + ' ' + (k / 60).toFixed(1) + ' s'; } }
  }
  const h = hip(); return { way: Math.hypot(h[0] - from[0], h[2] - from[2]), rest: +rest.toFixed(1), under: under[0] + ' ' + under[1], looks: `face ${mean(faces)} (lowest ${Math.round(Math.min(...faces))}), chest ${mean(chests)} deg` };
};
for (const who of ['heroine', 'resident', 'zombie', 'alpha']) for (const limbs of cuts) {
  const line = {};
  await qa.who(who, undefined, { x: -8, z: -8 }); for (let k = 0; k < 30; k++) tick(); stand();
  limbs.forEach(l => lab.lose(l)); for (let k = 0; k < 156; k++) tick();
  let i = lab.me.figure.intent; lab.me.puppet.goal = { x: i.x + 30 * Math.sin(i.yaw), z: i.z + 30 * Math.cos(i.yaw), run: false };
  for (let k = 0; k < 204; k++) tick();
  const a = follow(6, true); line.flat = `${Math.round(a.way * 100 / 6)} cm/s, rest ${a.rest} s, under ${a.under}, ${a.looks}, ${lab.me.figure.mode}`;
  const world = lab.me.figure.world, top = world.boxes.filter(b => Math.abs(-0.5 - b.z) < Math.max(b.hx, b.hz) && b.x > 2 && b.x < 9 && b.hy < 2).sort((p, q) => q.y + q.hy - p.y - p.hy)[0], edge = top.x + top.hx, high = top.y + top.hy;
  await qa.who(who, undefined, { x: edge - 1.7, z: -0.5, yaw: Math.PI / 2 }); for (let k = 0; k < 30; k++) tick();
  const stood = lab.me.figure.world.top(lab.me.figure.intent.x, lab.me.figure.intent.z);
  limbs.forEach(l => lab.lose(l)); for (let k = 0; k < 156; k++) tick();
  const start = hip()[0]; lab.me.puppet.goal = { x: 30, z: -0.5, run: false };
  const b = follow(14, true), h = hip();
  line.edge = `edge ${high.toFixed(2)} m (stood at ${stood.toFixed(2)}), from ${(start - edge).toFixed(1)} to ${(h[0] - edge).toFixed(1)} m past it, hip ${h[1].toFixed(2)} m, rest ${b.rest} s, under ${b.under}, ${b.looks}, ${lab.me.figure.mode}`;
  out[who + ' -' + limbs.join('-')] = line;
}
return out;
