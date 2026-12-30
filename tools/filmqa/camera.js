// The page's own camera beside the wall, live. For probe.mts. Way of the lens and its speed per second, picture by picture; a strip of small pictures of each walk.
const { lab } = window;
const pause = ms => new Promise(r => setTimeout(r, ms)), screen = document.querySelector('canvas'), out = [], strips = [];
qa.view = undefined;
for (const who of ['heroine', 'alpha']) for (const [name, from, to, a] of [
  ['along the wall, lens behind it', [-3.0, 3.6], [-3.0, -3.2], -Math.PI / 2],
  ['through the shadow of the wall, far', [-1.2, 3.6], [-1.2, -3.2], -Math.PI / 2],
  ['away from the wall', [-3.0, 0.4], [2.5, 0.4], -Math.PI / 2],
  ['in the open, no wall (control)', [-1.2, 3.6], [-1.2, -3.2], Math.PI / 2],
]) {
  await qa.who(who, undefined, { x: from[0], z: from[1], yaw: Math.PI }); lab.run(true); await pause(300); lab.eye.a = a; lab.eye.e = 0.24; await pause(1200); lab.eye.a = a; lab.eye.e = 0.24; await pause(800);
  const rows = [], c = Object.assign(document.createElement('canvas'), { width: 1600, height: 100 }), g = c.getContext('2d'); let n = 0, on = true, t0 = performance.now();
  const cam = lab.camera, beat = t => { if (!on) return; const p = cam.position; rows.push([t, Math.asin((p.y - lab.eye.to.y) / Math.hypot(p.x, p.y - lab.eye.to.y, p.z)) * 57.3, Math.hypot(p.x, p.y - lab.eye.to.y, p.z)]); if (t - t0 > n * 450 && n < 16) g.drawImage(screen, 100, 0, 440, 440, n++ * 100, 0, 100, 100); requestAnimationFrame(beat); };
  requestAnimationFrame(beat); lab.me.puppet.goal = { x: to[0], z: to[1], run: false };
  await pause(7200); on = false; lab.run(false);
  let up = 0, near = 0, jerk = 0, turns = 0, sign = 0; const v = [];
  for (let i = 1; i < rows.length; i++) { const dt = Math.max(0.008, (rows[i][0] - rows[i - 1][0]) / 1000), e = (rows[i][1] - rows[i - 1][1]) / dt, r = (rows[i][2] - rows[i - 1][2]) / dt; v.push([e, r]); if (Math.abs(e) > Math.abs(up)) up = e; if (Math.abs(r) > Math.abs(near)) near = r; if (Math.abs(e) > 4) { if (sign && Math.sign(e) !== sign) turns++; sign = Math.sign(e); } if (i > 1) jerk = Math.max(jerk, Math.abs(rows[i][2] - rows[i - 1][2])); }
  const es = rows.map(r => r[1]), ds = rows.map(r => r[2]);
  out.push({ who, name, angle: [Math.min(...es), Math.max(...es)].map(x => Math.round(x)), distance: [Math.min(...ds), Math.max(...ds)].map(x => +x.toFixed(2)), fastestClimbDegPerS: Math.round(up), fastestInOutMPerS: +near.toFixed(1), jumpInOnePictureM: +jerk.toFixed(2), turnsUpDown: turns, frames: rows.length, every300ms: rows.filter((_, i) => i % 18 === 0).map(r => Math.round(r[1]) + '/' + r[2].toFixed(1)).join(' ') });
  strips.push(c);
}
// A fight behind the wall, and one with the wall between the two; seen from both sides.
for (const [me, foe, x, z, yaw, gap, a] of [['heroine', 'zombie', -2.6, 1.0, Math.PI, 1.3, -Math.PI / 2], ['alpha', 'resident', -1.9, 1.2, Math.PI, 1.6, -Math.PI / 2], ['heroine', 'zombie', -2.7, 0.4, -Math.PI / 2, 1.9, -Math.PI / 2], ['heroine', 'zombie', -2.7, 0.4, -Math.PI / 2, 1.9, Math.PI / 2]]) {
  await qa.who(me, foe, { x, z, yaw, gap }); lab.run(true); await pause(400);
  const c = Object.assign(document.createElement('canvas'), { width: 1600, height: 100 }), g = c.getContext('2d'); let most = 0, was;
  for (let n = 0; n < 16; n++) {
    if (n % 5 === 0) await qa.press(['Forehand', 'Shove', 'Slam', 'Roar'][n / 5], 'Actions');
    const until = performance.now() + 350; while (performance.now() < until) { lab.eye.a = a; lab.eye.e = 0.24; await new Promise(r => requestAnimationFrame(r)); const d = lab.camera.position.length(); if (n > 2 && was) most = Math.max(most, Math.abs(d - was)); was = d; }
    lab.frame(0); g.drawImage(screen, 100, 0, 440, 440, n * 100, 0, 100, 100);
  }
  lab.run(false); out.push({ fight: me + ' against ' + foe, jumpInOnePictureM: +most.toFixed(2) }); strips.push(c);
}
const all = Object.assign(document.createElement('canvas'), { width: 1600, height: 100 * strips.length }), k = all.getContext('2d'); strips.forEach((c, i) => k.drawImage(c, 0, i * 100));
return { out, jpg: all.toDataURL('image/jpeg', 0.86) };
