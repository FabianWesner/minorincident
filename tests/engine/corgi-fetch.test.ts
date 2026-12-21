// PO 12-17 ("When Corgi picks up a Med Pack, what advantage do I have from this? ... I do not know why this happens"):
// the corgi carries a useful pickup in its mouth and hands it over on reaching the courier, applied at once, with a
// `corgi.fetched` event the HUD turns into "Corgi brought you a medkit (+N HP)" (first time per campaign plus a hint).
import { afterEach, expect, test } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { registerScenarios } from '../../src/sim/district/loader';
import { dHypot } from '../../src/core/deterministicMath';
import { corgiFetchHint, corgiFetchText, corgiFetchToast } from '../../src/ui/corgiFetch';
import type { Pickup } from '../../src/sim/interact/Pickups';
import type { GameEvent } from '../../src/sim/world/types';
import { missionSandbox } from '../../src/debug/scenarios/mission-sandbox';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});
registerScenarios({
  'corgi-fetch': {
    name: 'corgi-fetch',
    ground: { width: 40, depth: 40 },
    player: { x: 0, y: 0.705, z: 0 },
    navigationClearance: 0.35,
    survivor: true,
    combat: true,
    infected: true,
  },
});
async function setup() {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('corgi-fetch', 1);
  const ai = w.systems.infected!;
  for (const enemy of [...ai.active]) ai.release(enemy);
  const courier = w.entities.get(1)!;
  const dog = w.entities.get(w.systems.npcs!.companion.spawn())!;
  expect(w.solids.relocate(dog, { x: 1.5, y: 0.3, z: 0 }, 'test.corgi-start', 0, false)).toBe(true);
  const fetched: Extract<GameEvent, { type: 'corgi.fetched' }>[] = [];
  w.events.on('corgi.fetched', e => {
    if (e.type === 'corgi.fetched') fetched.push(e);
  });
  return { w, courier, dog, fetched };
}
function stepUntil(w: SimWorld, done: () => boolean, limit = 10 * 60): number {
  let tick = 0;
  for (; tick < limit && !done(); tick++) w.update();
  return tick;
}

test('a hurt courier receives the medkit the corgi brings: carried in its mouth, applied on arrival, event names the heal', async () => {
  const { w, courier, dog, fetched } = await setup();
  w.systems.player!.damage(60, w.tick);
  const hp = courier.health.current;
  const id = w.systems.pickups!.spawn('medkit', { x: 4, z: 1 });
  const kit = w.entities.get(id)!;
  let carriedTicks = 0,
    mouthOff = 0;
  for (let tick = 0; tick < 10 * 60 && !fetched.length; tick++) {
    w.update();
    if (dog.companion!.carrying?.id === id) {
      carriedTicks++;
      mouthOff = Math.max(mouthOff, dHypot(kit.transform.x - dog.transform.x, kit.transform.z - dog.transform.z));
    }
  }
  expect(carriedTicks, 'the dog carried the kit back').toBeGreaterThan(5);
  expect(mouthOff, 'the kit stays at the dog').toBeLessThan(0.6);
  expect(fetched).toHaveLength(1);
  expect(fetched[0]).toMatchObject({ kind: 'medkit', pickupId: id, healed: courier.health.max - hp });
  expect(courier.health.current).toBe(courier.health.max);
  expect((kit.pickup as Pickup).collected).toBe(true);
  expect(dog.companion!.carrying).toBeUndefined();
  expect(corgiFetchText(fetched[0])).toBe(`Corgi brought you a medkit (+${courier.health.max - hp} HP)`);
});

