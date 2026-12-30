// Quick random clicks on the page's own buttons while it runs live. For probe.mts: node --import tsx tools/filmqa/probe.mts "$(cat tools/filmqa/live.js)" BUILD [webgl]
const warned = [], warn = console.warn; console.warn = (...a) => { warned.push(a.join(' ')); warn(...a); };
qa.view = undefined; lab.run(true);
let h = 77; const luck = () => { h = Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9 >>> 0; return h / 4294967296; }, pick = a => a[Math.floor(luck() * a.length)], pause = ms => new Promise(r => setTimeout(r, ms));
const screen = document.querySelector('canvas'), c = Object.assign(document.createElement('canvas'), { width: 160, height: 150 }), g = c.getContext('2d', { willReadFrequently: true });
const hidden = [], faults = [], click = (n, t) => qa.press(n, t); let visits = 0, clicks = 0, worst = 0, last = performance.now(), busy = true;
const beat = () => { const n = performance.now(); worst = Math.max(worst, n - last); last = n; if (busy) requestAnimationFrame(beat); }; requestAnimationFrame(beat);
const sound = d => !d || d.figure.skin.place.every(p => p.every(v => Math.abs(v) < 60));
const look = async () => { await new Promise(r => requestAnimationFrame(r)); lab.frame(0); g.drawImage(screen, 0, 0, 160, 150); return g.getImageData(0, 0, 160, 150).data.slice(); };
const seen = async () => { const a = await look(); lab.me.root.visible = false; const z = await look(); lab.me.root.visible = true; let d = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - z[i]) + Math.abs(a[i + 1] - z[i + 1]) + Math.abs(a[i + 2] - z[i + 2]) > 24) d++; return d; };
const from = performance.now();
while (performance.now() - from < 150000) {
  const did = [pick(['Heroine', 'Resident', 'Zombie', 'Alpha'])]; click(did[0], 'Figure'); await pause(400); visits++;
  for (let k = 0; k < 7; k++) {
    const l = luck(), [n, t] = l < 0.6 ? [pick(['Left arm', 'Right arm', 'Left leg', 'Right shin', 'Head']), 'Cut off'] : l < 0.75 ? [pick(['Blast', 'Fall', 'Belly', 'Head']), 'Shots and falls'] : l < 0.9 ? [pick(['Forehand', 'Slam', 'Throw', 'Roar']), 'Actions'] : ['Front', 'Push from'];
    click(n, t); clicks++; did.push(n); const w = luck(), ms = w < 0.3 ? 30 : w < 0.7 ? 500 * luck() : 2500 * luck(); did.push(Math.round(ms)); await pause(ms);
    if (!sound(lab.me)) { faults.push('broken: ' + did.join(', ')); break; }
  }
  const px = await seen();
  if (px < 30) {
    // Behind a wall, or gone? From above, without the page's own camera.
    const p = lab.me.figure.skin.place[lab.me.figure.s.joints.indexOf('hip')].map(v => +v.toFixed(2)), cam = lab.camera.position.toArray().map((v, i) => +(v + [lab.eye.to.x, 0, lab.eye.to.z][i]).toFixed(2));
    qa.view = { az: 0, el: 85, tall: lab.me.skeleton.height * 2 }; const above = await seen(); qa.view = undefined;
    (above < 30 ? faults : hidden).push(px + ' pixels, from above ' + above + ', hip at ' + p + ', camera at ' + cam + ': ' + did.join(', '));
  }
}
busy = false; click('Heal'); await pause(1500); const end = await seen(); lab.run(false);
return { visits, clicks, faults: faults.length, list: faults.slice(0, 12), hiddenFromTheCamera: hidden, seenAfterHeal: end, warned: [...new Set(warned)], worstGap: Math.round(worst) };
