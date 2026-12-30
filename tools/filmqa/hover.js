// Pushed over on top of the stairs and against the wall: does he lie on something? node --import tsx tools/filmqa/probe.mts "$(cat tools/filmqa/hover.js)" BUILD
// low: lowest point of the drawn figure above what is under it, mm, every 0.22 s; hip: height of the hip joint above it. face: nearest distance of the head joint to a knee or foot, mm.
const { lab } = window;
const step = 1 / 60, out = {}, go = n => { for (let k = 0; k < n; k++) lab.me.tick(step); };
const place = n => { const f = lab.me.figure; return f.skin.place[f.s.joints.indexOf(n)]; };
for (const who of ['heroine', 'resident', 'zombie', 'alpha']) {
  for (const [name, at] of [['stairs', { x: 2, z: -0.5, yaw: Math.PI / 2 }], ['flat', { x: -8, z: -9, yaw: Math.PI / 2 }], ['wall', { x: -2.7, z: 0.3, yaw: 1.4 }]]) {
    await qa.who(who, undefined, at); go(30);
    if (name !== 'wall') { lab.me.puppet.goal = { x: at.x + 3, z: at.z, run: false }; go(180); }
    lab.mood.push = name === 'wall' ? 2.6 : 2.4; await qa.press('Front'); const low = [], hip = [], part = [], close = [], modes = [];
    for (let k = 0; k < 14; k++) {
      go(13); lab.frame(0); const g = Object.entries(qa.gaps(lab.me)).sort((a, b) => a[1] - b[1])[0], h = place('hip'), w = lab.me.figure.world;
      low.push(g[1]); part.push(g[0]); hip.push(Math.round((h[1] - w.top(h[0], h[2], h[1] + 0.1)) * 1000)); modes.push(lab.me.figure.mode);
      const head = place('head'); close.push(Math.round(Math.min(...['kneeL', 'kneeR', 'footL', 'footR'].map(place).filter(Boolean).map(p => Math.hypot(p[0] - head[0], p[1] - head[1], p[2] - head[2]))) * 1000));
    }
    const h = place('hip');
    out[`${who} ${name}`] = `low ${low.join(' ')} | hip ${hip.join(' ')} | head to leg ${close.join(' ')} | ${modes.join(' ')} | ends at ${h.map(v => v.toFixed(2)).join(' ')}`;
  }
}
out.boxes = lab.me.figure.world.boxes.map(b => `x ${b.x}+-${b.hx} z ${b.z}+-${b.hz} top ${(b.y + b.hy).toFixed(3)}`);
return out;
