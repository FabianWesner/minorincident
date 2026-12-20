/** Repeated real clicks in a clear lane. One pursuing runner at a time, replace after a down. */
import '../../../src/debug/scenarios';
import { SimWorld } from '../../../src/sim/root/SimWorld';
import { Rng } from '../../../src/core/Rng';

const w = new SimWorld();
await w.init();
for (const name of ['handgun', 'assault-rifle', 'shotgun', 'bat', 'fire-axe', 'grenade']) {
  const actionId = 'weapon.' + name;
  const zones = { head: 0, torso: 0, armL: 0, armR: 0, legL: 0, legR: 0 };
  let heads = 0,
    kills = 0,
    hits = 0;
  for (let seed = 1; seed <= 12; seed++) {
    w.loadScenario('horde-arena', seed);
    const combat = w.systems.combat!,
      ai = w.requireInfected();
    combat.damage.god = true;
    combat.setLoadout([actionId], ['weapon.fists']);
    combat.runner.infiniteCharges = true;
    const rng = new Rng(seed, 'aim');
    const off = w.events.on('combat.resolved', h => {
      if (h.type !== 'combat.resolved' || h.actionId !== actionId || h.ground || h.targetId === 1 || h.amount <= 0) return;
      zones[h.zone]++;
      hits++;
      if (h.headLost) heads++;
      if (h.outcome === 'permanent' || h.outcome === 'downed') kills++;
    });
    let target = 0;
    for (let i = 0; i < 720; i++) {
      const p = w.entities.get(1)!.transform;
      if (!w.entities.get(target)?.health.current) {
        const d = name === 'fire-axe' || name === 'bat' ? 1.4 : 2 + rng.next() * 6;
        target = ai.spawn('infected.runner', { x: p.x + d, z: p.z + rng.next() - 0.5 }, { state: 'chase', yaw: Math.PI });
      }
      const t = w.entities.get(target)!.transform,
        dx = t.x - p.x,
        dz = t.z - p.z,
        len = Math.hypot(dx, dz) || 1;
      w.clearInput();
      w.setInput({
        aim: { x: dx / len, z: dz / len },
        aimPoint: { x: t.x, z: t.z },
        left: { down: i % 3 === 0, held: i % 3 !== 2, up: i % 3 === 2 },
      });
      w.update();
    }
    off();
  }
  console.log(JSON.stringify({ name, hits, zones, kills, heads }));
}
w.dispose();
