/** v3 D1: can the courier on the gorilla-house floor shoot the gorilla while it throws from its rock shelf? */
import { loadLevel } from '../../sim-runner/levels';
import { emptyInput } from '../../../src/input/InputFrame';
const w = await loadLevel('L8', 1808, undefined, 0, { quality: 'low' }), zoo = w.missions!.l8!, m = w.missions!, p = w.entities.get(1)!;
for (const other of zoo.state.arenas) if (other.id !== 'gorilla') other.phase = 3;
const arena = zoo.state.arenas.find(a => a.id === 'gorilla')!, e = w.entities.get(arena.ids[0])!;
w.npcs!.civilians.outbreak!.infect(e, 1);
for (let n = 0; n < 600 && (!e.infected || e.infectionRise); n++) w.update();
m.state.states.breached = true; m.state.states['hale-keys'] = true; zoo.state.breachedAt = w.tick - 3000; zoo.state.nextWave = Number.MAX_SAFE_INTEGER;
w.combat!.damage.god = true;
for (const [px, pz] of [[60, -32], [56, -28], [62, -22], [66, -32]]) {
  w.solids.relocate(p, { x: px, z: pz, y: .7 }, 'qa.floor', 2);
  arena.phase = 1; arena.nextAt = Number.MAX_SAFE_INTEGER; e.infected!.arenaBoss!.engaged = true;
  Object.assign(e.transform, { x: 69, y: 3.7, z: -25 }); e.infected!.arenaBoss!.roof = true; e.infected!.arenaBoss!.ledgeThrow = true; e.infected!.arenaBoss!.barrage = 99; w.spatial.set(e.id, e.transform.x, e.transform.z);
  const hp0 = e.health.current;
  const slot = w.combat!.runner.loadout.activeEntries().find(entry => entry.id === 'weapon.army-mg')!;
  for (let n = 0; n < 180; n++) {
    const f = emptyInput(), dx = e.transform.x - p.transform.x, dz = e.transform.z - p.transform.z, d = Math.hypot(dx, dz) || 1;
    f.selectedSlot = slot; f.right.held = true; f.aim = { x: dx / d, z: dz / d }; f.aimPoint = { x: e.transform.x, z: e.transform.z }; f.aimSource = 'pointer'; f.strafe = true;
    w.applyInput(f, 'keyboard'); w.update();
  }
  console.log(`courier ${px},${pz} gorilla ${e.transform.x.toFixed(1)},${e.transform.y.toFixed(1)},${e.transform.z.toFixed(1)} roof=${e.infected!.arenaBoss!.roof} navVisible=${w.infected!.nav.visible(p.transform, e.transform, 0)} queryVisible=${w.combat!.query.visible(p.transform, e.transform)} damage3s=${(hp0 - e.health.current).toFixed(0)}`);
  e.health.current = hp0;
}
process.exit(0);
