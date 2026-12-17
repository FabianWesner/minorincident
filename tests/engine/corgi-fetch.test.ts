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

test('the corgi leaves a medkit alone at full health and drops a carried one when the courier heals meanwhile', async () => {
  const { w, courier, dog, fetched } = await setup();
  const id = w.systems.pickups!.spawn('medkit', { x: 4, z: 1 });
  const kit = w.entities.get(id)!;
  for (let tick = 0; tick < 4 * 60; tick++) w.update();
  expect(dog.companion!.carrying).toBeUndefined();
  expect(dHypot(kit.transform.x - 4, kit.transform.z - 1)).toBeLessThan(0.05);
  w.systems.player!.damage(30, w.tick);
  for (let tick = 0; tick < 6 * 60 && dog.companion!.carrying?.id !== id; tick++) w.update();
  expect(dog.companion!.carrying?.id).toBe(id);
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
