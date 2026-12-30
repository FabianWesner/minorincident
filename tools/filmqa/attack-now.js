// For probe.mts: an attack starts at the press. Clicks the real button without the tools' own waiting and counts ticks until the figure acts; a second press right after the first must not be lost either.
const { lab } = window;
const step = 1 / 60, rows = [];
for (const who of ['heroine', 'resident', 'zombie', 'alpha']) for (const name of ['Forehand', 'Shove', 'Throw', 'Claw', 'Bite', 'Slam', 'Roar']) {
  await qa.who(who); for (let k = 0; k < 40; k++) lab.me.tick(step);
  const b = [...document.querySelectorAll('aside button')].filter(x => x.textContent === name).at(-1); if (!b) throw Error('no button ' + name);
  b.click(); let n = 0; while (!lab.me.figure.actor.name && n < 120) { lab.me.tick(step); n++; if (n % 10 === 0) await new Promise(r => setTimeout(r, 0)); }
  rows.push({ who, name, ticks: n, late: n > 2 });
}
return { late: rows.filter(r => r.late), most: Math.max(...rows.map(r => r.ticks)), tried: rows.length };
