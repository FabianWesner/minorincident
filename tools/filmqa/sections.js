// What the sweep looks at. Every entry draws one sheet; it runs inside the page (see inpage.js).
(() => {
  const { lab, qa } = window, { press, ticks, shot, open } = qa, secs = t => ticks(Math.max(1, Math.round(t * 60)));
  const foeOf = who => (who === 'heroine' ? 'zombie' : who === 'alpha' ? 'resident' : who === 'zombie' ? 'resident' : 'zombie');
  const H = () => lab.me.skeleton.height;
  const light = async name => { [...document.querySelectorAll('#light button')].find(b => b.textContent === name)?.click(); };
  const settle = async (who, foe, o) => { await qa.who(who, foe, o); secs(0.6); };
  const sheets = (qa.sheets = {});
  const add = (group, name, make) => ((sheets[group] ??= {})[name] = make);
  // Away from stairs, wall and platform: nothing stands between the camera and somebody who falls, flies or lies there.
  const OPEN = { x: -8, z: -9 };
  // The game's camera: 25 degrees, 19 m, 36 degrees down; 300 pixels of a cell are 300 pixels of a 1080 screen.
  const game = (px = 300, extra = {}) => ({ abs: Math.PI / 4, el: 36, dist: 19, tall: (8.42 * px) / 1080, ...extra });

  // Tick by tick until there was no blink for eight ticks in a row and the lids have settled, so that no picture shows half shut lids by chance.
  // Nothing may tick between this and the picture: a figure started afresh blinks at the same moment every time.
  const openEyes = () => { for (let k = 0, still = 0; k < 240 && still < 8; k++) { ticks(1); const f = lab.me.shown?.life?.face; still = !f || (f.lid ?? -1) < 0 ? still + 1 : 0; } };

  // Eyes.
  const calm = () => { const f = lab.me.shown?.life?.face; if (f) (f.moods = 0); };
  const eyesView = (az, k = 1) => ({ at: 'eyeL', mid2: true, head: true, az, el: 2, tall: H() * (lab.me.who === 'zombie' ? 0.24 : 0.17) * k, eyes: true });
  const looks = { ahead: [[0, 0], {}], side: [[0.4, 0.02], {}], down: [[0, 0.3], { lookDown: 0.8 }] };
  for (const l of ['Day', 'Studio', 'Night']) add('eyes', `eyes-${l.toLowerCase()}`, async who => {
    await light(l); await settle(who); calm(); openEyes();
    open(`${who}: eyes, ${l}, eight directions x look ahead, side, down`, 8, 3, 240, 225);
    for (const [n, [look, shape]] of Object.entries(looks)) for (const az of [-80, -55, -30, -10, 10, 30, 55, 80]) {
      lab.me.qaForce = { look, shape };
      await shot(`${n} ${az}`, { ...eyesView(az), at: Math.abs(az) < 20 ? 'head' : az < 0 ? 'eyeR' : 'eyeL', lift: Math.abs(az) < 20 ? qaEye() : 0, tall: H() * (who === 'zombie' ? 0.24 : 0.17) * (Math.abs(az) < 20 ? 1.15 : 0.8) }, false);
    }
    await light('Day');
  });
  // From the head joint up to the eyes, as a share of the height.
  const qaEye = () => { const V = lab.eye.to.constructor, a = lab.me.model.bone('head').getWorldPosition(new V()), b = lab.me.model.bone('eyeL')?.getWorldPosition(new V()); return b ? (b.y - a.y) / H() : 0.06; };
  add('eyes', 'blink', async who => {
    await settle(who); calm();
    open(`${who}: blink in 5 steps, front and three-quarter`, 5, 2, 384, 360);
    for (const az of [0, 40]) for (const k of [0, 0.25, 0.5, 0.75, 1]) { lab.me.qaForce = { look: [0, 0], shape: { blinkL: k, blinkR: k } }; await shot(`${az} blink ${k}`, { at: 'head', head: true, az, el: 2, lift: qaEye(), tall: H() * (who === 'zombie' ? 0.32 : 0.2), eyes: true }, false); }
  });
  add('eyes', 'holes', async who => {
    await settle(who); calm();
    open(`${who}: red = the inside of a surface is seen`, 6, 3, 320, 300);
    const view = az => ({ az, el: 4 }), face = (az, el = 0) => ({ at: 'head', head: true, az, el, lift: 0.07, tall: H() * (who === 'zombie' ? 0.62 : 0.42) });
    for (const az of [0, 60, 120, 180, 240, 300]) qa.holes(`body ${az}`, view(az));
    for (const az of [0, 60, 120, 180, 240, 300]) qa.holes(`head ${az}`, face(az));
    qa.holes('head from below', face(0, -50)); qa.holes('head from above', face(180, 55));
    lab.me.qaForce = { look: [0, 0], shape: { blinkL: 1, blinkR: 1 } }; lab.frame(0); qa.holes('eyes shut: white = eyeball', { ...face(0), tall: H() * 0.25 }); qa.holes('eyes shut 45', { ...face(45), tall: H() * 0.25 });
    lab.me.qaForce = { look: [0, 0], shape: { open: 1.25, sneer: 1, browDown: 1 } }; qa.holes('mouth open', face(0)); qa.holes('mouth open below', face(20, -25));
  });

  // Faces: the shapes of life/face.ts `expressions`, so that they can be judged in builds without the function too.
  // Only for those old builds, and kept as it was then. Newer pages act by themselves; there anger narrows the eyes of grown-ups (939184f20).
  const faces = {
    neutral: [{}, 0],
    happy: [{ smile: 1.25, open: 0.25, browUp: 0.55 }, 0.22],
    curious: [{ browUp: 1.1, smile: 0.35 }, -0.22],
    determined: [{ browDown: 1.2, closed: 0.4, smile: -0.2, sneer: 0.25 }, 0.24],
    angry: [{ browDown: 1.3, sneer: 0.85, open: 0.3, smile: -0.5 }, -0.2],
    effort: [{ browDown: 1.25, sneer: 1.25, open: 0.15, smile: -0.3 }, 0.45],
    pain: [{ browDown: 1.2, sneer: 1, open: 0.55, smile: -0.7 }, 0.95],
    scared: [{ fear: 1.3, browUp: 0.8, open: 0.42, smile: -0.8 }, -0.35],
    surprised: [{ browUp: 1.35, open: 0.95, fear: 0.3 }, -0.35],
    sad: [{ fear: 0.9, smile: -0.9, closed: 0.3 }, 0.38],
    relieved: [{ open: 0.45, browUp: 1, smile: 1.05 }, 0.42],
    roar: [{ open: 1.3, sneer: 0.75, browDown: 1 }, -0.4],
    tired: [{ open: 0.4, fear: 0.45, smile: -0.7 }, 0.68],
  };
  const names = Object.keys(faces);
  for (const [k, list] of [names.slice(0, 7), names.slice(7)].entries()) add('faces', `faces-${k + 1}`, async who => {
    await settle(who); calm();
    open(`${who}: expressions, columns: half front, full front, full three-quarter, full other side`, list.length, 4, 274, 300);
    const V = [[0.5, 0], [1, 0], [1, 38], [1, -38]];
    for (const [s, az] of V) for (const n of list) {
      const [sh, lid] = faces[n], shape = Object.fromEntries(Object.entries(sh).map(([a, b]) => [a, b * s]));
      shape.blinkL = shape.blinkR = lid * s;
      // The page's own acting where it has it, else the same weights set by hand.
      if (lab.me.shown?.express) { lab.me.shown.express(n === 'neutral' ? undefined : n, s, Infinity); secs(1); openEyes(); } else lab.me.qaForce = { shape };
      await shot(`${n} ${s}`, { at: 'head', head: true, az, el: 1, lift: who === 'heroine' ? 0.06 : 0.07, tall: H() * (who === 'zombie' ? 0.56 : 0.34) }, false);
    }
  });
  add('faces', 'faces-page', async who => {
    await settle(who, foeOf(who));
    open(`${who}: the face as the page plays it, no forcing: idle, opponent, blow, fall`, 6, 3);
    const v = { at: 'head', head: true, az: 20, el: 2, lift: 0.06, tall: H() * (who === 'zombie' ? 0.62 : 0.42) };
    for (let k = 0; k < 6; k++) { secs(0.8); await shot(`idle ${((k + 1) * 0.8).toFixed(1)}`, v, false); }
    if (!qa.young(who)) await press('Shoulder'); if (!qa.young(who)) for (const t of [0.05, 0.1, 0.15, 0.25, 0.4, 0.8]) { secs(t); await shot('shot +' + t, v, false); }
    lab.mood.scared = 1; secs(0.6); await shot('fear', v, false); lab.mood.scared = 0; lab.mood.tired = 1; secs(1.2); await shot('tired', v, false); lab.mood.tired = 0;
    await press('Front'); for (const t of [0.1, 0.2, 0.3, 0.6]) { secs(t); await shot('push +' + t, v, false); }
  });

  // Anger while the eyes go as far down as they can (lids of the look and of the anger add up), and anger turning into fear and pain. The page acts by itself, only the goal of the eyes is given.
  add('faces', 'anger-lids', async who => {
    const v = (az = 0, el = 2) => ({ at: 'head', head: true, az, el, lift: 0.06, tall: H() * (who === 'zombie' ? 0.56 : 0.34) });
    const life = () => lab.me.shown?.life?.face, look = p => { const f = life(); if (p === undefined) delete f.seen; else f.seen = () => { f.goY = 0; f.goP = p; }; };
    if (!lab.me.shown?.express || !life()?.weight) throw Error('this build does not act by itself');
    const say = at => { const f = life(), [L, R, , down] = f.weight; qa.notes.push({ at, pitch: +f.pitch.toFixed(2), blinkL: +L.toFixed(2), blinkR: +R.toFixed(2), lookDown: +down.toFixed(2), sum: +(Math.max(L, R) + down).toFixed(2) }); };
    open(`${who}: eyes far down, calm and angry at strength 0.5, 1, 1.5 (front, 38 degrees, from below); then anger to fear and anger to pain, every 1/30 s`, 12, 3, 230, 250);
    for (const k of [0, 0.5, 1, 1.5]) {
      await settle(who); look(0.42); lab.me.shown.express(k ? 'angry' : undefined, k, Infinity); secs(1); openEyes(); const name = k ? `angry ${k}` : 'calm'; say(name);
      if (life().pitch < 0.3) throw Error(`${name}: the eyes do not look down (${life().pitch})`);
      for (const [n, az, el] of [['front', 0, 2], ['38', 38, 2], ['below', 0, -25]]) await shot(`${name} ${n}`, v(az, el), false);
    }
    for (const to of ['scared', 'pain']) {
      await settle(who); look(0); lab.me.shown.express('angry', 1, Infinity); secs(1); openEyes(); await shot('angry', v(), false); lab.me.shown.express(to, 1, Infinity);
      for (let k = 1; k < 12; k++) { ticks(2); say(`${to} ${k}`); await shot(`${to} +${(k / 30).toFixed(2)}`, v(), false); }
    }
    look();
  });

  // The page's own Face buttons, as a player sees them: close, whole body, and from the game camera.
  add('faces', 'faces-buttons', async who => {
    const list = ['Calm', 'Happy', 'Afraid', 'Angry', 'Pain', 'Sad', 'Tired'];
    open(`${who}: the Face buttons, 1.3 s or more after the press, between two blinks: front, three-quarter, whole body, game camera x2.5`, list.length, 4, 300, 300);
    const close = { at: 'head', head: true, el: 1, lift: who === 'heroine' ? 0.06 : 0.07, tall: H() * 0.34 };
    for (const v of [{ ...close, az: 0 }, { ...close, az: 40 }, { az: 25, el: 5 }, game(120)]) for (const n of list) { await qa.who(who); await press(n, 'Face'); secs(1.2); openEyes(); await shot(n, v, false); }
    await press('Calm', 'Face');
  });

  // Chosen again and again, as a visitor does: the pupils must come back to the size they had.
  add('eyes', 'pupils-stay', async who => {
    const size = () => { let v = 0; lab.me.model.root.traverse(o => { for (const m of [o.material].flat()) v ||= m?.userData?.pupilSize?.value ?? 0; }); return +v.toFixed(3); };
    const other = who === 'zombie' ? 'resident' : 'zombie', sizes = [];
    open(`${who}: chosen eight times, Pain once each time, then calm again: size of the pupil`, 8, 1, 240, 220);
    for (let k = 0; k < 8; k++) {
      await qa.who(who); calm(); secs(1); openEyes(); sizes.push(size());
      await shot(`${k + 1}: ${sizes[k]}`, { at: 'head', head: true, az: 0, el: 1, lift: 0.06, tall: H() * (who === 'zombie' ? 0.4 : 0.26) }, false);
      await press('Pain', 'Face'); secs(0.8); await press('Calm', 'Face'); await qa.who(other);
    }
    qa.notes.push({ at: 'pupils after eight choices', first: sizes[0], last: sizes[7], sizes });
  });

  // Look: beside the painting.
  add('look', 'turn', async who => {
    for (const l of ['Day']) {
      await light(l); await settle(who); calm(); openEyes();
      open(`${who}: standing, front, three-quarter, side, back`, 4, 2, 480, 450);
      for (const az of [0, 35, 90, 180]) await shot(`day ${az}`, { az, el: 4, tall: H() * 1.12 });
      await light('Studio'); secs(0.2); openEyes(); for (const az of [0, 35, 90, 180]) await shot(`studio ${az}`, { az, el: 4, tall: H() * 1.12 }, false);
      await light('Day');
    }
  });
  add('look', 'portrait', async who => {
    await settle(who); calm(); openEyes();
    open(`${who}: portrait`, 3, 2, 640, 600);
    const v = { at: 'head', head: true, el: 2, lift: 0.05, tall: H() * (who === 'zombie' ? 0.62 : 0.4) };
    lab.me.qaForce = undefined;
    for (const az of [0, 40, 90, 180]) await shot(`day ${az}`, { ...v, az }, false);
    await light('Studio'); secs(0.1); openEyes(); await shot('studio 40', { ...v, az: 40 }, false); await light('Night'); secs(0.1); openEyes(); await shot('night 40', { ...v, az: 40 }, false); await light('Day');
  });
  add('look', 'details', async who => {
    await settle(who); calm();
    open(`${who}: details`, 4, 2, 480, 450);
    const t = H() * 0.26;
    await shot('left hand', { at: 'handL', az: 60, el: 5, lift: -0.04, tall: t }, false); await shot('left hand, inside', { at: 'handL', az: -30, el: 0, lift: -0.04, tall: t }, false); await shot('right hand', { at: 'handR', az: -20, el: 10, lift: -0.04, tall: t }, false);
    await shot('chest', { at: 'chest', az: 15, el: 5, tall: H() * 0.4 }, false); await shot('waist', { at: 'hip', az: -25, el: 5, tall: H() * 0.36 }, false); await shot('feet', { at: 'footL', az: 30, el: 18, tall: t }, false); await shot('feet back', { at: 'footR', az: 200, el: 12, tall: t }, false); await shot('neck back', { at: 'neck', az: 200, el: 15, tall: H() * 0.36 }, false);
  });
  add('look', 'hair', async who => {
    await settle(who); calm(); openEyes();
    open(`${who}: hair from all sides, the lit and the dark side, from above, and at the size of the game`, 4, 2, 480, 450);
    const v = { at: 'head', head: true, lift: 0.06, tall: H() * (who === 'zombie' ? 0.52 : 0.36) };
    for (const [n, az, el] of [['front', 0, 2], ['left', 90, 2], ['right', -90, 2], ['back', 180, 2], ['back left', 140, 12], ['back right', -140, 12], ['above', 25, 55]]) await shot(n, { ...v, az, el }, false);
    await shot('game x3', { ...game(100), at: 'head' }, false);
  });

  // Body.
  add('body', 'idle', async who => {
    await qa.who(who); open(`${who}: standing 20 s, a picture each second, front three-quarter`, 7, 3, 274, 300);
    for (let k = 0; k <= 20; k++) { secs(k ? 1 : 0.1); await shot(`${k} s`, { az: 25, el: 6, tall: H() * 1.25 }); }
  });
  add('body', 'idle-views', async who => {
    await settle(who); lab.me.qaForce = undefined; open(`${who}: standing from game camera (x3), eyes, behind, very close; day and night`, 6, 2);
    for (const l of ['Day', 'Night']) { await light(l); secs(0.5); openEyes(); await shot('game 1:1', game()); await shot('game x2.5', game(120)); await shot('eye level 2 m', { az: 0, el: 0, dist: 2, tall: 1.6, lift: 0.25 }, false); await shot('behind', { az: 180, el: 12, dist: 2.6, tall: 1.9, lift: 0.12 }, false); await shot('very close', { at: 'chest', az: 15, el: 0, dist: 0.9, tall: 0.75, lift: 0.1 }, false); await shot('over the shoulder', { at: 'chest', az: 155, el: 14, dist: 1.1, tall: 1, lift: 0.1 }, false); }
    await light('Day');
  });
  const steps = async (n, dt, view) => { for (let k = 0; k < n; k++) { secs(dt); await shot(`+${(k * dt).toFixed(2)}`, view); } };
  const go = (dx, dz, run) => { const i = lab.me.figure.intent; lab.me.puppet.goal = { x: i.x + dx, z: i.z + dz, run }; };
  add('body', 'walk-run', async who => {
    await qa.who(who, undefined, { z: -28, x: -8 }); open(`${who}: walk from the side and front, run from the side and front`, 12, 4, 200, 230);
    for (const run of [false, true]) { const p = lab.me.puppet.pace[run ? 'run' : 'walk'], cycle = (run ? 0.62 : 1.1) * Math.sqrt(H() / 1.44); lab.me.puppet.goal = { x: -8, z: 30, run }; secs(1.4); void p; for (const az of [90, 20]) { lab.me.puppet.goal = { x: -8, z: 40, run }; await steps(12, cycle / 11, { az, from: 0, el: 5, tall: H() * 1.3 }); } }
  });
  // Cloth over the legs, close, one whole step at 20 pictures a second. The knee must stay under the robe.
  add('body', 'legs-close', async who => {
    if (who !== 'zombie') return false;
    await qa.who(who, undefined, { z: -9, x: -8 }); open(`${who}: legs close from the front, walk (24), run (12)`, 12, 3, 200, 200);
    for (const run of [false, true]) { lab.me.puppet.goal = { x: -8, z: 60, run }; secs(1.4); for (let k = 0; k < (run ? 12 : 24); k++) { secs(0.05); await shot(`${run ? 'run' : 'walk'} ${(k * 0.05).toFixed(2)}`, { az: 20, from: 0, el: 5, tall: H() * 1.15 }); } }
  });
  add('body', 'start-stop-turn', async who => {
    await qa.who(who, undefined, { x: -8, z: -9 }); secs(0.3); open(`${who}: start running and stop (12), sharp turn while running (12), turn round on the spot (12)`, 12, 3, 200, 230);
    go(0, 4.2, true); for (let k = 0; k < 12; k++) { secs(0.16); await shot(`+${(k * 0.16).toFixed(2)}`, { az: 90, from: 0, el: 5, tall: H() * 1.3 }); }
    lab.me.puppet.goal = { x: -8, z: 8, run: true }; secs(1); lab.me.puppet.goal = { x: -15, z: lab.me.figure.intent.z, run: true }; for (let k = 0; k < 12; k++) { secs(0.09); await shot(`+${(k * 0.09).toFixed(2)}`, { abs: -0.6, el: 12, tall: H() * 1.35 }); }
    lab.me.puppet.goal = undefined; secs(1.5); const y = lab.me.figure.intent.yaw; go(-Math.sin(y) * 2.5, -Math.cos(y) * 2.5, false); for (let k = 0; k < 12; k++) { secs(0.13); await shot(`+${(k * 0.13).toFixed(2)}`, { abs: y + 0.5, el: 8, tall: H() * 1.3 }); }
  });
  add('body', 'stairs-kerb', async who => {
    // The page's stairs rise along +x from 4.04, the kerb is a low box at z -3.4.
    await qa.who(who, undefined, { x: 1.6, z: -0.5, yaw: Math.PI / 2 }); secs(0.3); open(`${who}: up the stairs (12), down (12), over the kerb (12)`, 12, 3, 200, 230);
    lab.me.puppet.goal = { x: 5.5, z: -0.5, run: false }; for (let k = 0; k < 12; k++) { secs(0.27); await shot(`+${(k * 0.27).toFixed(2)}`, { abs: 0, el: 6, tall: H() * 1.3 }); }
    secs(1.2); lab.me.puppet.goal = { x: 1, z: -0.5, run: false }; for (let k = 0; k < 12; k++) { secs(0.27); await shot(`+${(k * 0.27).toFixed(2)}`, { abs: 0, el: 6, tall: H() * 1.3 }); }
    await qa.who(who, undefined, { x: 0, z: -1.2, yaw: Math.PI }); lab.me.puppet.goal = { x: 0, z: -6.5, run: false }; for (let k = 0; k < 12; k++) { secs(0.27); await shot(`+${(k * 0.27).toFixed(2)}`, { abs: Math.PI / 2, el: 6, tall: H() * 1.3 }); }
  });
  add('body', 'moods', async who => {
    open(`${who}: afraid standing (6), walking (6), running (6); tired standing, walking, running`, 9, 4, 220, 240);
    for (const mood of ['scared', 'tired']) {
      await qa.who(who, undefined, { x: -8, z: -9 }); lab.mood[mood] = 1; secs(1);
      for (let k = 0; k < 6; k++) { secs(0.7); await shot(`${mood} ${k}`, { az: 25, from: 0, el: 5 }); }
      lab.me.puppet.goal = { x: -8, z: 40, run: false }; secs(1); for (let k = 0; k < 6; k++) { secs(0.18); await shot(`${mood} walk`, { az: 60, from: 0, el: 5 }); }
      lab.me.puppet.goal = { x: -8, z: 40, run: true }; secs(1); for (let k = 0; k < 6; k++) { secs(0.1); await shot(`${mood} run`, { az: 60, from: 0, el: 5 }); }
    }
    lab.mood.tired = lab.mood.scared = 0;
  });

  // Actions: 12 pictures each. Two per sheet.
  const acts = { Forehand: 0.075, Backhand: 0.075, Overhead: 0.085, Shoot: 0.05, Shove: 0.075, Throw: 0.08, Claw: 0.09, Bite: 0.09, Slam: 0.16, Roar: 0.17 };
  const list = Object.keys(acts);
  for (const foe of [false, true]) for (let k = 0; k < list.length; k += 2) add('actions', `${foe ? 'fight' : 'act'}-${list[k]}-${list[k + 1]}`.toLowerCase(), async who => {
    open(`${who}: ${list[k]}, ${list[k + 1]}${foe ? ' against ' + foeOf(who) : ''}, 12 pictures each`, 6, 4);
    for (const n of [list[k], list[k + 1]]) {
      await qa.who(who, foe ? foeOf(who) : undefined, { gap: who === 'alpha' ? 1.7 : 1.15 });
      if (/hand|Over/.test(n)) { await press('Bat'); } if (n === 'Shoot') { await press('Pistol'); await press('Shoot'); }
      secs(0.7);
      const big = Math.max(H(), lab.foe?.skeleton.height ?? 0), view = foe ? { mid: true, az: 80, from: 0, el: 7, tall: big * 1.5, lift: 0.05 } : { az: 50, from: 0, el: 6, tall: H() * 1.55, lift: 0.08 };
      qa.stat = { ...qa.stat, kick: 0, turn: 0, slide: 0, stop: 0 };
      await press(n);
      for (let q = 0; q < 12; q++) { await shot(`${n} ${(q * acts[n]).toFixed(2)}`, view); secs(acts[n]); }
    }
  });
  add('actions', 'actions-game', async who => {
    open(`${who}: every action from the game camera, twice real pixels, 6 moments`, 6, 10, 200, 160);
    for (const n of list) {
      await qa.who(who, foeOf(who), { gap: who === 'alpha' ? 1.7 : 1.15, yaw: 0.4 }); if (/hand|Over/.test(n)) await press('Bat'); if (n === 'Shoot') { await press('Pistol'); await press('Shoot'); } secs(0.7);
      await press(n); for (let q = 0; q < 6; q++) { await shot(`${n} ${(q * acts[n] * 2).toFixed(2)}`, game(300, { mid: true }), false); secs(acts[n] * 2); }
    }
  });

  // Pushes and hits.
  for (const side of ['Front', 'Back', 'Left', 'Right']) add('hits', `push-${side.toLowerCase()}`, async who => {
    open(`${who}: push from ${side}, strength 0.5, 1.1, 2.5; 12 pictures each`, 12, 3, 200, 230);
    for (const p of [0.5, 1.1, 2.5]) { await settle(who, undefined, OPEN); lab.mood.push = p; await press(side); for (let k = 0; k < 12; k++) { const dt = p > 2 ? 0.13 : 0.1; secs(dt); await shot(`${p} +${(k * dt + dt).toFixed(2)}`, { ...(p > 2 ? { at: 'hip' } : { at: [OPEN.x, OPEN.z] }), az: /Left|Right/.test(side) ? 0 : 90, from: 0, el: 8, tall: H() * (p > 2 ? 1.9 : 1.4) }); } }
  });
  add('hits', 'shots', async who => {
    open(`${who}: shot in shoulder, belly, leg, head; 12 pictures each`, 12, 4, 200, 230);
    for (const n of ['Shoulder', 'Belly', 'Leg', 'Head']) { await settle(who); await press(n, 'Shots and falls'); for (let k = 0; k < 12; k++) { secs(k < 6 ? 0.07 : 0.2); await shot(`${n} ${k}`, { az: 55, from: 0, el: 8, tall: H() * 1.4 }); } }
  });
  add('hits', 'blast-die-fall-rise', async who => {
    open(`${who}: blast (12), die (12), fall and get up (24)`, 12, 4, 200, 230);
    await settle(who, undefined, OPEN); await press('Blast'); for (let k = 0; k < 12; k++) { secs(0.14); await shot(`blast ${k}`, { at: 'hip', az: 70, from: 0, el: 10, tall: H() * 2 }); }
    await settle(who, undefined, OPEN); await press('Die'); for (let k = 0; k < 12; k++) { secs(0.14); await shot(`die ${k}`, { at: 'hip', az: 70, from: 0, el: 10, tall: H() * 1.8 }); }
    await settle(who, undefined, OPEN); await press('Fall'); for (let k = 0; k < 24; k++) { secs(0.2); await shot(`fall ${(k * 0.2 + 0.2).toFixed(1)}`, { az: 60, from: 0, el: 10, tall: H() * 1.4 }); }
  });
  // The hair on the back of the head while she starts, runs and stops, turns, and falls on her belly.
  add('look', 'tail-close', async who => {
    open(`${who}: head from the side: start to run and stop (16, every 0.08 s), turn round (8), pushed onto the belly (8, every 0.2 s)`, 8, 4, 300, 260);
    const near = { at: 'head', az: 90, el: 6, tall: H() * 0.72 };
    await settle(who, undefined, OPEN); const i = lab.me.figure.intent; lab.me.puppet.goal = { x: i.x, z: i.z + 30, run: true }; for (let k = 0; k < 16; k++) { if (k === 9) lab.me.puppet.goal = undefined; secs(0.08); await shot(`${k < 9 ? 'start' : 'stop'} ${(((k < 9 ? k : k - 9) + 1) * 0.08).toFixed(2)}`, near, false); }
    await settle(who, undefined, OPEN); lab.me.puppet.goal = { x: OPEN.x, z: OPEN.z - 30, run: false }; for (let k = 0; k < 8; k++) { secs(0.12); await shot(`turn ${((k + 1) * 0.12).toFixed(2)}`, near, false); }
    await settle(who, undefined, OPEN); lab.mood.push = 2.5; await press('Back'); for (let k = 0; k < 8; k++) { secs(0.2); await shot(`belly ${((k + 1) * 0.2).toFixed(1)}`, near, false); }
  });
  // The hard fall onto the belly, the tail seen from behind, from the front and from above: locks through neck, chest or bag?
  add('look', 'tail-belly', async who => {
    open(`${who}: pushed hard onto the belly, 0.3 to 2.4 s; from behind, from the front, from above`, 8, 3, 300, 260);
    for (const [name, view] of [['behind', { az: 150, el: 25 }], ['front', { az: 20, el: 15 }], ['above', { az: 90, el: 75 }]]) { await settle(who, undefined, OPEN); lab.mood.push = 3; await press('Back'); for (let k = 0; k < 8; k++) { secs(0.3); await shot(`${name} ${((k + 1) * 0.3).toFixed(1)}`, { at: 'head', from: 0, tall: H() * 0.7, ...view }, false); } }
  });
  // Getting up slowly, from four sides: robe, sash, bag and hair on the way up.
  add('hits', 'rise-close', async who => {
    open(`${who}: getting up after a fall, 1.9 to 3.3 s after the button, from the front, left behind, right behind, and the game's camera x2`, 8, 4, 300, 260);
    for (const [name, view] of [['front', { az: 0 }], ['left behind', { az: 130 }], ['right behind', { az: -130 }], ['game x2', undefined]]) {
      await settle(who, undefined, OPEN); await press('Fall'); secs(1.7); for (let k = 0; k < 8; k++) { secs(0.2); await shot(`${name} ${(1.9 + k * 0.2).toFixed(1)}`, view ? { at: 'hip', from: 0, el: 12, tall: H() * 1.25, ...view } : game(130, { at: 'hip' }), false); }
    }
  });
  // The forearm while the hand carries the weight: around the tick in which its twist joint turns furthest (found in a first run), tick by tick from two sides.
  add('hits', 'forearm-flip', async who => {
    open(`${who}: forearm while getting up, 4 ticks before to 3 after its largest twist in one tick; pushed from the front, left, back; from two sides`, 8, 6, 280, 250);
    const names = lab.me.figure.s.joints, idx = ['L', 'R'].map(c => names.indexOf('foreArmTwist' + c));
    for (const side of ['Front', 'Left', 'Back']) {
      const go = async () => { await settle(who, undefined, OPEN); lab.mood.push = 2.4; await press(side); };
      await go(); const f = lab.me.figure, was = []; let best = [0, 0, 0], rise = 0;
      for (let k = 1; k < 480; k++) { ticks(1); if (f.mode === 'rise') rise ||= k; idx.forEach((j, n) => { const q = Array.from(f.skin.local.slice(j * 4, j * 4 + 4)); if (was[n] && rise) { const a = 2 * Math.acos(Math.min(1, Math.abs(q.reduce((r, v, c) => r + v * was[n][c], 0)))) * 57.3; if (a > best[0]) best = [a, k, n]; } was[n] = q; }); }
      const [deg, tick, n] = best; qa.notes.push({ at: side, degrees: +deg.toFixed(0), arm: 'LR'[n], after: +((tick - rise) / 60).toFixed(2) });
      for (const az of [n ? -70 : 70, n ? -160 : 160]) { await go(); ticks(tick - 5); for (let k = -4; k < 4; k++) { ticks(1); await shot(`${side} ${'LR'[n]} ${k < 0 ? k : '+' + k}${k ? '' : ` ${deg.toFixed(0)} deg`}`, { at: 'foreArmTwist' + 'LR'[n], az, from: 0, el: 20, tall: H() * 0.42 }, false); } }
    }
  });
  add('hits', 'fall-wall-stairs', async who => {
    open(`${who}: thrown against the wall (12), falls on the stairs (12)`, 12, 2, 200, 230);
    await settle(who, undefined, { x: -2.7, z: 0.3, yaw: 1.4 }); lab.mood.push = 2.6; await press('Front'); for (let k = 0; k < 12; k++) { secs(0.2); await shot(`wall ${k}`, { at: 'hip', abs: 0.75, el: 18, tall: H() * 1.8 }); }
    await qa.who(who, undefined, { x: 2, z: -0.5, yaw: Math.PI / 2 }); lab.me.puppet.goal = { x: 5, z: -0.5, run: false }; secs(3); lab.mood.push = 2.4; await press('Front'); for (let k = 0; k < 12; k++) { secs(0.22); await shot(`stairs ${k}`, { at: 'hip', abs: 0.1, el: 24, tall: H() * 1.8 }); }
  });
  // Getting up after a shove to each side, seen from both sides, 0.8 to 2.35 s after he starts: a hand must neither jump nor go through thigh, shin, boot or ground. Small cells hid a fist in a boot once.
  for (const [name, sides] of [['rise-ticks', ['Front', 'Back']], ['rise-ticks-2', ['Left', 'Right']]]) add('hits', name, async who => {
    open(`${who}: getting up after a push from ${sides.join(', then ')}, every 0.05 s from 0.8 s after he starts; first four rows of each from the left, then from the right`, 8, 16, 300, 260);
    for (const side of sides) for (const az of [80, -80]) {
      await settle(who, undefined, OPEN); lab.mood.push = 2.4; await press(side); const f = lab.me.figure; let n = 0; while (f.mode !== 'rise') { ticks(1); if (++n > 900) throw Error(who + ' does not get up after ' + side); }
      ticks(45); for (let k = 0; k < 32; k++) { ticks(3); await shot(`${side} ${(0.8 + k * 0.05).toFixed(2)}`, { at: 'hip', az, from: 0, el: 10, tall: H() * 0.95 }, false); }
    }
  });
  // Lying and sitting on the platform and on the flat ground, seen level with the surface: is there air under him?
  add('hits', 'lie-level', async who => {
    open(`${who}: pushed over on top of the stairs (upper row) and on the flat ground (lower row), seen level with the surface`, 8, 2, 300, 200);
    for (const at of [{ x: 2, z: -0.5, yaw: Math.PI / 2 }, { x: -8, z: -9, yaw: Math.PI / 2 }]) {
      await qa.who(who, undefined, at); lab.me.puppet.goal = { x: at.x + 3, z: at.z, run: false }; secs(3); lab.mood.push = 2.4; await press('Front');
      for (let k = 0; k < 8; k++) { secs(k ? 0.33 : 0.6); await shot(`${at.x > 0 ? 'platform' : 'flat'} ${(0.6 + k * 0.33).toFixed(2)}`, { at: 'hip', abs: 0, el: 1.5, tall: H() * 0.9 }, false); }
    }
  });
  add('hits', 'corpse', async who => {
    open(`${who}: how it lies after dying, four falls, seen from the game camera, close and very close`, 6, 4);
    for (const [n, x, z] of [['back', 0, -1], ['front', 0, 1], ['left', 1, 0], ['right', -1, 0]]) { await settle(who, undefined, OPEN); lab.me.figure.die(x, z); secs(3.5); await shot(`${n} game x2`, game(150 * Math.max(1, H() / 1.45), { at: 'hip' })); await shot('30', { at: 'hip', az: 30, from: 0, el: 25, tall: H() * 1.35 }, false); await shot('150', { at: 'hip', az: 150, from: 0, el: 25, tall: H() * 1.35 }, false); await shot('270', { at: 'hip', az: 270, from: 0, el: 25, tall: H() * 1.35 }, false); await shot('level', { at: 'hip', az: 90, from: 0, el: 8, tall: H() * 1.1 }, false); await shot('face', { at: 'head', az: 60, from: 0, el: 40, tall: H() * 0.45 }, false); }
  });
  // The dead relax about one second after death: brow, mouth and jaw let go, the lids stay shut from every side.
  add('hits', 'dead-face', async who => {
    const times = [0.1, 0.3, 0.5, 0.7, 0.9, 1.1, 1.3, 1.6, 2, 3, 5, 8];
    open(`${who}: the face after death, seconds; falls back, front, side; then the last one from other sides`, 12, 4, 200, 220);
    const v = az => ({ at: 'head', head: true, az, el: 4, lift: 0.05, tall: H() * (who === 'zombie' ? 0.56 : 0.36) });
    for (const [n, x, z] of [['back', 0, -1], ['front', 0, 1], ['side', 1, 0]]) { await settle(who); lab.me.figure.die(x, z); let t = 0; for (const to of times) { secs(to - t); t = to; await shot(`${n} ${to}`, { ...v(n === 'side' ? 35 : 15), el: n === 'back' && to > 0.4 ? 60 : 4 }, false); } }
    for (let k = 0; k < 12; k++) await shot(`side ${-75 + k * 13.6 | 0}`, { ...v(-75 + k * 13.6), el: k % 2 ? 25 : -5 }, false);
  });
  add('hits', 'drag', async who => {
    open(`${who}: dragged by hand, foot, head (up and away), then let go; 12 pictures each`, 12, 3, 200, 230);
    for (const [n, b] of [['hand', 6], ['foot', 12], ['head', 3]]) {
      await settle(who); const p = lab.me.puppet, X = lab.me.figure.body.X, at = [X[b * 3], X[b * 3 + 1], X[b * 3 + 2]]; p.grab(b, [0, 0, 0], at);
      for (let k = 0; k < 12; k++) { if (k < 8) { const s = Math.min(1, (k + 1) / 6); p.hand[0] = at[0] + 0.9 * s * H(); p.hand[1] = at[1] + 0.55 * s * H() * (b === 3 ? 0.4 : 1); p.hand[2] = at[2] + 0.2; } if (k === 8) p.release(); secs(0.18); await shot(`${n}${k >= 8 ? ' let go' : ''} ${k}`, { at: [0.4, 0], az: 0, from: 0, el: 8, tall: H() * 2 }); }
    }
  });

  // Cuts. The page's four buttons take off left arm, right forearm, left shin, head.
  const bone = { armL: 'armL', foreArmR: 'foreArmR', shinL: 'shinL', head: 'neck', legR: 'legR', armR: 'armR', foreArmL: 'foreArmL', shinR: 'shinR', legL: 'legL' };
  for (const [k, group] of [['armL', 'foreArmR', 'shinL', 'head'], ['armR', 'foreArmL', 'shinR', 'legL']].entries()) add('cuts', `cut-close-${k + 1}`, async who => {
    open(`${who}: the wound, just cut (0.1 s) and 1.5 s later`, 6, 4);
    for (const l of group) {
      await settle(who); lab.lose(l); secs(0.1); const t = H() * 0.32, side = /L$/.test(l) ? 1 : -1, head = l === 'head';
      await shot(`${l} 0.1 s`, { at: bone[l], az: head ? 0 : 70 * side, el: head ? 35 : 5, tall: t }, false); await shot('front', { at: bone[l], az: 10 * side, el: 5, tall: t }, false); await shot('whole', { az: 30 * side, el: 6 }, false); qa.holes('inside?', { at: bone[l], az: 70 * side, el: head ? 35 : 5, tall: t });
      secs(1.4); await shot('1.5 s', { at: bone[l], az: 70 * side, from: 0, el: head ? 25 : 10, tall: t * 1.4 }); await shot('the ground, 1.5 s', { az: 40 * side, from: 0, el: 35, tall: H() * 2 }, false);
    }
  });
  add('cuts', 'cut-fly', async who => {
    open(`${who}: left arm, left leg, head come off: every 0.1 s, then where the part lies`, 10, 3, 230, 240);
    for (const l of ['armL', 'legL', 'head']) { await settle(who); lab.lose(l); for (let k = 0; k < 8; k++) { secs(0.1); await shot(`${l} ${((k + 1) / 10).toFixed(1)}`, { at: [0, 0], az: 25, from: 0, el: 12, tall: H() * 1.9 }, false); } secs(2); await shot('3 s', { at: [0, 0, 0.3], az: 25, from: 0, el: 40, tall: H() * 2.4 }, false); await shot('game camera x2.5', game(150), false); }
  });
  add('cuts', 'cut-move', async who => {
    open(`${who}: without left arm: walk, push; both arms: walk, strike; without a shin: fall, then crawl every 0.12 s; without head`, 12, 8, 200, 230);
    const V = { az: 50, from: 0, el: 8, tall: H() * 1.45 };
    await qa.who(who, undefined, { x: -8, z: -8 }); lab.lose('armL'); lab.me.puppet.goal = { x: -8, z: 20, run: false }; for (let k = 0; k < 8; k++) { secs(0.2); await shot(`arm off, walk ${k}`, V); } lab.me.puppet.goal = undefined; await press('Front'); for (let k = 0; k < 4; k++) { secs(0.15); await shot(`push ${k}`, V); }
    await qa.who(who, undefined, { x: -8, z: -13 }); lab.lose('armL'); lab.lose('foreArmR'); lab.me.puppet.goal = { x: -8, z: 20, run: true }; for (let k = 0; k < 6; k++) { secs(0.2); await shot(`both off, run ${k}`, V); } lab.me.puppet.goal = undefined; secs(0.6); await press('Shove'); for (let k = 0; k < 6; k++) { secs(0.12); await shot(`shove ${k}`, V); }
    await qa.who(who, undefined, { x: -8, z: -8 }); lab.lose('shinL'); for (let k = 0; k < 10; k++) { secs(0.16); await shot(`shin off ${k}`, V); } secs(1); lab.me.puppet.goal = { x: -8, z: 20, run: false }; qa.skip(); qa.skip(); for (let k = 0; k < 48; k++) { secs(0.12); await shot(`crawl ${((k + 1) * 0.12).toFixed(2)}`, { ...V, at: 'hip', tall: H() * 1.25 }); }
    await qa.who(who, undefined, { x: -8, z: -8 }); lab.lose('head'); for (let k = 0; k < 12; k++) { secs(0.14); await shot(`head off ${k}`, V); }
  });

  // From the side at the height of the ground: does the hand bear him and stay where it is, does the leg push, does the body lie on the ground?
  add('cuts', 'crawl-low', async who => {
    open(`${who}: crawling, from the side at the height of the ground; without left shin, without left leg, without left leg and right hand; every 0.2 s`, 8, 6, 300, 170);
    const V = lab.eye.to.constructor;
    for (const [name, limbs] of [['shin', ['shinL']], ['leg', ['legL']], ['leg and hand', ['legL', 'foreArmR']]]) {
      await qa.who(who, undefined, { x: -8, z: -8 }); for (const l of limbs) lab.lose(l); secs(2.8);
      // Straight on the way his head points, so that he need not turn; three seconds to get going, then 16 pictures. Every tick the hands are followed.
      lab.frame(0); const a = lab.me.model.bone('hip').getWorldPosition(new V()), b = lab.me.model.bone('head').getWorldPosition(new V()), i = lab.me.figure.intent, way = Math.atan2(b.x - a.x, b.z - a.z);
      lab.me.puppet.goal = { x: i.x + Math.sin(way) * 30, z: i.z + Math.cos(way) * 30, run: false }; secs(3);
      const side = { at: 'hip', abs: way + Math.PI / 2, el: 4, tall: H() * 1.12, lift: 0.1 };
      const hands = ['handL', 'handR'].filter(h => !(h === 'handR' && limbs.includes('foreArmR'))), at = n => lab.me.model.bone(n).getWorldPosition(new V()), from = [i.x, i.z], low = Object.fromEntries(hands.map(h => [h, 9])), track = [], gaps = [];
      for (let k = 0; k < 16; k++) { for (let t = 0; t < 12; t++) { ticks(1); lab.frame(0); const p = hands.map(h => { const q = at(h); return [h, q.x + lab.eye.to.x, q.y, q.z + lab.eye.to.z]; }); for (const [h, , y] of p) low[h] = Math.min(low[h], y); track.push(p); } await shot(`${name} ${((k + 1) * 0.2).toFixed(1)}`, side, false); gaps.push(qa.gaps(lab.me)); }
      // A hand within 2 cm of its lowest height bears; one tick with a bearing hand that hardly moves (under 5 cm/s) counts as held.
      let bears = 0, held = 0, slid = 0;
      for (let t = 1; t < track.length; t++) { const on = track[t].map((p, i) => [p, track[t - 1][i]]).filter(([p, q]) => p[2] < low[p[0]] + 0.02 && q[2] < low[p[0]] + 0.02).map(([p, q]) => Math.hypot(p[1] - q[1], p[3] - q[3]) * 60); if (on.length) { bears++; const v = Math.min(...on); v < 0.05 ? held++ : (slid += v / 60); } }
      qa.notes.push({ at: 'crawl ' + name, metres: +Math.hypot(i.x - from[0], i.z - from[1]).toFixed(2), mode: lab.me.figure.mode, bearsPercent: Math.round((bears / track.length) * 100), heldPercent: Math.round((held / track.length) * 100), slidCm: Math.round(slid * 100),
        // mm above the ground: the lower hand in each picture, and the lowest part of the whole figure
        lowerHand: gaps.map(x => Math.min(...hands.map(h => x[h] ?? 999))), lowest: gaps.map(x => Object.entries(x).sort((a, b) => a[1] - b[1])[0].join(' ')) });
    }
  });

  // Can the face be read while he crawls? From the game's camera, coming towards it and going across, and close up, at two moments 0.5 s apart.
  add('cuts', 'crawl-face', async who => {
    open(`${who}: crawling straight on; the game's camera towards it and across (real size), the same x2.5, close from the front and three-quarter; two moments`, 8, 4, 300, 260);
    const V = lab.eye.to.constructor;
    for (const [name, limbs] of [['shin', ['shinL']], ['other leg', ['legR']], ['both shins', ['shinL', 'shinR']], ['leg and hand', ['legL', 'foreArmR']]]) {
      await qa.who(who, undefined, OPEN); for (const l of limbs) lab.lose(l); secs(2.8);
      lab.frame(0); const a = lab.me.model.bone('hip').getWorldPosition(new V()), b = lab.me.model.bone('head').getWorldPosition(new V()), i = lab.me.figure.intent, way = Math.atan2(b.x - a.x, b.z - a.z);
      lab.me.puppet.goal = { x: i.x + Math.sin(way) * 30, z: i.z + Math.cos(way) * 30, run: false }; secs(3.5);
      const views = { 'game, towards': game(260, { at: 'hip', abs: way }), 'game, across': game(260, { at: 'hip', abs: way + Math.PI / 2 }), 'towards x2.5': game(104, { at: 'head', abs: way }), 'across x2.5': game(104, { at: 'head', abs: way + Math.PI / 2 }), front: { at: 'head', abs: way, el: 4, tall: H() * 0.75 }, 'three-quarter': { at: 'head', abs: way + 0.7, el: 4, tall: H() * 0.75 } };
      for (const n of Object.keys(views)) await shot(`${name}: ${n}`, views[n], false);
      secs(0.5); for (const n of ['front', 'three-quarter']) await shot(`${name}: ${n}, 0.5 s later`, views[n], false);
    }
  });

  // Down onto the ground after a cut and round to crawl; then over the kerb and up the stairs. Notes: the fastest rise of the hip in one tick, and of its height within 0.1 s.
  add('cuts', 'crawl-up', async who => {
    open(`${who}: without left shin: falls and rolls over to crawl, every 0.2 s (24); crawls over the kerb (12), up the stairs (12)`, 12, 4, 200, 200);
    const hip = () => { const f = lab.me.figure; return f.skin.place[f.s.joints.indexOf('hip')]; };
    const watched = async (label, n, gap, view, before) => { const ys = []; for (let k = 0; k < n; k++) { before?.(k); for (let i = 0; i < Math.round(gap * 60); i++) { ticks(1); ys.push(hip()[1]); } await shot(`${label} ${((k + 1) * gap).toFixed(1)}`, view, false); } const up = d => Math.round(Math.max(...ys.slice(d).map((y, i) => y - ys[i])) * 1000); qa.notes.push({ at: label, riseInOneTickMm: up(1), riseIn100msMm: up(6), end: hip().map(v => +v.toFixed(2)).join(' ') }); };
    await qa.who(who, undefined, OPEN); lab.lose('shinL');
    await watched('roll', 24, 0.2, { at: 'hip', az: 60, from: 0, el: 8, tall: H() * 1.4 }, k => { if (k === 12) { const i = lab.me.figure.intent; lab.me.puppet.goal = { x: i.x + Math.sin(i.yaw) * 30, z: i.z + Math.cos(i.yaw) * 30, run: false }; } });
    await qa.who(who, undefined, { x: 0, z: -0.8, yaw: Math.PI }); lab.lose('shinL'); secs(2.8); lab.me.puppet.goal = { x: 0, z: -9, run: false }; secs(1.6); await watched('kerb', 12, 0.45, { at: 'hip', abs: Math.PI / 2, el: 6, tall: H() * 1.2 });
    await qa.who(who, undefined, { x: 2.4, z: -0.5, yaw: Math.PI / 2 }); lab.lose('shinL'); secs(2.8); lab.me.puppet.goal = { x: 9, z: -0.5, run: false }; secs(1.2); await watched('stairs', 12, 0.5, { at: 'hip', abs: 0, el: 6, tall: H() * 1.2 });
  });

  // Rolling over to crawl: the tick in which a drawn leg turns furthest, with the pictures around it, tick by tick (1/60 s). Two passes, the page repeats itself exactly.
  add('cuts', 'roll-flip', async who => {
    open(`${who}: rolling over to crawl after a cut; the tick in which a leg turns furthest (0), and the ticks around it`, 8, 5, 240, 200);
    const legs = ['kneeL', 'kneeR', 'hipL', 'hipR', 'legL', 'legR', 'footL', 'footR'], q = b => { const r = b.quaternion.clone(); b.getWorldQuaternion(r); return r; };
    for (const limbs of [['shinL'], ['shinR'], ['legL'], ['legR'], ['shinL', 'shinR']]) {
      const begin = async () => { await qa.who(who, undefined, OPEN); limbs.forEach(l => lab.lose(l)); secs(2.6); const i = lab.me.figure.intent; lab.me.puppet.goal = { x: i.x + Math.sin(i.yaw) * 30, z: i.z + Math.cos(i.yaw) * 30, run: false }; };
      const bones = () => { lab.frame(0); return legs.filter(n => { try { return lab.me.model.bone(n); } catch { return false; } }).map(n => [n, q(lab.me.model.bone(n))]); };
      await begin(); let was = bones(), worst = [0, 0, ''], fast = 0;
      for (let k = 1; k <= 270; k++) { ticks(1); const now = bones(); let most = 0; now.forEach(([n, r], i) => { const turn = r.angleTo(was[i][1]) * 57.3; most = Math.max(most, turn); if (turn > worst[0] && !limbs.some(l => l.endsWith(n.slice(-1)) && n.startsWith('foot'))) worst = [turn, k, n]; }); if (most > 30) fast++; was = now; }
      qa.notes.push({ cut: limbs.join(' + '), degreesInOneTick: Math.round(worst[0]), joint: worst[2], at: +(worst[1] / 60).toFixed(2), ticksOver30: fast, joints: was.map(x => x[0]).join(' ') });
      await begin(); ticks(Math.max(1, worst[1] - 4));
      for (const k of [-4, -2, -1, 0, 1, 2, 4, 8]) { await shot(`${limbs.join(' + ')}: ${k}${k ? '' : ` ${worst[2]} ${Math.round(worst[0])} deg`}`, { at: 'hip', abs: 0.9, el: 22, tall: H() * 1.3 }, false); const next = { '-4': 2, '-2': 1, '-1': 1, 0: 1, 1: 1, 2: 2, 4: 4 }[k]; if (next) ticks(next); }
    }
  });

  // Over the high edge of the stairs after every cut: four moments, and the one in which most of him is inside the stairs, from both sides.
  add('cuts', 'crawl-edge', async who => {
    const cuts = [['shinL'], ['shinR'], ['legL'], ['legR'], ['shinL', 'shinR'], ['legL', 'legR'], ['legL', 'foreArmR'], ['legR', 'foreArmL'], ['shinL', 'foreArmL'], ['legL', 'armR'], ['shinR', 'armL', 'foreArmR']];
    open(`${who}: crawling over the high edge of the stairs after every cut; hip 0.3 m before, at, 0.3 and 0.7 m past the edge; the moment in which a limb is deepest for 0.2 s, from the front of the stairs and from behind`, 6, 11, 300, 190);
    const hip = () => { const f = lab.me.figure; return f.skin.place[f.s.joints.indexOf('hip')]; };
    for (const limbs of cuts) {
      await qa.who(who, undefined, OPEN); const world = lab.me.figure.world, top = world.boxes.filter(b => Math.abs(-0.5 - b.z) < Math.max(b.hx, b.hz) && b.x > 2 && b.x < 9 && b.hy < 2).sort((p, q) => q.y + q.hy - p.y - p.hy)[0], edge = top.x + top.hx;
      const begin = async () => { await qa.who(who, undefined, { x: edge - 1.7, z: -0.5, yaw: Math.PI / 2 }); secs(0.5); limbs.forEach(l => lab.lose(l)); secs(2.6); lab.me.puppet.goal = { x: 30, z: -0.5, run: false }; };
      const side = (abs, el) => ({ at: 'hip', abs, el, tall: H() * 1.25 }), marks = [-0.3, 0, 0.3, 0.7], label = limbs.join(' + ');
      await begin(); let deep = [0, 0, ''], peak = 0, last = [{}, {}], done = 0;
      for (let k = 0; k < 140; k++) { secs(0.1); lab.frame(0); const g = qa.gaps(lab.me, true); for (const [n, v] of Object.entries(g)) { peak = Math.max(peak, -v); const held = Math.min(-v, ...last.map(x => -(x[n] ?? 9))); if (held > deep[0]) deep = [held, k - 1, n]; } last = [last[1], g]; while (done < 4 && hip()[0] - edge > marks[done]) await shot(`${label}: ${marks[done++]} m`, side(0.3, 10), false); }
      while (done < 4) await shot(`${label}: NEVER ${marks[done++]} m`, side(0.3, 10), false);
      await begin(); for (let k = 0; k <= deep[1]; k++) secs(0.1);
      await shot(`${deep[2]} ${deep[0]} mm inside`, side(0.3, 10), false); await shot('from the other side', side(Math.PI - 0.3, 10), false);
      qa.notes.push({ cut: label, deepest: deep[2], heldMm: deep[0], peakMm: peak, at: +((deep[1] + 1) / 10).toFixed(1) });
    }
  });

  // Pairs.
  add('pairs', 'fight-long', async who => {
    if (who !== 'heroine') return false;
    open('heroine against each opponent, the opponent attacks; a picture every 0.35 s', 8, 6, 240, 225);
    for (const foe of ['zombie', 'alpha', 'resident']) { await qa.who('heroine', foe, { gap: 2.4 }); await press('Bat'); if (!lab.foe.puppet.wild) await press('Attacks'); for (let k = 0; k < 16; k++) { if (k % 4 === 2) await press(k % 8 === 2 ? 'Forehand' : 'Backhand'); secs(0.35); await shot(`${foe} ${(k * 0.35).toFixed(1)}`, { mid: true, az: 80, from: 0, el: 10, tall: Math.max(H(), lab.foe.skeleton.height) * 1.45 }); } if (lab.foe.puppet.wild) await press('Attacks'); }
  });
  add('pairs', 'pair', async who => {
    open(`${who} beside each other figure at one scale: front, side, game camera`, 3, 3, 640, 420);
    for (const foe of ['zombie', 'alpha', 'resident']) { await qa.who(who, foe, { gap: 1 }); lab.me.puppet.rival = undefined; lab.foe.puppet.rival = undefined; const i = lab.me.figure.intent, f = lab.foe.figure.intent; i.look = f.look = undefined; lab.foe.reset(lab.foe.figure.world, 1.05, 0, 0, 7); secs(0.8); const c = { at: [0.5, 0, 1.15], abs: 0, el: 3, tall: 2.7 }; await shot(`${who} + ${foe}`, c, false); await shot('side', { ...c, abs: 1.35 }, false); await shot('game', { at: [0.5, 0, 0.9], abs: Math.PI / 4, el: 36, dist: 19, tall: 3.4 }, false); }
  });

  // Uneven ground: the page has none, so the filmed cases of the motion lab are used.
  add('body', 'slope', async who => {
    open(`${who}: up a slope (12), over rough ground (12)`, 12, 2, 200, 230); qa.view = undefined;
    for (const name of ['slope', 'rough']) { const at = [...Array(12)].map((_, k) => 0.8 + k * 0.15), pics = await lab.film({ name, who, at, w: 200, h: 230, azimuth: Math.PI / 2, elevation: 0.1, tall: H() * 1.4 }); for (const [k, u] of pics.entries()) await qa.put(`${name} ${at[k].toFixed(2)}`, u); }
    await lab.back();
  });
  // Runs up and over the stairs; a second later the figure should stand on the other side.
  add('body', 'stairs-far', async who => {
    open(`${who}: over the stairs to the far side: walking (18, every 0.4 s), running (18, every 0.2 s)`, 9, 4, 240, 250);
    for (const run of [false, true]) { await qa.who(who, undefined, { x: 1.6, z: -0.5, yaw: Math.PI / 2 }); secs(0.3); lab.me.puppet.goal = { x: 9, z: -0.5, run }; for (let k = 0; k < 18; k++) { secs(run ? 0.2 : 0.4); await shot(`${run ? 'run' : 'walk'} +${((k + 1) * (run ? 0.2 : 0.4)).toFixed(1)}`, { at: [lab.me.figure.intent.x, -0.5, Math.max(0.9, H() * 0.55)], abs: 0, el: 10, tall: Math.max(2.4, H() * 1.5) }); } }
  });
  // Running over the stairs from six distances, so that every foot meets every step: how far the trunk folds (hip to head, degrees from upright), every tick; then the worst moment and its neighbours.
  add('body', 'stairs-fine', async who => {
    open(`${who}: running over the stairs from six distances: 0.1 s before the deepest fold, the fold, 0.1 and 0.2 s after`, 4, 6, 300, 250);
    const place = j => { const f = lab.me.figure; return f.skin.place[f.s.joints.indexOf(j)]; };
    const lean = () => { const a = place('hip'), b = place('head'); return Math.atan2(Math.hypot(b[0] - a[0], b[2] - a[2]), b[1] - a[1]) * 57.3; };
    const begin = async i => { await qa.who(who, undefined, { x: 1.6 - i * 0.12, z: -0.5, yaw: Math.PI / 2 }); secs(0.3); lab.me.puppet.goal = { x: 9, z: -0.5, run: true }; };
    for (let i = 0; i < 6; i++) {
      await begin(i); let worst = 0, when = 0, over = 0; const flat = [];
      for (let t = 0; t < 180; t++) { ticks(1); const l = lean(); flat.push(l); if (l > worst) (worst = l), (when = t); if (l > 60) over++; }
      const usual = flat.slice(130).sort((a, b) => a - b)[25];
      qa.notes.push({ at: `start ${i}`, lean: Math.round(worst), when: +(when / 60).toFixed(2), over60: over, usual: Math.round(usual), mode: lab.me.figure.mode });
      await begin(i); let t = -1;
      for (const d of [-6, 0, 6, 12]) { while (t < when + d) ticks(1), t++; await shot(`${i}: ${(t / 60).toFixed(2)} s ${Math.round(lean())} deg`, { at: [lab.me.figure.intent.x, -0.5, Math.max(0.9, H() * 0.55)], abs: 0, el: 10, tall: Math.max(2.4, H() * 1.5) }); }
    }
  });
  // A blow at the distance the page itself puts an opponent: does it land?
  add('actions', 'first-blow', async who => {
    const list = ['Forehand', 'Backhand', 'Overhead', 'Shove', 'Claw', 'Bite', 'Slam'], foe = foeOf(who);
    open(`${who} against ${foe}, freshly chosen (1.6 m apart): 8 moments of each blow; last: how far the opponent's chest moved`, 8, list.length, 240, 190);
    for (const n of list) {
      await qa.who(who, foe); if (/hand|Over/.test(n)) await press('Bat'); secs(0.5);
      const chest = () => { const f = lab.foe.figure; return f.skin.place[f.s.joints.indexOf('chest')].slice(); }, a = chest(); let far = 0; await press(n);
      for (let k = 0; k < 8; k++) { for (let j = 0; j < 9; j++) { ticks(1); const c = chest(); far = Math.max(far, Math.hypot(c[0] - a[0], c[2] - a[2])); } await shot(k === 7 ? `${n}: ${Math.round(far * 100)} cm` : `${n} ${((k + 1) * 0.15).toFixed(2)}`, { mid: true, az: 85, from: 0, el: 8, tall: Math.max(H(), lab.foe.skeleton.height) * 1.5 }); }
      qa.notes.push({ at: n, moved: Math.round(far * 1000) });
    }
  });
  // All four at one scale, one after the other in the same place and light.
  add('pairs', 'line-up', async who => {
    if (who !== 'heroine') return false;
    open('all four at one scale: front, side, back, game camera', 4, 4, 330, 420);
    for (const v of [{ abs: 0 }, { abs: Math.PI / 2 }, { abs: Math.PI }, { abs: Math.PI / 4, el: 36, dist: 19 }]) for (const f of ['heroine', 'resident', 'zombie', 'alpha']) { await settle(f, undefined, { x: 0, z: 9 }); await shot(f, { at: [0, 9, v.dist ? 1.1 : 1.28], el: 3, tall: 2.75, ...v }, false); }
  });
  // Time per frame of the page's own loop, 6 s each. Other work on the machine makes it worse: read it as an upper bound.
  add('perf', 'frames', async who => {
    open(`${who}: time between frames, live page, 6 s each (30 ms = full height)`, 2, 2, 480, 200);
    for (const [n, make] of [['standing', async () => qa.who(who)], ['running', async () => { await qa.who(who, undefined, { x: -8, z: -40 }); lab.me.puppet.goal = { x: -8, z: 60, run: true }; }], ['fight with the Alpha', async () => { await qa.who(who, who === 'alpha' ? 'zombie' : 'alpha'); if (!lab.foe.puppet.wild) await press('Attacks'); }], ['cut, blast, die', async () => { await qa.who(who); }]]) {
      qa.view = undefined; await make(); lab.run(true); const d = []; let last = performance.now(), begun = last, step = 0;
      while (last - begun < 6000) { await new Promise(r => requestAnimationFrame(r)); const now = performance.now(); d.push(now - last); last = now; if (n.startsWith('cut') && now - begun > 1500 * (step + 1)) [() => lab.lose('armL'), () => press('Blast'), () => press('Die')][step++]?.(); }
      lab.run(false); if (n.startsWith('fight') && lab.foe?.puppet.wild) await press('Attacks');
      const s = d.slice(5).sort((a, b) => a - b), r = { mean: +(s.reduce((a, b) => a + b, 0) / s.length).toFixed(1), p95: +s[Math.floor(s.length * 0.95)].toFixed(1), max: +s.at(-1).toFixed(1), over33: s.filter(x => x > 33).length, frames: s.length };
      const c = document.createElement('canvas'); c.width = 480; c.height = 200; const x = c.getContext('2d'); x.fillStyle = '#223'; x.fillRect(0, 0, 480, 200); x.fillStyle = '#8cf'; d.forEach((v, i) => x.fillRect(i * 480 / d.length, 200 - v / 30 * 200, 1, v / 30 * 200));
      await qa.put(`${n}: mean ${r.mean}, p95 ${r.p95}, max ${r.max} ms`, c.toDataURL()); qa.notes.push({ at: n, ...r });
    }
  });

  // Permanent checks. Each writes notes that findings.mjs turns into passed or failed.
  const table = async (title, rows, heads, w = 1500) => {
    const c = document.createElement('canvas'), h = 26 * (rows.length + 1); open(title, 1, 1, w, h); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#1c1c20'; x.fillRect(0, 0, w, h); x.font = '14px sans-serif';
    [heads, ...rows].forEach((r, j) => r.forEach((v, i) => { const [t, bad] = Array.isArray(v) ? v : [v]; x.fillStyle = bad === true ? '#ff7a6b' : bad === false ? '#8fd694' : '#ddd'; x.fillText(String(t), 8 + i * w / heads.length, 18 + j * 26); }));
    await qa.put('', c.toDataURL());
  };
  // Every blow on every opponent from every distance: the chest of the one who is hit moves clearly more than without a blow.
  add('checks', 'contact', async who => {
    const list = ['Forehand', 'Backhand', 'Overhead', 'Shove', 'Claw', 'Bite', 'Slam', 'Shoot', 'no blow'], gaps = [0.9, 1.15, 1.6, 2.2], rows = [], all = ['heroine', 'resident', 'zombie', 'alpha'];
    // A hit moves some part faster than the same part moves by itself: the trunk by 0.45 m/s, an arm (they grope anyway) by 1.2 m/s.
    const parts = { chest: 0.45, torso: 0.45, head: 0.6, armL: 0.8, armR: 0.8, foreArmL: 1.2, foreArmR: 1.2, kneeL: 0.8, kneeR: 0.8 };
    const measure = async (foe, gap, n) => {
      await qa.who(who, foe, { gap }); if (/hand|Over/.test(n ?? '')) await press('Bat'); if (n === 'Shoot') { await press('Pistol'); await press('Shoot'); } secs(0.5);
      const f = lab.foe.figure, ids = Object.keys(parts).map(j => [j, f.s.joints.indexOf(j)]).filter(([, i]) => i >= 0), was = {}, top = {}; let when = 0, mode = ''; for (const [j, i] of ids) (was[j] = f.skin.place[i].slice()), (top[j] = 0); if (n && n !== 'no blow') await press(n);
      for (let k = 0; k < 130; k++) { ticks(1); for (const [j, i] of ids) { const c = f.skin.place[i], v = Math.hypot(c[0] - was[j][0], c[2] - was[j][2]) * 60; if (v > top[j]) { top[j] = v; if (j === 'chest') when = k / 60; } was[j] = c.slice(); } if (f.mode !== 'up') mode = 'falls'; }
      return { top, when, mode };
    };
    for (const foe of all) {
      if (foe === who) continue;
      for (const gap of gaps) { const calm = (await measure(foe, gap)).top, row = [`${foe} ${gap} m`]; for (const n of list) { const r = await measure(foe, gap, n), by = Object.keys(r.top).filter(j => r.top[j] > calm[j] + parts[j]), hit = by.length > 0 || r.mode !== ''; if (n === 'no blow') { row.push([hit ? 'FALSE ALARM' : 'quiet', hit]); qa.notes.push({ at: `control, ${foe} ${gap} m`, control: true, hit: true, falseAlarm: hit, by }); continue; } qa.notes.push({ at: `${n} on ${foe} from ${gap} m`, hit, speed: +r.top.chest.toFixed(2), calm: +calm.chest.toFixed(2), by, when: +r.when.toFixed(2), mode: r.mode }); row.push([`${hit ? 'hits' : 'NOTHING'} ${r.top.chest.toFixed(1)} m/s ${r.mode}`, !hit]); } rows.push(row); }
    }
    await table(`${who}: does the blow reach? any part of the opponent faster than it moves by itself; number: the chest`, rows, ['opponent', ...list]);
  });
  // Dead in eight directions: nothing stays in the air, the eyes are not wide open.
  add('checks', 'corpses', async who => {
    open(`${who}: 4 s after dying, eight directions; the highest hand, foot or knee above the ground`, 4, 2, 400, 330);
    for (let k = 0; k < 8; k++) {
      await settle(who, undefined, { x: 0, z: 12 }); const a = k * Math.PI / 4; lab.me.figure.die(Math.sin(a) * 1.2, Math.cos(a) * 1.2); secs(4);
      const f = lab.me.figure, high = {}; for (const n of ['handL', 'handR', 'footL', 'footR', 'kneeL', 'kneeR', 'head']) { const j = f.s.joints.indexOf(n); if (j >= 0) high[n] = Math.round((f.skin.place[j][1]) * 1000); }
      const lids = {}; for (const m of lab.me.model.meshes) for (const [n, i] of Object.entries(m.morphTargetDictionary ?? {})) if (/^blink/.test(n)) lids[n] = Math.max(lids[n] ?? 0, +m.morphTargetInfluences[i].toFixed(2));
      const worst = Object.entries(high).filter(([n]) => n !== 'head').sort((x, y) => y[1] - x[1])[0];
      qa.notes.push({ at: `die ${k * 45}`, high, worst, share: +(worst[1] / 1000 / H()).toFixed(3), lids });
      await shot(`${k * 45} deg: ${worst[0]} ${worst[1]} mm, lids ${Object.values(lids).join('/')}`, { az: 40, from: 0, el: 35, tall: H() * 1.25 }, false);
    }
  });
  // Dead with a hand grown into a leg: 8 directions x 3 strengths x 3 moments; the worst of each direction in a picture. One death says nothing.
  add('checks', 'dead-hand', async who => {
    open(`${who}: 4 s after dying, 72 deaths; per direction the one with a hand closest to the middle of a leg (share of the height; under 0.05 it is inside)`, 4, 2, 400, 330);
    const seg = (p, a, b) => { const ab = b.map((v, i) => v - a[i]), t = Math.max(0, Math.min(1, ab.reduce((s, v, i) => s + v * (p[i] - a[i]), 0) / (ab.reduce((s, v) => s + v * v, 0) || 1))); return Math.hypot(...p.map((v, i) => v - a[i] - ab[i] * t)); };
    const die = async (k, power, m) => {
      await settle(who, undefined, { x: 0, z: 12 }); secs(m * 0.13); const a = k * Math.PI / 4; lab.me.figure.die(Math.sin(a) * power, Math.cos(a) * power); secs(4);
      const f = lab.me.figure, at = n => [...f.skin.place[f.s.joints.indexOf(n)]].slice(0, 3); let best = [9];
      for (const s of ['L', 'R']) { const wrist = at('hand' + s), elbow = at('foreArm' + s), hand = wrist.map((v, i) => v + (v - elbow[i]) * 0.3);
        for (const [p, q] of [['legL', 'kneeL'], ['kneeL', 'footL'], ['legR', 'kneeR'], ['kneeR', 'footR']]) { const d = seg(hand, at(p), at(q)) / H(); if (d < best[0]) best = [d, `hand${s} ${p}-${q}`, 'hand' + s]; } }
      return best;
    };
    let inside = 0, near = 0;
    for (let k = 0; k < 8; k++) {
      let worst = [9]; for (const power of [0.8, 1, 1.2]) for (let m = 0; m < 3; m++) { const [d, n, h] = await die(k, power, m); inside += d < 0.05; near += d < 0.07; if (d < worst[0]) worst = [d, n, h, power, m]; }
      await die(k, worst[3], worst[4]); qa.notes.push({ at: `die ${k * 45}`, worst });
      await shot(`${k * 45} deg: ${worst[1]} ${worst[0].toFixed(3)}, so far ${inside} inside`, { at: worst[2], abs: Math.PI / 4, el: 40, tall: H() * 0.8 }, false);
    }
    qa.notes.push({ inside, near, of: 72 });
  });
  // Standing, turned eight ways: how much of eyes and face the game's camera sees at real size x4.
  add('checks', 'game-face', async who => {
    open(`${who}: standing 0 to 14 s, facing the game camera and 45 degrees to both sides; second row counted: skin, hair, eye`, 6, 2, 300, 300);
    const cells = []; for (let k = 0; k < 6; k++) { await settle(who, undefined, { x: 0, z: 12, yaw: Math.PI / 4 + [0, 0, 0.785, 0.785, -0.785, -0.785][k] }); secs([1, 7, 3, 11, 5, 14][k]); const v = { at: 'head', abs: Math.PI / 4, el: 36, tall: H() * 0.62 }; await shot(`${k}`, v, false); cells.push(v); }
    for (let k = 0; k < 6; k++) { await settle(who, undefined, { x: 0, z: 12, yaw: Math.PI / 4 + [0, 0, 0.785, 0.785, -0.785, -0.785][k] }); secs([1, 7, 3, 11, 5, 14][k]); qa.holes(`${k}`, cells[k]); const n = qa.notes.at(-1); n.at = `turned ${[0, 0, 45, 45, -45, -45][k]}`; n.gameFace = true; }
  });
  // Does the page itself move the face: blinks, expression, eyes, hair.
  add('checks', 'faces-live', async who => {
    await settle(who); const d = lab.me, seen = {}, first = {}; let hair = 0; const eye = d.model.bone('eyeL'), chain = d.model.bone('pony2') ?? d.model.bone('hair2') ?? d.model.bone('pony1'), rest = chain?.quaternion.clone(); let turn = 0; const e0 = eye?.quaternion.clone();
    const watch = () => { for (const m of d.model.meshes) for (const [n, i] of Object.entries(m.morphTargetDictionary ?? {})) seen[n] = Math.max(seen[n] ?? 0, Math.abs(m.morphTargetInfluences[i])); if (eye) turn = Math.max(turn, eye.quaternion.angleTo(e0)); if (chain) hair = Math.max(hair, chain.quaternion.angleTo(rest)); };
    for (let k = 0; k < 120; k++) { ticks(6); watch(); }
    const idle = { ...seen }, parts = {}; for (const [n, go] of [['shot', () => press('Belly', 'Shots and falls')], ['roar', () => press('Roar')], ['push', () => lab.me.puppet.shove?.(0, -1, 2)]]) { for (const s in seen) seen[s] = 0; await go(); for (let k = 0; k < 20; k++) { ticks(3); watch(); } parts[n] = Object.entries(seen).filter(([, v]) => v > 0.15).map(([s, v]) => `${s} ${v.toFixed(1)}`); }
    qa.notes.push({ at: 'live face', shown: !!d.shown, blink: +(Math.max(idle.blinkL ?? 0, idle.blinkR ?? 0)).toFixed(2), eyeTurn: +(turn * 57.3).toFixed(1), hairTurn: +(hair * 57.3).toFixed(1), parts });
    await table(`${who}: what the face does by itself`, [['layer in the page', [String(!!d.shown), !d.shown]], ['strongest blink in 12 s', [(Math.max(idle.blinkL ?? 0, idle.blinkR ?? 0)).toFixed(2), Math.max(idle.blinkL ?? 0, idle.blinkR ?? 0) < 0.8]], ['eyes turn, degrees', [(turn * 57.3).toFixed(1), turn < 0.02]], ...Object.entries(parts).map(([n, v]) => [`after ${n}`, [v.join(', ') || 'nothing', !v.length]])], ['', '']);
  });
  // The same action near the zero point and far from it with another heading: pairs of pictures from the same side, and how far any joint is apart, in the figure's own directions.
  add('checks', 'near-far', async who => {
    const NEAR = { x: 0.6, z: 0.9, yaw: 0.4 }, FAR = { x: -20, z: -22, yaw: 2.2 }, push = way => async () => { lab.mood.push = 2.4; await press(way); };
    const walk = () => { const i = lab.me.figure.intent; lab.me.puppet.goal = { x: i.x + Math.sin(i.yaw) * 6, z: i.z + Math.cos(i.yaw) * 6, run: false }; };
    const scenes = [['push Front', push('Front')], ['push Back', push('Back')], ['push Left', push('Left')], ['push Right', push('Right')], ['Die', () => press('Die')], ['blow', () => press(who === 'alpha' ? 'Slam' : who === 'zombie' ? 'Claw' : 'Forehand'), 1.4], ['walk', walk, 3], ['crawl', () => { lab.lose('shinL'); secs(2.8); walk(); }]];
    open(`${who}: near the zero point (x 0.6 z 0.9 heading 0.4) and far (x -20 z -22 heading 2.2), same moments from the same side`, 12, 8, 190, 200);
    for (const [name, act, long = 6.6] of scenes) {
      const tracks = [], names = lab.me.figure.s.joints;
      const play = async (at, seen) => {
        await settle(who, undefined, at); const track = [], sn = Math.sin(at.yaw), cs = Math.cos(at.yaw), view = { at: 'hip', abs: at.yaw + 1, el: 10, tall: H() * 1.25 };
        await act(); for (let k = 1; k <= Math.round(long * 60); k++) { ticks(1); track.push(lab.me.figure.skin.place.map(p => { const x = p[0] - at.x, z = p[2] - at.z; return [x * cs - z * sn, p[1], x * sn + z * cs]; })); if (seen?.includes(k)) await shot(`${name} ${at === NEAR ? 'near' : 'FAR'} ${(k / 60).toFixed(2)}`, view, false); }
        return track;
      };
      // First without pictures: the largest difference decides which moments are shown.
      tracks.push(await play(NEAR), await play(FAR)); const apart = tracks[0].map((p, k) => p.reduce((w, q, i) => { const d = names[i] === 'root' ? 0 : Math.hypot(...q.map((v, c) => v - tracks[1][k][i][c])) * 100; return d > w[0] ? [d, names[i]] : w; }, [0, '']));
      const top = apart.reduce((w, d, k) => (d[0] > apart[w][0] ? k : w), 0), n = apart.length, seen = [...new Set([0.15, 0.35, 0.5, 0.7, 0.95].map(q => Math.round(n * q)).concat(top + 1))].sort((a, b) => a - b); while (seen.length < 6) seen.push(n - 3 * (6 - seen.length));
      qa.notes.push({ at: name, cm: +apart[top][0].toFixed(1), joint: apart[top][1], s: +((top + 1) / 60).toFixed(2), bad: apart[top][0] > 3 });
      seen.sort((a, b) => a - b); await play(NEAR, seen); await play(FAR, seen);
    }
  });
})();
