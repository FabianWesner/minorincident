// Runs inside the play page: steps it tick by tick, puts the camera anywhere, draws cells into one sheet and measures the drawn meshes.
// Uses only what the page leaves on the window (`lab`) and its own buttons, so it works with every build.
(() => {
  const lab = window.lab, V = lab.eye.to.constructor, cam = lab.camera, M = cam.matrixWorld.constructor, Q = cam.quaternion.constructor, step = 1 / 60, screen = document.querySelector('canvas');
  const qa = (window.qa = { log: [], notes: [], view: undefined });
  lab.run(false);
  // The page keeps the part of a tick that was left when its clock stopped, and draws that far between two ticks: other pictures in every run. Up to the next full tick, and the rest is gone.
  { const me = lab.me, own = me.tick; let done = false; me.tick = function (...a) { done = true; return own.apply(this, a); }; for (let k = 0; k < 130 && !done; k++) lab.frame(1 / 60 / 64); delete me.tick; if (me.tick !== own) me.tick = own; }
  const update = Object.getPrototypeOf(Object.getPrototypeOf(cam)).updateProjectionMatrix ?? cam.updateProjectionMatrix, own = cam.constructor.prototype.updateProjectionMatrix ?? update;
  const p0 = new V(), p1 = new V(), m0 = new M(), q0 = new Q();
  const yawOf = d => d.figure.intent.yaw;
  const joint = (d, n, out = p0) => d.model.bone(n).getWorldPosition(out);
  /** at: joint name or [x, z] in the world; az from the figure's front, `abs` from the world; tall: metres in the height of the picture. */
  qa.place = v => {
    const d = v.who === 'foe' ? lab.foe : lab.me, h = d.skeleton.height;
    const to = new V();
    if (Array.isArray(v.at)) to.set(v.at[0] - lab.eye.to.x, v.at[2] ?? h * 0.5, v.at[1] - lab.eye.to.z);
    else if (v.at) joint(d, v.at, to);
    else if (v.mid && lab.foe) { joint(lab.me, 'hip', to); joint(lab.foe, 'hip', p1); to.add(p1).multiplyScalar(0.5); to.y = h * 0.5; }
    else { joint(d, 'hip', to); to.y = d.figure.world.top(d.figure.intent.x, d.figure.intent.z, 9) + h * 0.5; }
    to.y += (v.lift ?? 0) * h;
    if (v.ahead) { const y = yawOf(d); to.x += Math.sin(y) * v.ahead * h; to.z += Math.cos(y) * v.ahead * h; }
    const az = (v.az ?? 0) + (qa.turn ?? 0); // `turn`: the same sheet from a camera a few degrees further round (sweep --turn)
    let a = (v.abs ?? 0) + az * Math.PI / 180;
    if (v.abs === undefined) a += v.from ?? yawOf(d);
    if (v.head) { d.model.bone('head').getWorldQuaternion(q0); p1.set(0, 0, 1).applyQuaternion(q0); a = Math.atan2(p1.x, p1.z) + az * Math.PI / 180; }
    const e = ((v.el ?? 6) + (qa.turn ? 3 : 0)) * Math.PI / 180, fov = v.fov ?? 25, tall = v.tall ?? h * 1.35, dist = v.dist ?? tall / 2 / Math.tan(fov * Math.PI / 360);
    cam.view = null; cam.near = 0.03; cam.fov = v.dist ? 2 * Math.atan(tall / 2 / dist) * 180 / Math.PI : fov;
    cam.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(dist).add(to);
    if (cam.position.y < 0.04) cam.position.y = 0.04;
    cam.lookAt(to);
  };
  cam.updateProjectionMatrix = function () { if (qa.view) qa.place(qa.view); own.call(this); };

  // Forced eyes and shapes, on top of what the page does.
  const wrap = d => {
    if (!d || d.qaWrapped) return;
    d.qaWrapped = true;
    const show = d.show.bind(d);
    let beat = 1e-6;
    d.show = t => {
      show(t);
      const f = d.qaForce;
      if (!f) return;
      if (f.look) for (const n of ['eyeL', 'eyeR']) { const b = d.model.bone(n); if (b) b.quaternion.setFromAxisAngle(p1.set(0, 1, 0), f.look[0]).multiply(q0.setFromAxisAngle(p1.set(1, 0, 0), f.look[1])); }
      if (f.shape) { beat = -beat; for (const m of d.model.meshes) if (m.morphTargetInfluences) for (const [n, i] of Object.entries(m.morphTargetDictionary)) m.morphTargetInfluences[i] = (f.shape[n] ?? 0) + beat; }
    };
  };
  // Some names stand twice: a heading of the panel says which one is meant.
  const press = (name, title) => { const b = [...document.querySelectorAll('aside button')].filter(x => x.textContent === name && (!title || x.closest('.row').previousElementSibling.textContent === title)); if (!b.length) throw Error('no button ' + name); b[b.length - 1].click(); };
  // The kid is never killed, cut, shot or wounded: whatever would do it stops here, before a picture is drawn. Only the check without pictures (kid.js) sets `free`.
  // Never by name: the recipe's `unharmed` or child's body (children.ts), the sheet's `unharmed`, or a body as small as a child's (the kid is 1.19 m, the smallest adult 1.45 m).
  if (!window.qaUnharmed) throw Error('children.ts has to run first: who must never be wounded is unknown');
  const small = {};
  const see = d => { if (d && (d.unharmed || d.figure.unharmed || d.figure.sheet.unharmed)) small[d.who] = 'unharmed'; else if (d && !(d.who in small)) small[d.who] = d.skeleton.height < 1.33 ? "child's size" : ''; };
  qa.young = who => { for (const d of [lab.me, lab.foe]) see(d); if (!who) return false; if (!(who in qaUnharmed) && !(who in small)) throw Error('nobody has looked at ' + who + ' yet: qa.meet first'); return qaUnharmed[who] || small[who] || false; };
  /** Looks at each of them once; says which are locked and why. */
  qa.meet = async all => { for (const w of all) if (!(w in small)) await qa.who(w); return Object.fromEntries(all.map(w => [w, qa.young(w)]).filter(x => x[1])); };
  const never = () => { throw Error('NEVER ON THE KID: no test may wound him'); }, locks = [];
  const spare = free => {
    while (locks.length) { const [o, n] = locks.pop(); delete o[n]; }
    qaLock.off = !!free;
    const both = [lab.me, lab.foe].filter(Boolean);
    if (free || !both.some(d => qa.young(d.who))) return;
    const lock = (o, n) => { o[n] = never; locks.push([o, n]); };
    for (const d of both) if (qa.young(d.who)) { lock(d, 'cut'); for (const n of ['die', 'blast', 'cut']) lock(d.figure, n); lock(d.puppet, 'shot'); }
    if (both.length > 1) for (const d of both) if (!qa.young(d.who)) lock(d.puppet, 'strike');
  };
  /** The page holds back the first blow, shot or cut of a figure until its pieces and the blood are ready. Whoever ticks on by himself has to wait for that. */
  qa.ready = async () => { const from = performance.now(); while (!document.querySelector('#wait').hidden) { if (performance.now() - from > 60000) throw Error('the page still prepares ' + lab.me.who + ' after 60 s'); await new Promise(r => setTimeout(r, 20)); } };
  // After a blow or a shot a hand, the head or the hip has to move, or the row shows somebody who only stands. In metres: the smallest real one is a shot in the leg with 0.31, standing sways 0.07 in a second. Idle gestures go further (0.65), so a blow also has to be the action that the figure plays. Shoot holds still, that is right.
  const acts = /^(Forehand|Backhand|Overhead|Shove|Throw|Claw|Bite|Slam|Roar|Shoulder|Belly|Leg|Head|Blast|Die|Fall)$/, least = 0.2;
  const blow = /^(Forehand|Backhand|Overhead|Shove|Throw|Claw|Bite|Slam|Roar)$/;
  let watch;
  const spots = d => ['handL', 'handR', 'head', 'hip'].map(n => d.figure.s.joints.indexOf(n)).map(i => [...d.figure.skin.place[i]]);
  const moved = d => { if (watch?.d !== d) return; watch.ticks++; watch.played.add(d.figure.actor.name); spots(d).forEach((p, i) => { watch.far = Math.max(watch.far, Math.hypot(...p.map((x, k) => x - watch.from[i][k]))); }); };
  const judge = () => { const w = watch; watch = undefined; if (!w || w.ticks < 30) return; (qa.far ??= []).push([w.d.who, w.name, +w.far.toFixed(3), [...w.played].join()]); if (w.far < least || (blow.test(w.name) && !w.played.has(w.name.toLowerCase()))) throw Error(`NO MOTION: ${w.d.who} after ${w.name}, ${Math.round(w.far * 100)} cm in ${w.ticks} ticks, played: ${[...w.played].join() || 'nothing'}`); };
  qa.press = async (name, title) => {
    if ((qa.young(lab.me.who) || qa.young(lab.foe?.who)) && (title === 'Cut off' || title === 'Shots and falls' || /^(Shoulder|Belly|Leg|Head|Blast|Die|Left arm|Right arm|Left leg|Right shin|Attacks)$/.test(name))) never();
    judge();
    if (acts.test(name) && title !== 'Cut off') watch = { d: lab.me, name, from: spots(lab.me), far: 0, ticks: 0, played: new Set() };
    press(name, title);
    await qa.ready();
  };
  // Opponent and figure share names: the figure row comes first, the opponent row second.
  qa.who = async (me, foe, { x = 0, z = 0, yaw = 0, gap = 1.6, free = false } = {}) => {
    // sweep.mts --place X,Z,HEADING: sheets on open ground run somewhere else. Not for those with goals in fixed directions or with scenery.
    if (qa.spot && yaw === 0 && ((x === 0 && z === 0) || x === -8)) [x, z, yaw] = qa.spot;
    judge();
    spare(true);
    strict = x <= -7; // open ground: nothing may stand in the way there
    Object.assign(lab.mood, { scared: 0, tired: 0, strength: 1, slow: 1, push: 1.1 });
    await lab.oppose();
    if (lab.me.qaForce) lab.me.qaForce = undefined;
    lab.take('none');
    Object.assign(lab.me.figure.intent, { x, z, yaw });
    await lab.choose(me);
    if (foe) {
      await lab.oppose(foe);
      if (gap !== 1.6) { const f = lab.foe, i = f.figure.intent; f.reset(f.figure.world, x + Math.sin(yaw) * gap, z + Math.cos(yaw) * gap, yaw + Math.PI, 7); lab.me.puppet.rival = undefined; await lab.choose(me); lab.foe.puppet.rival = lab.me.puppet; lab.me.puppet.rival = lab.foe.puppet; }
    }
    wrap(lab.me); wrap(lab.foe); spare(free);
    // A build without faces never writes the shapes itself: nothing forced may stay.
    for (const d of [lab.me, lab.foe]) for (const m of d?.model.meshes ?? []) m.morphTargetInfluences?.fill(0);
    lab.me.qaForce = undefined; if (lab.foe) lab.foe.qaForce = undefined;
    past = new WeakMap(); qa.stat = blank();
    lab.eye.to.set(x, lab.me.skeleton.height * 0.4, z);
  };

  // Numbers per tick, from the drawn joints.
  let past = new WeakMap();
  const blank = () => ({ slide: 0, slideAt: 0, kick: 0, kickAt: 0, kickJoint: '', stop: 0, stopAt: 0, turn: 0, turnAt: 0, turnJoint: '', t: 0 });
  qa.stat = blank();
  const note = d => {
    const f = d.figure, place = f.skin.place, names = f.s.joints, s = qa.stat, now = { p: place.map(p => p.slice()), q: f.skin.local.slice(), swing: f.gait.feet.map(x => x.swing), v: undefined, mode: f.mode, act: f.actor.name };
    const was = past.get(d);
    if (was) {
      now.v = now.p.map((p, j) => p.map((x, k) => x - was.p[j][k]));
      const h = d.skeleton.height;
      for (const [i, side] of ['L', 'R'].entries()) if (f.mode === 'up' && was.mode === 'up' && !now.swing[i] && !was.swing[i] && f.body.alive[i ? 15 : 12]) {
        const move = Math.min(...['toe', 'foot'].map(n => { const v = now.v[names.indexOf(n + side)]; return Math.hypot(v[0], v[2]) * 1000; }));
        if (move > s.slide) (s.slide = move), (s.slideAt = s.t);
      }
      if (was.v) for (let j = 0; j < names.length; j++) {
        if (/^(pony|hair|skirt|sash|ribbon|cord|root|eye)/.test(names[j])) continue;
        const a = Math.hypot(...now.v[j].map((x, k) => x - was.v[j][k])) * 1000 / h;
        if (a > s.kick) (s.kick = a), (s.kickAt = s.t), (s.kickJoint = names[j]);
      }
      const hip = names.indexOf('hip');
      if (was.v) { const a = Math.hypot(was.v[hip][0], was.v[hip][2]) * 60, b = Math.hypot(now.v[hip][0], now.v[hip][2]) * 60; if (a - b > s.stop) (s.stop = a - b), (s.stopAt = s.t); }
      for (let j = 0; j < names.length; j++) {
        if (/^(pony|hair|skirt|sash|ribbon|cord|root|eye)/.test(names[j])) continue;
        let c = 0; for (let k = 0; k < 4; k++) c += now.q[j * 4 + k] * was.q[j * 4 + k];
        const a = 2 * Math.acos(Math.min(1, Math.abs(c))) * 180 / Math.PI;
        if (a > s.turn) (s.turn = a), (s.turnAt = s.t), (s.turnJoint = names[j]);
      }
    }
    past.set(d, now);
  };
  /** One tick of the page, with a picture. */
  qa.ticks = n => {
    // The page draws every step; a small picture in between is cheap.
    for (let k = 0; k < n; k++) { lab.me.figure.intent.scared = lab.mood.scared; lab.me.figure.intent.tired = lab.mood.tired; if (k % 6 === 5 || k === n - 1) { lab.frame(step + 1e-9); } else { lab.me.figure.strength = lab.mood.strength; lab.me.tick(step); lab.foe?.tick(step); } note(lab.me); moved(lab.me); if (lab.foe) note(lab.foe); qa.stat.t = +(qa.stat.t + step).toFixed(4); }
  };

  // Sheets.
  let sheet, g, W, H, cols, at = 0, top = 0;
  qa.open = (title, c, rows, w = 320, h = 300) => {
    cols = c; W = w; H = h; at = 0; sheet = document.createElement('canvas'); sheet.width = c * w; sheet.height = 22 + rows * h; g = sheet.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#111'; g.fillRect(0, 0, sheet.width, sheet.height); g.fillStyle = '#fff'; g.font = '14px sans-serif'; g.fillText(title, 6, 16);
  };
  const cell = () => [(at % cols) * W, 22 + Math.floor(at / cols) * H];
  const label = text => { const [x, y] = cell(); g.font = '12px sans-serif'; const l = g.measureText(text).width; g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(x + 2, y + H - 17, l + 8, 15); g.fillStyle = '#fff'; g.fillText(text, x + 6, y + H - 5); };
  // three uploads joints once per turn of the browser's own clock: without waiting for it every picture shows an old pose.
  const beat = () => new Promise(done => requestAnimationFrame(done));
  // How much of the figure (head, chest, hip, hands, knees, feet) boxes of the scenery hide from the camera, 0 to 1. Joints outside the picture do not count.
  const covered = d => {
    const { boxes } = d.figure.world, e = lab.eye.to, c = [cam.position.x + e.x, cam.position.y, cam.position.z + e.z], S = d.figure.s.joints; let seen = 0, hidden = 0;
    cam.updateMatrixWorld();
    for (const n of ['head', 'chest', 'hip', 'handL', 'handR', 'kneeL', 'kneeR', 'footL', 'footR']) {
      const i = S.indexOf(n); if (i < 0) continue; const t = d.figure.skin.place[i]; p1.set(t[0] - e.x, t[1], t[2] - e.z).project(cam); if (Math.abs(p1.x) > 1 || Math.abs(p1.y) > 1) continue; seen++;
      hidden += boxes.some(b => { const sn = Math.sin(b.yaw ?? 0), cs = Math.cos(b.yaw ?? 0), own = p => { const x = p[0] - b.x, z = p[2] - b.z; return [x * cs - z * sn, p[1] - b.y, x * sn + z * cs]; }, o = own(c), q = own(t), h = [b.hx, b.hy, b.hz]; let near = 0, far = 0.97; for (let k = 0; k < 3; k++) { const v = q[k] - o[k]; if (Math.abs(v) < 1e-9) { if (Math.abs(o[k]) > h[k]) return false; continue; } const u = (-h[k] - o[k]) / v, w = (h[k] - o[k]) / v; near = Math.max(near, Math.min(u, w)); far = Math.min(far, Math.max(u, w)); } return near < far; });
    }
    return seen ? hidden / seen : 0;
  };
  let strict = false;
  qa.shot = async (text, view, check = true) => {
    if (qaLock.off && (qa.young(lab.me.who) || qa.young(lab.foe?.who))) throw Error('NEVER HARMED: no picture while the lock is off');
    qa.view = { ...view };
    lab.frame(0); await beat(); lab.frame(0);
    const behind = covered(view.who === 'foe' ? lab.foe : lab.me);
    if (behind > 0.5) { if (strict) throw Error(`COVERED: scenery stands between the camera and ${lab.me.who} in "${text}"`); qa.notes.push({ at: text, covered: true }); }
    const [x, y] = cell(), k = Math.min(screen.width / W, screen.height / H), sw = W * k, sh = H * k;
    // The middle of the page's picture, cut to the shape of the cell; `tall` is the page's full height.
    g.drawImage(screen, (screen.width - sw) / 2, (screen.height - sh) / 2, sw, sh, x, y, W, H);
    const px = view.eyes ? eyePixels(x, y) : undefined;
    label(text); at++;
    if (check) qa.check(text);
    // A blink in a close picture of a face looks like a sleepy or sly expression: the sweep says so.
    const d = view.who === 'foe' ? lab.foe : lab.me;
    if (view.head && !d.figure.dead && (d.shown?.life?.face?.lid ?? -1) >= 0 && !d.qaForce?.shape) qa.notes.push({ at: text, blink: true });
    if (px) qa.notes.push({ at: text, eyes: px });
  };
  /** A ready picture into the next cell. */
  qa.put = async (text, url) => { const i = new Image(); i.src = url; await i.decode(); const [x, y] = cell(); g.drawImage(i, x, y, W, H); label(text); at++; };
  qa.skip = () => at++;
  qa.close = (quality = 0.86) => { judge(); return sheet.toDataURL('image/jpeg', quality); };
  const eyePixels = (x, y) => {
    const d = g.getImageData(x, y, W, H).data; let white = 0, black = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i] > 249 && d[i + 1] > 249 && d[i + 2] > 249) white++; if (d[i] < 5 && d[i + 1] < 5 && d[i + 2] < 5) black++; }
    return { white: +(white / W / H * 100).toFixed(2), black: +(black / W / H * 100).toFixed(2) };
  };

  // The drawn mesh.
  const nameOf = m => (m.userData.original ?? m.material).name || m.name;
  const parts = [[/^(hip|root)/, 'hip'], [/^(torso|spine)/, 'torso'], [/^(chest|clavicle)/, 'chest'], [/^(head|jaw|eye)/, 'head'], [/^neck/, 'neck'], [/^(arm|elbow)L/, 'armL'], [/^(arm|elbow)R/, 'armR'], [/^foreArm.*L$/, 'foreArmL'], [/^foreArm.*R$/, 'foreArmR'], [/^(hand|thumb|index|middle|little).*L$/, 'handL'], [/^(hand|thumb|index|middle|little).*R$/, 'handR'], [/^(leg|knee)L/, 'legL'], [/^(leg|knee)R/, 'legR'], [/^shinL/, 'shinL'], [/^shinR/, 'shinR'], [/^(foot|toe)L/, 'footL'], [/^(foot|toe)R/, 'footR']];
  const partOf = n => parts.find(([r]) => r.test(n))?.[1];
  const maps = new WeakMap();
  const sectors = 24, slices = 14;
  /** For each solid part a table: how far its rest skin reaches from its axis, by height and angle. */
  const solids = d => {
    let r = maps.get(d); if (r && r.n === d.model.meshes.length) return r;
    r = { n: d.model.meshes.length, part: new Map(), tab: {} };
    const sm = d.model.meshes.filter(m => m.isSkinnedMesh), bones = sm[0].skeleton.bones;
    for (const m of sm) {
      const { skinIndex: si, skinWeight: sw, position } = m.geometry.attributes, list = new Uint8Array(position.count);
      for (let i = 0; i < position.count; i++) { let b = 0, w = 0; for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > w) (w = sw.getComponent(i, k)), (b = si.getComponent(i, k)); const p = partOf(m.skeleton.bones[b].name); list[i] = p ? 1 + parts.findIndex(x => x[1] === p) : 0; }
      r.part.set(m, list);
    }
    for (const name of ['hip', 'torso', 'chest', 'head', 'legL', 'legR']) {
      const id = 1 + parts.findIndex(x => x[1] === name), pts = [];
      for (const m of sm) {
        if (/^(hair|cornea|eye|teeth)/.test(nameOf(m)) || !m.userData.rest) continue;
        const list = r.part.get(m), rest = m.userData.rest, b = m.skeleton.bones.findIndex(x => x.name === name), inv = m.skeleton.boneInverses[b];
        for (let i = 0; i < list.length; i++) if (list[i] === id) pts.push(p0.set(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]).applyMatrix4(inv).toArray());
      }
      if (pts.length < 40) continue;
      const ys = pts.map(p => p[1]).sort((a, b) => a - b), y0 = ys[Math.floor(ys.length * 0.02)], y1 = ys[Math.floor(ys.length * 0.98)], cx = (Math.min(...pts.map(p => p[0])) + Math.max(...pts.map(p => p[0]))) / 2, cz = (Math.min(...pts.map(p => p[2])) + Math.max(...pts.map(p => p[2]))) / 2, t = new Float64Array(slices * sectors);
      for (const [x, y, z] of pts) { if (y < y0 || y > y1) continue; const s = Math.min(slices - 1, Math.floor((y - y0) / (y1 - y0) * slices)), a = Math.floor(((Math.atan2(x - cx, z - cz) / Math.PI + 1) / 2) * sectors) % sectors, l = Math.hypot(x - cx, z - cz); if (l > t[s * sectors + a]) t[s * sectors + a] = l; }
      // A cell takes the smaller of itself and its neighbours: a strap or a pocket is no solid.
      const u = t.slice(); for (let s = 0; s < slices; s++) for (let a = 0; a < sectors; a++) u[s * sectors + a] = Math.min(t[s * sectors + a], t[s * sectors + (a + 1) % sectors] || 9, t[s * sectors + (a + sectors - 1) % sectors] || 9);
      r.tab[name] = { y0, y1, cx, cz, u };
    }
    void bones; maps.set(d, r); return r;
  };
  qa.inside = d => {
    const s = solids(d), out = {}, inv = {};
    for (const n of Object.keys(s.tab)) inv[n] = m0.clone().copy(d.model.bone(n).matrixWorld).invert();
    let low = 0, lowAt = '';
    const world = d.figure.world;
    for (const m of d.model.meshes) {
      if (!m.isSkinnedMesh || !m.visible) continue;
      const list = s.part.get(m); if (!list) continue;
      const kind = nameOf(m), used = m.geometry.index ? qa.used(m) : undefined;
      for (let i = 0; i < list.length; i += 4) {
        if (used && !used[i]) continue;
        m.getVertexPosition(i, p0); p0.applyMatrix4(m.matrixWorld);
        const x = p0.x + lab.eye.to.x, z = p0.z + lab.eye.to.z, sink = world.top(x, z, p0.y + 0.25) - p0.y;
        const p = list[i] ? parts[list[i] - 1][1] : '';
        if (sink > low) (low = sink), (lowAt = `${kind}/${p}`);
        if (/^(foreArm|hand)/.test(p) || /^leg/.test(p) || /^shin/.test(p)) for (const n of Object.keys(s.tab)) {
          if (/^(leg|shin)/.test(p) && (n === 'hip' || n === p || p.slice(0, 4) === 'shin' && n.slice(-1) === p.slice(-1) || /^(torso|chest|head)/.test(n))) continue;
          const t = s.tab[n]; p1.copy(p0).applyMatrix4(inv[n]);
          if (p1.y < t.y0 || p1.y > t.y1) continue;
          const l = Math.hypot(p1.x - t.cx, p1.z - t.cz), r = t.u[Math.min(slices - 1, Math.floor((p1.y - t.y0) / (t.y1 - t.y0) * slices)) * sectors + Math.floor(((Math.atan2(p1.x - t.cx, p1.z - t.cz) / Math.PI + 1) / 2) * sectors) % sectors], deep = r - l;
          if (deep > 0.008) { const key = `${p} in ${n}`; out[key] = Math.max(out[key] ?? 0, Math.round(deep * 1000)); }
        }
      }
    }
    return { deep: out, low: Math.round(low * 1000), lowAt };
  };
  /** How far each part of the drawn skin and clothes is above the ground, mm: 0 = it touches. `out3`: only what is inside the ground or a box, by the shortest way out, for edges. */
  qa.gaps = (d, out3) => {
    const s = solids(d), out = {}, world = d.figure.world;
    for (const m of d.model.meshes) {
      if (!m.isSkinnedMesh || !m.visible) continue;
      const list = s.part.get(m), used = m.geometry.index ? qa.used(m) : undefined; if (!list) continue;
      for (let i = 0; i < list.length; i += 2) {
        if (!list[i] || (used && !used[i])) continue;
        m.getVertexPosition(i, p0); p0.applyMatrix4(m.matrixWorld);
        const n = parts[list[i] - 1][1], up = out3 ? -world.depth([0, 0, 0], p0.x + lab.eye.to.x, p0.y, p0.z + lab.eye.to.z) : p0.y - world.top(p0.x + lab.eye.to.x, p0.z + lab.eye.to.z, p0.y + 0.25);
        if (!(up >= (out[n] ?? 9))) out[n] = up;
      }
    }
    return Object.fromEntries(Object.entries(out).map(([n, v]) => [n, Math.round(v * 1000)]));
  };
  const useds = new WeakMap();
  qa.used = m => { let u = useds.get(m.geometry); const ix = m.geometry.index; if (!u || u.n !== ix.count) { u = new Uint8Array(m.geometry.attributes.position.count); for (let i = 0; i < ix.count; i++) u[ix.getX(i)] = 1; u.n = ix.count; useds.set(m.geometry, u); } return u; };
  /** Distance of the left palm from the bat's length, mm. */
  qa.grip = d => {
    const a = d.model.bone('weaponSocketR'), holder = a?.children.find(o => o.visible && o.isGroup); if (!holder || lab.me !== d && !holder) return;
    let far = 0; const from = a.getWorldPosition(new V()), tip = new V();
    holder.traverse(o => { if (!o.isMesh) return; const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i += 3) { p0.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); const l = p0.distanceTo(from); if (l > far) (far = l), tip.copy(p0); } });
    if (far < 0.4) return;
    const l = joint(d, 'weaponSocketL', new V()), dir = tip.sub(from).normalize(), rel = l.sub(from), t = rel.dot(dir);
    return Math.round(rel.addScaledVector(dir, -t).length() * 1000);
  };
  qa.check = text => {
    for (const d of [lab.me, lab.foe]) {
      if (!d) continue;
      const r = qa.inside(d), grip = qa.grip(d);
      qa.notes.push({ at: text, who: d.who + (d === lab.foe ? ' (foe)' : ''), ...r, grip, mode: d.figure.mode });
    }
  };
  /** Draws the figure on the processor: skin from outside in grey, from inside in red, so that every hole shows. */
  qa.holes = (text, view, d = lab.me) => {
    qa.view = { ...view }; lab.frame(0);
    cam.updateMatrixWorld(true);
    const z = new Float32Array(W * H).fill(1e9), im = g.createImageData(W, H), pm = m0.clone().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), aspect = (screen.width / screen.height) / (W / H), red = {};
    const kindAt = new Int16Array(W * H).fill(-1), back = new Uint8Array(W * H), ms = d.model.meshes.filter(m => m.visible);
    ms.forEach((m, mi) => {
      const n = m.geometry.attributes.position.count, X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n);
      for (let i = 0; i < n; i++) { m.getVertexPosition(i, p0); p0.applyMatrix4(m.matrixWorld).applyMatrix4(pm); X[i] = (p0.x * Math.max(1, aspect) * 0.5 + 0.5) * W; Y[i] = (0.5 - p0.y * 0.5) * H; Z[i] = p0.z; }
      const ix = m.geometry.index, c = ix.count;
      for (let t = 0; t < c; t += 3) {
        const a = ix.getX(t), b = ix.getX(t + 1), e = ix.getX(t + 2), area = (X[b] - X[a]) * (Y[e] - Y[a]) - (X[e] - X[a]) * (Y[b] - Y[a]);
        if (!area) continue;
        const x0 = Math.max(0, Math.floor(Math.min(X[a], X[b], X[e]))), x1 = Math.min(W - 1, Math.ceil(Math.max(X[a], X[b], X[e]))), y0 = Math.max(0, Math.floor(Math.min(Y[a], Y[b], Y[e]))), y1 = Math.min(H - 1, Math.ceil(Math.max(Y[a], Y[b], Y[e])));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const px = x + 0.5, py = y + 0.5, u = ((X[b] - px) * (Y[e] - py) - (X[e] - px) * (Y[b] - py)) / area, v = ((X[e] - px) * (Y[a] - py) - (X[a] - px) * (Y[e] - py)) / area, w = 1 - u - v;
          if (u < 0 || v < 0 || w < 0) continue;
          const zz = u * Z[a] + v * Z[b] + w * Z[e], o = y * W + x;
          if (zz < z[o]) (z[o] = zz), (kindAt[o] = mi), (back[o] = area > 0 ? 1 : 0);
        }
      }
    });
    const tone = { skin: [205, 160, 135], hair: [110, 80, 60], eye: [245, 245, 245], cloth: [130, 140, 160], denim: [90, 95, 130], leather: [120, 90, 60], rubber: [190, 190, 180], teeth: [255, 255, 120] };
    let eye = 0, all = 0; const share = {};
    for (let o = 0; o < W * H; o++) {
      const k = kindAt[o], c = k < 0 ? [40, 40, 44] : back[o] ? [255, 0, 0] : tone[nameOf(ms[k]).split(/[_.]/)[0]] ?? [150, 150, 150];
      if (k >= 0) { all++; const n = nameOf(ms[k]); if (back[o]) red[n] = (red[n] ?? 0) + 1; share[n] = (share[n] ?? 0) + 1; if (/^eye/.test(n)) eye++; }
      im.data.set([...c, 255], o * 4);
    }
    const [x, y] = cell(); g.putImageData(im, x, y); label(text); at++;
    for (const n in red) red[n] = +(red[n] / all * 100).toFixed(2);
    qa.notes.push({ at: text, who: d.who, inner: red, eyeShare: +(eye / all * 100).toFixed(2), eyePixels: eye, share });
    return red;
  };
  /** Sizes of the drawn figure at rest. */
  qa.sizes = d => {
    const s = solids(d), box = {};
    for (const m of d.model.meshes) { const list = s.part.get(m); if (!list || !m.userData.rest) continue; const hair = /^hair/.test(nameOf(m)); for (let i = 0; i < list.length; i++) { const p = list[i] ? parts[list[i] - 1][1] : 'other', key = p === 'head' ? (hair ? 'hair' : 'face') : p, r = m.userData.rest; const b = (box[key] ??= [9, 9, 9, -9, -9, -9]); for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], r[i * 3 + k]); b[k + 3] = Math.max(b[k + 3], r[i * 3 + k]); } } }
    const e = d.model.eyes, w = k => box[k] && [0, 1, 2].map(c => +(box[k][c + 3] - box[k][c]).toFixed(3));
    return { height: +d.skeleton.height.toFixed(3), top: +Math.max(...Object.values(box).map(b => b[4])).toFixed(3), face: w('face'), hair: w('hair'), chest: w('chest'), handL: w('handL'), footL: w('footL'), eyes: e.map(b => ({ y: +b.centre.y.toFixed(3), r: +b.radius.toFixed(4) })), triangles: d.model.meshes.reduce((n, m) => n + m.geometry.index.count / 3, 0), materials: d.model.meshes.map(m => { const o = m.userData.original ?? m.material; return { name: o.name, map: !!o.map, normal: !!o.normalMap, orm: !!o.roughnessMap }; }) };
  };
  /** Joint limits without the core: knees and elbows bend one way. */
  qa.flags = [];
})();