test('the corgi stores a medkit in its backpack at full health, keeps it above half health, and delivers it below half', async () => {
  const { w, courier, dog, fetched } = await setup();
  const id = w.systems.pickups!.spawn('medkit', { x: 4, z: 1 });
  const kit = w.entities.get(id)!;
  stepUntil(w, () => dog.companion!.stored?.id === id);
  expect(dog.companion!.stored?.id).toBe(id);
  expect(dog.companion!.carrying).toBeUndefined();
  expect(courier.health.current).toBe(courier.health.max);
  expect(fetched).toHaveLength(0);
  expect((kit.pickup as Pickup).collected).toBe(false);
  expect((kit.pickup as Pickup).carriedBy).toBe(dog.id);
  expect(kit.hidden).toBe(true);
  // Exactly half health is not below 50 %: the stored kit stays in the backpack.
  courier.health.current = courier.health.max / 2;
  w.update();
  expect(dog.companion!.stored?.id).toBe(id);
  expect(fetched).toHaveLength(0);
  // Below half health: the dog runs to her and hands it over, healing her to full.
  w.systems.player!.damage(courier.health.current - courier.health.max * 0.49, w.tick);
  const hurt = courier.health.current;
  expect(hurt).toBeLessThan(courier.health.max / 2);
  stepUntil(w, () => fetched.length > 0);
  expect(fetched).toHaveLength(1);
  expect(fetched[0]).toMatchObject({ kind: 'medkit', pickupId: id, healed: courier.health.max - hurt });
  expect(courier.health.current).toBe(courier.health.max);
  expect(dog.companion!.stored).toBeUndefined();
  expect(dog.companion!.carrying).toBeUndefined();
  expect((kit.pickup as Pickup).collected).toBe(true);
});

test('the corgi cares for one stored medkit: a second stays on the ground', async () => {
  const { w, courier, dog, fetched } = await setup();
  const first = w.systems.pickups!.spawn('medkit', { x: 4, z: 1 });
  stepUntil(w, () => dog.companion!.stored?.id === first);
  expect(dog.companion!.stored?.id).toBe(first);
  const second = w.systems.pickups!.spawn('medkit', { x: 4, z: -1 });
  const other = w.entities.get(second)!;
  const from = { ...other.transform };
  for (let tick = 0; tick < 4 * 60; tick++) w.update();
  expect(dog.companion!.stored?.id).toBe(first);
  expect((other.pickup as Pickup).collected).toBe(false);
  expect((other.pickup as Pickup).carriedBy).toBeUndefined();
  expect(dHypot(other.transform.x - from.x, other.transform.z - from.z)).toBeLessThan(0.05);
  expect(fetched).toHaveLength(0);
  expect(courier.health.current).toBe(courier.health.max);
});

test('stored medkit keeps working through hidden/out-of-play ticks and delivers once when the dog is back', async () => {
  const { w, courier, dog, fetched } = await setup();
  const id = w.systems.pickups!.spawn('medkit', { x: 4, z: 1 });
  stepUntil(w, () => dog.companion!.stored?.id === id);
  expect(dog.companion!.stored?.id).toBe(id);
  dog.hidden = true;
  w.systems.player!.damage(60, w.tick);
  for (let tick = 0; tick < 120; tick++) w.update();
  expect(dog.companion!.stored?.id, 'keeps the stored medkit while out of play').toBe(id);
  expect(fetched).toHaveLength(0);
  expect(courier.health.current).toBeLessThan(courier.health.max / 2);
  dog.hidden = false;
  stepUntil(w, () => fetched.length > 0);
  expect(fetched).toHaveLength(1);
  expect(courier.health.current).toBe(courier.health.max);
  expect(dog.companion!.stored).toBeUndefined();
});

