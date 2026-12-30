// Must-fail case for probe.mts: every way a script could harm the kid throws, without qa.who, after a reset and after qa.who. Pushing him over still works, and a grown-up can still die.
const kid = 'trial-kid', out = {}, step = 1 / 60, stops = async (name, act) => { const n = window.qaLock.stopped; let said = 'NOT STOPPED'; try { await act(); } catch (e) { said = /NEVER/.test(String(e)) ? 'stopped' : 'other error: ' + e; } const f = lab.me.figure; out[name] = said + (window.qaLock.stopped === n && said === 'stopped' ? ' (older lock)' : '') + (f.dead || f.wounds.length || lab.me.lost.length || !f.body.alive.every(Boolean) ? ' BUT HARMED' : ''); };
const all = async when => {
  if (lab.me.who !== kid) throw Error('not the kid: ' + lab.me.who);
  const X = lab.me.figure.body.X;
  await stops(when + ' die', () => lab.me.figure.die()); await stops(when + ' dead fall', () => lab.me.figure.fall(0, -1, true)); await stops(when + ' blast', () => lab.me.figure.blast([-8, 0, -8], 7.5));
  await stops(when + ' figure.cut', () => lab.me.figure.cut(5)); await stops(when + ' cut', () => lab.me.cut('armL')); await stops(when + ' lose', () => lab.lose('armL')); await stops(when + ' shot', () => lab.me.puppet.shot(3, [X[9], X[10], X[11]], [0, 0, -1], 0.6));
};
await lab.choose(kid); await all('chosen directly:');
lab.me.figure.reset?.(lab.me.figure.world, -8, -8, 0, 3); lab.me.reset?.(lab.me.figure.world, -8, -8, 0, 3); await all('after a reset:');
await qa.who(kid, undefined, { x: -8, z: -8 }); await all('after qa.who:');
await stops('button Die', () => qa.press('Die'));
lab.me.puppet.shove(0, -1, 2.4); let down = false; for (let k = 0; k < 60; k++) { lab.me.tick(step); down ||= lab.me.figure.mode === 'fall'; } out['pushed over'] = down ? 'works' : 'DOES NOT FALL';
await qa.who('heroine', undefined, { x: -8, z: -8 }); lab.me.figure.die(); out['grown-up dies'] = lab.me.figure.dead ? 'works' : 'BROKEN';
const bad = Object.entries(out).filter(([, v]) => !/^(stopped( \(older lock\))?|works)$/.test(v)); return { faults: bad.length, bad, tried: Object.keys(out).length };
