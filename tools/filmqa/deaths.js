// Deaths of all four over time: highest hand in cm at 0.7, 1.5 and 3 s, over ten moments per way of dying, as least to most. A dead arm drops with the body.
const { lab } = window;
const step = 1 / 60, out = {};
const ways = { Die: () => qa.press('Die'), 'head off': () => lab.lose('head'), back: () => lab.me.figure.die(0, -1), front: () => lab.me.figure.die(0, 1) };
for (const who of ['alpha', 'zombie', 'heroine', 'resident']) for (const [n, how] of Object.entries(ways)) {
  const at = [[], [], []];
  for (let m = 0; m < 10; m++) {
    await qa.who(who, undefined, { x: -8, z: -8 });
    for (let k = 0; k < 30 + m * 5; k++) lab.me.tick(step);
    await how();
    const f = lab.me.figure, y = j => Math.round(f.skin.place[f.s.joints.indexOf(j)][1] * 100);
    [42, 48, 90].forEach((ticks, i) => { for (let k = 0; k < ticks; k++) lab.me.tick(step); at[i].push(Math.max(y('handL'), y('handR'))); });
  }
  out[`${who} ${n}`] = at.map((v, i) => `${[0.7, 1.5, 3][i]} s ${Math.min(...v)}-${Math.max(...v)}`).join(', ');
}
return out;