test('checkpoint save/restore keeps exactly one stored medkit and delivers it once', async () => {
  const { w, courier, dog, fetched } = await setup();
  const id = w.systems.pickups!.spawn('medkit', { x: 4, z: 1 });
  stepUntil(w, () => dog.companion!.stored?.id === id);
  expect(dog.companion!.stored?.id).toBe(id);
  const mission = w.loadMission(missionSandbox());
  mission.begin();
  mission.checkpoint('C');
  w.level = { id: 'L1' } as never;
  const saved = JSON.parse(JSON.stringify(mission.saveResume())) as Parameters<typeof mission.loadResume>[0];
  w.level = null;
  const w2 = new SimWorld();
  worlds.push(w2);
  await w2.init();
  w2.loadScenario('corgi-fetch', 1);
  const mission2 = w2.loadMission(missionSandbox());
  mission2.loadResume(saved);
  const courier2 = w2.entities.get(1)!;
  const dog2 = [...w2.entities.iterate()].find(e => e.companion)!;
  const kits = [...w2.entities.iterate()].filter(e => e.pickup && 'kind' in e.pickup && e.pickup.kind === 'medkit');
  expect(kits, 'the stored pickup is not duplicated or lost').toHaveLength(1);
  expect(kits[0].id).toBe(id);
  expect(dog2.companion!.stored?.id).toBe(id);
  expect((kits[0].pickup as Pickup).collected).toBe(false);
  expect((kits[0].pickup as Pickup).carriedBy).toBe(dog2.id);
  expect(kits[0].hidden).toBe(true);
  expect(courier2.health.current).toBe(courier2.health.max);
  const fetched2: number[] = [];
  w2.events.on('corgi.fetched', e => {
    if (e.type === 'corgi.fetched') fetched2.push(e.pickupId);
  });
  w2.systems.player!.damage(60, w2.tick);
  stepUntil(w2, () => fetched2.length > 0);
  expect(fetched2).toEqual([id]);
  expect(courier2.health.current).toBe(courier2.health.max);
  expect(dog2.companion!.stored).toBeUndefined();
  expect([...w2.entities.iterate()].filter(e => e.pickup && 'kind' in e.pickup && e.pickup.kind === 'medkit')).toHaveLength(1);
  expect(fetched).toHaveLength(0);
  expect(courier.health.current).toBe(courier.health.max);
});

test('a medkit fetched while hurt is still carried in the mouth, and dropped if the courier heals meanwhile', async () => {
  const { w, courier, dog, fetched } = await setup();
  const id = w.systems.pickups!.spawn('medkit', { x: 4, z: 1 });
  const kit = w.entities.get(id)!;
  w.systems.player!.damage(30, w.tick);
  stepUntil(w, () => dog.companion!.carrying?.id === id);
  expect(dog.companion!.carrying?.id).toBe(id);
  expect(dog.companion!.stored).toBeUndefined();
  courier.health.current = courier.health.max;
  w.update();
  expect(dog.companion!.carrying).toBeUndefined();
  expect((kit.pickup as Pickup).carriedBy).toBeUndefined();
  expect((kit.pickup as Pickup).collected).toBe(false);
  expect(fetched).toHaveLength(0);
  // Back on the ground: the courier can still take it herself later.
  expect(kit.transform.y).toBeLessThan(0.5);
});

test('HUD text: heal, throwable, item; the hint line shows once per campaign seed', () => {
  expect(corgiFetchText({ kind: 'soda', item: null, healed: 15 })).toBe('Corgi brought you a soda (+15 HP)');
  expect(corgiFetchText({ kind: 'throwable', item: 'weapon.molotov', healed: undefined })).toBe('Corgi brought you +1 Molotov Cocktail');
  expect(corgiFetchText({ kind: 'weapon', item: 'weapon.pistol', healed: undefined })).toBe('Corgi brought you: Pistol');
  const store = new Map<string, string>();
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  } as unknown as Storage;
  const event = { kind: 'medkit' as const, item: null, healed: 40 };
  expect(corgiFetchToast(event, 7, storage)).toBe(`Corgi brought you a medkit (+40 HP)\n${corgiFetchHint}`);
  expect(corgiFetchToast(event, 7, storage)).toBe('Corgi brought you a medkit (+40 HP)');
  expect(corgiFetchToast(event, 8, storage)).toContain(corgiFetchHint);
});
