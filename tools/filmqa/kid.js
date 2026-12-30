// The kid is never killed, cut, shot or wounded: no sheet shows that. What he does instead, and one check without any picture that nothing on the page can wound him.
(() => {
  const { lab, qa } = window, { ticks, shot, open } = qa, secs = t => ticks(Math.max(1, Math.round(t * 60))), H = () => lab.me.skeleton.height, sheets = (qa.sheets.kid = {});
  const add = (name, make) => (sheets[name] = async who => (qa.young(who) ? make(who) : false));
  const far = { x: -8, z: -9 }, body = (az = 25, k = 1.25) => ({ az, from: 0, el: 6, tall: H() * k }), face = { at: 'head', head: true, az: 20, el: 1, lift: 0.07, tall: H() * 0.36 };
  const run = async (n, dt, view, name) => { for (let k = 0; k < n; k++) { secs(dt); await shot(`${name} +${((k + 1) * dt).toFixed(2)}`, view); } };
  add('scared', async who => {
    await qa.who(who, undefined, far); lab.mood.scared = 1; secs(1); open(`${who}: scared; standing, face, walking, from the game camera`, 8, 4, 240, 260);
    await run(8, 0.6, body(), 'stand'); await run(8, 0.4, face, 'face');
    lab.me.puppet.goal = { x: -8, z: 40, run: false }; secs(1); await run(8, 0.14, body(60), 'walk'); lab.me.puppet.goal = undefined; await run(8, 0.6, { abs: Math.PI / 4, el: 36, dist: 19, tall: 2.8 }, 'game');
  });
  add('run', async who => {
    await qa.who(who, undefined, far); lab.mood.scared = 1; lab.me.puppet.goal = { x: -8, z: 40, run: true }; secs(1); open(`${who}: running away; side, front, sharp turn, stop`, 12, 4, 200, 230);
    await run(12, 0.05, body(90, 1.4), 'side'); await run(12, 0.05, body(20, 1.4), 'front');
    lab.me.puppet.goal = { x: -20, z: lab.me.figure.intent.z, run: true }; await run(12, 0.09, { abs: -0.6, el: 12, tall: H() * 1.4 }, 'turn'); lab.me.puppet.goal = undefined; await run(12, 0.14, body(60), 'stop');
  });
  // There is no button for it yet: any of these names counts, on the page or in the puppet.
  add('hide', async who => {
    await qa.who(who, undefined, far); lab.mood.scared = 1;
    const word = /^(hide|hiding|cower|crouch|duck)$/i, b = [...document.querySelectorAll('aside button')].find(x => word.test(x.textContent)), p = lab.me.puppet, name = ['hide', 'cower', 'crouch', 'duck'].find(n => typeof p[n] === 'function');
    if (!b && !name) throw Error('NO MOVE: the page has no hiding for him yet');
    open(`${who}: hiding; goes down, stays, face, from the game camera`, 8, 4, 240, 260);
    if (b) b.click(); else p[name](); await run(8, 0.12, body(), 'down'); await run(8, 0.7, body(110), 'stays'); await run(8, 0.4, face, 'face'); await run(8, 0.5, { abs: Math.PI / 4, el: 36, dist: 19, tall: 2.8 }, 'game');
  });
  add('stumble', async who => {
    open(`${who}: stumbles while running: pushed from behind and from the side; over the kerb; no fall wanted`, 12, 4, 200, 230);
    for (const [name, x, z] of [['back', 0, 1], ['side', 1, 0.2]]) { await qa.who(who, undefined, far); lab.mood.scared = 1; lab.me.puppet.goal = { x: -8, z: 40, run: true }; secs(1.2); lab.me.puppet.shove(x, z, 1.2); await run(12, 0.09, body(70, 1.5), name); qa.notes.push({ at: 'stumble ' + name, mode: lab.me.figure.mode }); }
    for (const fast of [false, true]) { await qa.who(who, undefined, { x: 0, z: -1.2, yaw: Math.PI }); lab.me.puppet.goal = { x: 0, z: -6.5, run: fast }; secs(fast ? 0.2 : 0.9); await run(12, fast ? 0.1 : 0.16, { abs: Math.PI / 2, el: 6, tall: H() * 1.4 }, 'kerb'); }
  });
  add('pushed-over', async who => {
    open(`${who}: pushed over from four sides, unhurt, gets up again`, 14, 4, 190, 220);
    for (const [name, x, z] of [['front', 0, -1], ['back', 0, 1], ['left', 1, 0], ['right', -1, 0]]) { await qa.who(who, undefined, far); secs(0.6); lab.me.puppet.shove(x, z, 2.4); await run(6, 0.14, body(60, 1.6), name); await run(8, 0.4, body(60, 1.6), 'up'); qa.notes.push({ at: 'up after ' + name, mode: lab.me.figure.mode }); }
  });
  // Numbers only, nothing is drawn: every way the page and the motion have to wound somebody, once on him as the figure and once as the opponent.
  add('unhurt', async who => {
    await qa.meet([who, 'zombie', 'alpha', 'heroine']);
    const found = [], step = 1 / 60;
    const state = d => { const f = d.figure, w = []; if (f.dead) w.push('dead'); if (d.lost.length) w.push('lost ' + d.lost.join(' ')); if (!f.body.alive.every(Boolean)) w.push('a part is gone'); if (f.wounds.length) w.push(f.wounds.length + ' wound'); if (d.gore.pieces.length || d.gore.drops.length || d.gore.springs.length) w.push('blood'); if (f.intent.hurtL || f.intent.hurtR) w.push('limps'); return w.join(', '); };
    let tries = 0;
    const attempt = async (name, foe, me, act, ticks = 90) => {
      await qa.who(me, foe, { ...far, free: true }); const kid = me === who ? lab.me : lab.foe;
      if (!kid || kid.who !== who) throw Error('he is not there: ' + name);
      for (let k = 0; k < 30; k++) { lab.me.tick(step); lab.foe?.tick(step); }
      tries++; let worst = '', failed = '';
      try { if ((await act(kid, kid === lab.me ? lab.foe : lab.me)) === false) failed = 'no such button'; } catch (e) { failed = String(e).slice(0, 80); }
      for (let k = 0; k < ticks; k++) { lab.me.tick(step); lab.foe?.tick(step); worst = state(kid) || worst; }
      if (worst) found.push(`${name}: ${worst}`); else if (failed) qa.notes.push({ at: name, note: failed });
    };
    const click = async (text, title) => { const b = [...document.querySelectorAll('aside button')].find(x => x.textContent === text && x.closest('.row')?.previousElementSibling?.textContent === title); if (!b || b.disabled) return false; b.click(); await new Promise(r => setTimeout(r, 20)); await qa.ready(); };
    for (const n of ['Shoulder', 'Belly', 'Leg', 'Head', 'Blast', 'Fall', 'Die']) await attempt('button ' + n, undefined, who, () => click(n, 'Shots and falls'));
    for (const n of ['Left arm', 'Right arm', 'Left leg', 'Right shin', 'Head']) await attempt('button cut ' + n, undefined, who, () => click(n, 'Cut off'));
    for (const l of ['armL', 'armR', 'foreArmL', 'foreArmR', 'legL', 'legR', 'shinL', 'shinR', 'head']) await attempt('cut ' + l, undefined, who, k => k.cut(l), 5);
    for (let b = 0; b < 16; b++) await attempt('shot in part ' + b, undefined, who, k => { const X = k.figure.body.X; k.puppet.shot(b, [X[b * 3], X[b * 3 + 1], X[b * 3 + 2]], [0, 0, -1], 0.65); }, 40);
    await attempt('die', undefined, who, k => k.figure.die()); await attempt('dead fall', undefined, who, k => k.figure.fall(0, -1, true));
    await attempt('blast', undefined, who, k => k.figure.blast([-8, 0, -8], 7.5)); await attempt('push 3', undefined, who, k => k.puppet.shove(0, -1, 3), 240);
    for (const foe of ['zombie', 'alpha', 'heroine']) for (const a of ['claw', 'bite', 'slam', 'shove', 'forehand', 'overhead']) {
      await attempt(`${foe} ${a}`, foe, who, (k, o) => { o.puppet.strike(a); }, 150);
      await attempt(`${a} by the played ${foe}`, who, foe, (k, o) => { if (/hand|head/.test(a)) lab.take('bat'); o.puppet.strike(a); }, 150);
    }
    await attempt('pistol of the played heroine', who, 'heroine', async (k, o) => { lab.take('pistol'); o.puppet.strike('aim'); for (let i = 0; i < 60; i++) { lab.me.tick(step); lab.foe.tick(step); } o.puppet.shoot(); }, 60);
    await qa.who(who, undefined, far);
    qa.notes.push({ at: 'unhurt', tries, wounded: found.length, found });
    return false;
  });
})();
