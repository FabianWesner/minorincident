/** Compare the same finite round budgets even where campaign progression supplies bottomless ammo.
 * Replace first downs in a six-runner crowd, leaving the fallen in play. */
import '../../../src/debug/scenarios';
import { SimWorld } from '../../../src/sim/root/SimWorld';
import { action } from '../../../src/data/actions/catalog';

const w = new SimWorld();
await w.init();
function run(name: string, seed: number) {
  const id = 'weapon.' + name,
    size = action(id).magazine;
  w.loadScenario('horde-arena', seed);
  const c = w.requireCombat(),
    ai = w.requireInfected();
  c.damage.god = true;
  c.setLoadout([id], ['weapon.fists']);
  const p = w.entities.get(1)!.transform;
  let shots = 0,
    last = 0,
    born = 0;
  const down = new Set<number>();
  const off = w.events.on('combat.resolved', h => {
    if (h.type === 'combat.resolved' && h.targetId !== 1 && !h.ground && (h.outcome === 'permanent' || h.outcome === 'downed'))
      down.add(h.targetId);
  });
  const count = w.events.on('combat.attack', h => {
    if (h.type === 'combat.attack' && h.actionId === id && h.sourceId === 1) {
      shots++;
      last = w.tick;
    }
  });
  for (let tick = 0; tick < 1200 && (shots < size || tick < last + 15); tick++) {
    while (born - down.size < 6 && shots < size) {
      const row = born < 6 ? Math.floor(born / 2) : 2;
      ai.spawn('infected.runner', { x: p.x + 4 + 1.12 * row, z: p.z + (born % 2 ? 0.54 : -0.54) }, { state: 'chase', yaw: Math.PI });
      born++;
    }
    const distance = (e: (typeof ai.active)[number]) => Math.hypot(e.transform.x - p.x, e.transform.z - p.z);
    const target = ai.active.filter(e => e.health.current > 0 && !down.has(e.id)).sort((a, b) => distance(a) - distance(b))[0];
    w.clearInput();
    if (shots < size && target) {
      const t = target.transform,
        d = distance(target) || 1;
      w.setInput({
        aim: { x: (t.x - p.x) / d, z: (t.z - p.z) / d },
        aimPoint: { x: t.x, z: t.z },
        left: { down: tick % 3 === 0, held: tick % 3 !== 2, up: tick % 3 === 2 },
      });
    }
    w.update();
  }
  off();
  count();
  if (shots !== size) throw Error(name + ' fired ' + shots + ' of ' + size);
  return down.size;
}
for (const name of ['shotgun', 'hunting-rifle', 'assault-rifle', 'nail-gun', 'flamethrower']) {
  console.log(
    name,
    Array.from({ length: 6 }, (_, i) => run(name, i + 1)),
  );
}
w.dispose();
