// n people one after the other in each light: globalThis.pairs = [[healthy, infected], .., [healthy], ..], globalThis.seed, globalThis.n. Half infected, drawn by a coin, six in ten from behind, each in his own idle or walking.
// Said of every picture: is the face in view, is a hand in view (not behind the trunk).
const { lab, pairs } = window;
const secs = t => { for (let i = 0; i < Math.round(t * 60); i++) lab.me.tick(1 / 60); }, n = globalThis.n ?? 10, said = [], twins = pairs.filter(p => p[1]);
let s = globalThis.seed; const dice = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 9; i++) dice();
const V = lab.eye.to.constructor, at = b => lab.me.model.bone(b).getWorldPosition(new V()), hand = () => { const hip = at('hip'), h = at('head').y / 1.17; return ['handL', 'handR'].some(b => { const p = at(b), x = p.x - hip.x, z = p.z - hip.z; return (x + z) * Math.SQRT1_2 > 0 || Math.abs(x - z) * Math.SQRT1_2 > .17 * h; }); };
qa.open('.', n, 2, 200, 220);
for (const l of ['Day', 'Night']) { [...document.querySelectorAll('#light button')].find(b => b.textContent === l).click(); secs(.2);
  for (let i = 0; i < n; i++) { const ill = dice() < .5 ? 1 : 0, from = ill ? twins : pairs, who = from[Math.floor(dice() * from.length)][ill], back = dice() < .6 ? 1 : 0, yaw = Math.PI / 4 + (back ? Math.PI : 0) + (dice() - .5) * 1.7, walk = dice() < .5;
    await qa.who(who, undefined, { x: -8, z: -9, yaw }); secs(.6 + dice() * 6); if (walk) { lab.me.puppet.goal = { x: -8 + 30 * Math.sin(yaw), z: -9 + 30 * Math.cos(yaw), run: false }; secs(1 + dice() * .6); }
    await qa.shot(' ', { at: 'hip', abs: Math.PI / 4, el: 36, dist: 19, tall: 3 }, false); said.push({ who, ill, back, face: 1 - back, hand: hand() ? 1 : 0, walk: walk ? 1 : 0, light: l }); } }
return { jpg: qa.close(), said };
