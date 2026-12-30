// ten people at game distance, healthy and infected mixed: globalThis.pick = [healthy, infected], globalThis.seed
const { lab } = window;
const secs = t => { for (let i = 0; i < Math.round(t * 60); i++) lab.me.tick(1 / 60); };
let s = globalThis.seed; const dice = () => (s = (s * 16807) % 2147483647) / 2147483647; const row = [0, 0, 0, 0, 0, 1, 1, 1, 1, 1]; for (let i = 9; i > 0; i--) { const j = Math.floor(dice() * (i + 1)); [row[i], row[j]] = [row[j], row[i]]; }
qa.open(globalThis.title, 10, 1, 150, 190); [...document.querySelectorAll('#light button')].find(b => b.textContent === globalThis.lamp).click(); secs(.2);
for (let i = 0; i < 10; i++) { await qa.who(pick[row[i]], undefined, { x: -8, z: -9, yaw: dice() * 6.28 }); secs(.6 + dice() * 1.5); if (i % 2) { const a = dice() * 6.28; lab.me.puppet.goal = { x: -8 + 30 * Math.sin(a), z: -9 + 30 * Math.cos(a), run: false }; secs(1 + dice() * .6); }
  await qa.shot(String(i + 1), { at: 'hip', abs: Math.PI / 4, el: 36, dist: 19, tall: 3.0 }, false); }
return { jpg: qa.close(), infected: row.map((r, i) => r ? i + 1 : 0).filter(Boolean) };
