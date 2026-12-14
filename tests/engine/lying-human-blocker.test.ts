import { afterEach, expect, test, vi } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { lyingHuman } from '../../src/sim/world/SolidRegistry';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});

async function arena(): Promise<SimWorld> {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', 1);
  w.systems.combat!.damage.god = true;
  for (const enemy of [...w.systems.infected!.active]) w.systems.infected!.release(enemy);
  return w;
}
const place = (w: SimWorld, id: number, x: number, z: number) => {
  const e = w.entities.get(id)!;
  Object.assign(e.transform, { x, z });
  if (id === 1) w.physics.playerBody!.setTranslation(e.transform, true);
  w.spatial.set(id, x, z);
};

test('a downed human who cannot rise blocks the infected grids, stalls and walk-out legs; rising releases him', async () => {
  const w = await arena();
  place(w, 1, 14, 14);
  const civilians = w.systems.npcs!.civilians,
    nav = w.systems.infected!.infectedNav,
    rise = vi.spyOn(w.systems.infected!.population, 'riseRoom').mockReturnValue(false);
  const human = w.entities.get(civilians.spawn('cashier', { x: 0, z: 0 }))!;
  expect(nav.clear(0, 0, 0.35)).toBe(true);
  civilians.state(human, 'down', 30);
  for (let i = 0; i < 20; i++) w.update();
  expect(lyingHuman(human, w.tick), 'in his down time').toBe(false);
  expect(civilians.lying.size).toBe(0);
  for (let i = 0; i < 20; i++) w.update();
  expect(lyingHuman(human, w.tick), 'past his down time with no rise room').toBe(true);
  expect(civilians.lying.size).toBe(1);
  const at = human.transform;
  expect(nav.clear(at.x, at.z, 0.35), 'his footprint is closed on the infected grid').toBe(false);
  expect(nav.visible({ x: at.x - 3, z: at.z }, { x: at.x + 3, z: at.z }, 0.35), 'no straight view through him').toBe(false);
  const probe = w.entities.get(w.systems.infected!.spawn('infected.runner', { x: at.x - 3, z: at.z + 0.1 }, { state: 'idle' }))!;
  expect(w.solids.clearLeg(probe, probe.transform, { x: at.x + 3, z: at.z }, 0.35), 'a walk-out leg cannot cross him').toBe(false);
  // A slot frees: he rises and his blocker goes the same tick.
  rise.mockReturnValue(true);
  for (let i = 0; i < 3 && human.civilian!.state === 'down'; i++) w.update();
  expect(human.civilian!.state).not.toBe('down');
  expect(civilians.lying.size).toBe(0);
  expect(nav.clear(at.x, at.z, 0.35)).toBe(true);
}, 60_000);

test('a chaser whose way runs through a gap closed by a lying human takes the other opening instead of pressing into him', async () => {
  const w = await arena();
  const civilians = w.systems.npcs!.civilians,
    ai = w.systems.infected!;
  vi.spyOn(ai.population, 'riseRoom').mockReturnValue(false);
  // A wall along z = 0 from x = -12 to x = 12 with a 1.4 m gap at x = 0; the open end at x = 12 is the other way.
  ai.grids.setBlocker(990001, { x: -6.7, y: 1, z: 0, halfX: 5.3, halfY: 1, halfZ: 0.2 } as never, true);
  ai.grids.setBlocker(990002, { x: 6.7, y: 1, z: 0, halfX: 5.3, halfY: 1, halfZ: 0.2 } as never, true);
  place(w, 1, 0, 6);
  const human = w.entities.get(civilians.spawn('cashier', { x: 0, z: 0 }))!;
  place(w, human.id, 0, 0);
  civilians.state(human, 'down', 1);
  w.update();
  w.update();
  expect(civilians.lying.size).toBe(1);
  const chaser = w.entities.get(ai.spawn('infected.runner', { x: 0, z: -4 }, { state: 'chase' }))!;
  let still = 0,
    longest = 0,
    reached = -1;
  let last = { x: chaser.transform.x, z: chaser.transform.z };
  for (let i = 0; i < 60 * 20 && reached < 0; i++) {
    w.update();
    if (w.tick % 60 === 0) {
      const t = chaser.transform,
        moved = Math.hypot(t.x - last.x, t.z - last.z),
        nearHim = Math.hypot(t.x - human.transform.x, t.z - human.transform.z) <= 1;
      still = moved < 0.25 && nearHim ? still + 1 : 0;
      longest = Math.max(longest, still);
      last = { x: t.x, z: t.z };
    }
    if (chaser.transform.z > 1 && Math.hypot(chaser.transform.x - 0, chaser.transform.z - 6) < 2.5) reached = i;
  }
  expect(longest, 'no stall of 5 s within 1 m of the lying human').toBeLessThan(5);
  expect(reached, 'the chaser reached the courier through the other opening').toBeGreaterThanOrEqual(0);
  expect(human.civilian!.state, 'the lying human stayed down').toBe('down');
}, 60_000);

test('a lying human beside a target closes no route cells; away from every target he does', async () => {
  const w = await arena();
  place(w, 1, 1.2, 0.5);
  const civilians = w.systems.npcs!.civilians,
    nav = w.systems.infected!.infectedNav;
  vi.spyOn(w.systems.infected!.population, 'riseRoom').mockReturnValue(false);
  const human = w.entities.get(civilians.spawn('cashier', { x: 0, z: 0 }))!;
  civilians.state(human, 'down', 30);
  for (let i = 0; i < 40; i++) w.update();
  expect(lyingHuman(human, w.tick)).toBe(true);
  expect(civilians.lying.size, 'within 2 m of the courier').toBe(0);
  expect(nav.clear(human.transform.x, human.transform.z, 0.35)).toBe(true);
  // The courier walks off: he blocks again, unless an infected is after someone beside him.
  place(w, 1, 14, 14);
  w.update();
  expect(civilians.lying.size, 'away from every target').toBe(1);
  expect(nav.clear(human.transform.x, human.transform.z, 0.35)).toBe(false);
  const bystander = w.entities.get(civilians.spawn('cashier', { x: human.transform.x + 1.5, z: human.transform.z }))!;
  const chaser = w.entities.get(w.systems.infected!.spawn('infected.runner', { x: -8, z: 0 }, { state: 'idle' }))!;
  chaser.infected!.targetId = bystander.id;
  w.update();
  expect(chaser.infected!.targetId).toBe(bystander.id);
  expect(civilians.lying.size, 'within 2 m of a chaser target').toBe(0);
}, 60_000);
