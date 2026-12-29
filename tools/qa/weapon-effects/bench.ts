/** Full combat input against two columns of pursuing runners. Measure first downs, excluding corpse hits. */
import '../../../src/debug/scenarios';
import { SimWorld } from '../../../src/sim/root/SimWorld';
import { action } from '../../../src/data/actions/catalog';
import { minigunRound } from '../../../src/sim/combat/MountedGun';

const w = new SimWorld();
await w.init();
const names = [
  'fists',
  'kick',
  'bat',
  'fire-axe',
  'machete',
  'handgun',
  'army-mg',
  'shotgun',
  'hunting-rifle',
  'assault-rifle',
  'nail-gun',
  'flamethrower',
  'molotov',
  'pipe-bomb',
  'rocket-launcher',
  'rotary-minigun',
];
function arena(name: string, seed: number) {
  w.loadScenario('horde-arena', seed);
  const c = w.requireCombat();
  c.damage.god = true;
  if (name !== 'rotary-minigun') c.setLoadout(['weapon.' + name], ['weapon.fists']);
  return w.entities.get(1)!.transform;
}
function wave(name: string, seed: number) {
  const p = arena(name, seed),
    ai = w.requireInfected(),
    id = 'weapon.' + name,
    def = action(id);
  const targets = Array.from(
    { length: 6 },
    (_, i) =>
      w.entities.get(
        ai.spawn(
          'infected.runner',
          { x: p.x + (def.rocket ? 11 : 4) + Math.floor(i / 2) * 1.12, z: p.z + (i % 2 ? 0.54 : -0.54) },
          { state: 'chase', yaw: Math.PI },
        ),
      )!,
  );
  const down = new Set<number>(),
    shots = new Set<number>();
  let hits = 0,
    permanent = 0,
    first = 0,
    heads = 0,
    arms = 0,
    legs = 0;
  const off = w.events.on('combat.resolved', h => {
    if (h.type !== 'combat.resolved' || h.targetId === 1 || h.ground || !targets.some(t => t.id === h.targetId) || down.has(h.targetId))
      return;
    hits++;
    if (h.outcome === 'permanent' || h.outcome === 'downed') {
      down.add(h.targetId);
      if (h.outcome === 'permanent') permanent++;
      if (shots.size <= def.magazine) first++;
    }
  });
  const count = w.events.on('combat.attack', h => {
    if (h.type === 'combat.attack' && h.sourceId === 1 && h.actionId === id) shots.add(h.attackId);
  });
  const cut = w.events.on('body.severed', h => {
    if (h.type !== 'body.severed') return;
    const part = h.part;
    if (part === 'head') heads++;
    else if (/arm|hand/i.test(part)) arms++;
    else legs++;
  });
  for (let i = 0; i < 1800 && down.size < 6; i++) {
    const nearest = targets
      .filter(t => !down.has(t.id))
      .sort((a, b) => Math.hypot(a.transform.x - p.x, a.transform.z - p.z) - Math.hypot(b.transform.x - p.x, b.transform.z - p.z))[0];
    const t = nearest.transform,
      dx = t.x - p.x,
      dz = t.z - p.z,
      d = Math.hypot(dx, dz) || 1;
    const aim = { x: dx / d, z: dz / d };
    w.clearInput();
    if (name === 'rotary-minigun') {
      const m = { x: p.x, z: p.z, y: p.y + 0.45 };
      if (i % 3 === 0) minigunRound(w, i + 1, m, Math.atan2(dz, dx), 0, () => m);
    } else
      w.setInput({
        aim,
        aimPoint: { x: t.x, z: t.z },
        move: def.category === 'melee' && d > 1.18 ? aim : { x: 0, z: 0 },
        left: { down: i % 3 === 0, held: i % 3 !== 2, up: i % 3 === 2 },
      });
    w.update();
  }
  off();
  count();
  cut();
  return { kills: down.size, ticks: w.tick, hits, shots: shots.size, first, permanent, heads, arms, legs };
}
function shells(distance: number) {
  const result = { distance, n: 0, lethal: 0, heads: 0, arms: 0, legs: 0, multiple: 0, headZones: 0, eligible: 0 };
  for (let seed = 1; seed <= 96; seed++) {
    const p = arena('shotgun', seed);
    const e = w.entities.get(w.requireInfected().spawn('infected.runner', { x: p.x + distance, z: p.z }, { state: 'idle', yaw: Math.PI }))!;
    e.combat!.staggerUntil = 100;
    const off = w.events.on('combat.resolved', h => {
      if (h.type !== 'combat.resolved' || h.targetId !== e.id) return;
      result.n++;
      if (h.zone === 'head') result.headZones++;
      if (h.fraction >= 0.4) result.eligible++;
      if (e.health.current <= 0) result.lethal++;
      const parts = e.body?.missing ?? [];
      if (parts.length > 1) result.multiple++;
      for (const part of parts)
        if (part === 'head') result.heads++;
        else if (/arm|hand/i.test(part)) result.arms++;
        else result.legs++;
    });
    for (let i = 0; i < 14; i++) {
      w.clearInput();
      w.setInput({ aim: { x: 1, z: 0 }, aimPoint: { x: e.transform.x, z: e.transform.z }, left: { down: i === 0, held: true, up: false } });
      w.update();
    }
    off();
  }
  console.log(JSON.stringify(result));
}
for (const name of names) {
  const rows = Array.from({ length: 6 }, (_, i) => wave(name, i + 1));
  const sum = (k: keyof (typeof rows)[number]) => rows.reduce((n, r) => n + r[k], 0);
  const clear = rows.filter(r => r.kills === 6);
  console.log(
    JSON.stringify({
      name,
      mag: action('weapon.' + name).magazine,
      clears: clear.length,
      time: clear.reduce((n, r) => n + r.ticks, 0) / 60 / clear.length,
      ...Object.fromEntries((Object.keys(rows[0]) as (keyof (typeof rows)[number])[]).map(k => [k, sum(k)])),
    }),
  );
}
for (const d of [2, 4, 6, 9, 12]) shells(d);
w.dispose();
