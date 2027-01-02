// Shared world systems: interaction rings/devices/doors, pickups, explosions/hazards and barricades are authored in
// every level from the same catalogs. Each test drives the real system through a scenario.
import { afterEach, expect, test } from 'vitest';
import { blastDamage, explosionDef } from '../../src/data/explosions';
import { destructionDamage, destructionMaterial } from '../../src/data/destruction';
import type { Pickup } from '../../src/sim/interact/Pickups';
import { WalkGrid } from '../../src/sim/world/WalkGrid';
import type { GameEvent } from '../../src/sim/world/types';
import { BoxGeometry, Group, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { DestructionView } from '../../src/render/DestructionView';

import { rotate } from '../../src/sim/destruction/Destruction';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { verifyDestructionRollout } from './destruction-rollout.fixture';
import { weaponKey } from '../../src/data/weaponKeys';
import { testInternals as l10Internals } from '../../src/levels/L10/LevelTenEncounters';
import { spawnDummy } from '../../src/debug/dummies';
import { loadMission } from '../../tools/sim-runner/load';
import { callout } from '../../src/sim/outbreak/AllyTactics';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});
async function world(name = 'combat-arena', god = false) {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario(name, 1);
  if (w.systems.combat) w.systems.combat.damage.god = god;
  return w;
}
const step = (w: SimWorld, n: number) => {
  for (let i = 0; i < n; i++) w.update();
};
const events = <T extends GameEvent['type']>(w: SimWorld, type: T) =>
  w.events.events().filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);
test('world reset clears ally callout cooldowns before a level reload', async () => {
  const w = await world();
  const ally = {
    id: 2,
    transform: { x: 1, y: 0.7, z: 0, yaw: 0 },
    civilian: { ally: { role: 'soldier' } },
  } as never;
  w.allyCallouts.last = 2400;
  w.allyCallouts.lines.set('guard', 2380);
  w.tick = 1;
  callout(w, ally, 'Reloading!');
  expect(events(w, 'ally.callout')).toHaveLength(0);

  w.reset();
  w.events.reset();
  w.tick = 1;
  expect(w.allyCallouts.last).toBe(-1e9);
  expect(w.allyCallouts.lines.size).toBe(0);
  callout(w, ally, 'Reloading!');

  expect(w.allyCallouts.last).toBe(1);
  expect(events(w, 'ally.callout')).toHaveLength(1);
});
function move(w: SimWorld, x: number, z = 0) {
  const p = w.entities.get(1)!;
  Object.assign(p.transform, { x, z });
  w.physics.playerBody!.setTranslation(p.transform, true);
  w.spatial.set(1, x, z);
}

test('interaction: rings fill and decay, complete once, nearest instant wins in range, damage floors interruptible progress', async () => {
  const w = await world(),
    id = w.systems.interactables!.spawn('switch', { x: 0, z: 0 }, { holdTime: 2 });
  step(w, 60);
  expect(w.entities.get(id)!.interactable!.progress).toBeCloseTo(0.5);
  move(w, 4);
  step(w, 15);
  expect(w.entities.get(id)!.interactable!.progress).toBeCloseTo(0.25);
  move(w, 0);
  step(w, 90);
  expect(w.entities.get(id)!.interactable!.progress).toBe(1);
  step(w, 120);
  expect(events(w, 'interact.completed')).toHaveLength(1);

  const n = await world(),
    a = n.systems.interactables!.spawn('button', { x: 0.2, z: 0 }),
    b = n.systems.interactables!.spawn('radio', { x: 0.8, z: 0 });
  n.setInput({ interact: true });
  step(n, 1);
  n.clearInput();
  expect(n.entities.get(a)!.interactable!.completed).toBe(true);
  expect(n.entities.get(b)!.interactable!.progress).toBe(0);

  const g = await world(),
    gen = g.systems.interactables!.spawn('generator', { x: 0, z: 0 }, { holdTime: 4, fuel: 10 });
  step(g, 155);
  g.systems.player!.damage(1, g.tick);
  expect(g.entities.get(gen)!.interactable!.progress).toBe(0.5);
});

test('doors: locked hint, key requirement, open/close updates navigation and colliders in the same tick', async () => {
  const w = await world(),
    nav = new WalkGrid([-3, -1], [4, 2]);
  nav.cells.fill(1);
  w.systems.interactables!.nav = nav;
  const id = w.systems.interactables!.spawn('door', { x: 1, z: 0 }, { key: 'key.house', halfX: 0.4, halfZ: 2 });
  const closedHash = nav.hash;
  expect(nav.flood([-2, 0])[nav.index(3, 0)]).toBe(0);
  w.setInput({ interact: true });
  step(w, 1);
  expect(w.entities.get(id)!.interactable!.hint).toBe('locked');
  expect(w.entities.get(id)!.interactable!.open).toBe(false);
  w.clearInput();
  step(w, 60);
  w.systems.interactables!.giveItem('key.house');
  w.setInput({ interact: true });
  step(w, 1);
  w.clearInput();
  expect(w.entities.get(id)!.interactable!.open).toBe(true);
  expect(nav.flood([-2, 0])[nav.index(3, 0)]).toBe(1);
  expect(nav.hash).not.toBe(closedHash);
  const colliders = w.physics.colliderCount;
  move(w, -3);
  step(w, 1);
  move(w, 0);
  w.setInput({ interact: true });
  step(w, 1);
  expect(w.entities.get(id)!.interactable!.open).toBe(false);
  expect(w.physics.colliderCount).toBe(colliders + 1);
  expect(nav.hash).toBe(closedHash);
  const overlap = { x: -1, z: 0, halfX: 0.4, halfZ: 0.4 };
  nav.block(100, overlap);
  nav.block(101, overlap);
  const overlapHash = nav.hash;
  expect(overlapHash).not.toBe(closedHash);
  nav.unblock(100);
  expect(nav.hash).toBe(overlapHash);
  nav.unblock(101);
  expect(nav.hash).toBe(closedHash);
});

test('pickups: exact one-time effects with caps, rack join, dead players wait, inventory survives respawn', async () => {
  const w = await world(),
    p = w.entities.get(1)!,
    pickups = w.systems.pickups!;
  w.systems.player!.damage(80, w.tick);
  pickups.spawn('soda', { x: 0, z: 0 });
  step(w, 1);
  expect(p.health.current).toBe(35);
  const med = pickups.spawn('medkit', { x: 0, z: 0 });
  step(w, 1);
  expect(p.health.current).toBe(100); // PO 11-10: medkit heals to full
  w.systems.player!.damage(60, w.tick);
  pickups.spawn('medkit', { x: 0, z: 0 });
  step(w, 1);
  expect(p.health.current).toBe(100);
  const full = pickups.spawn('medkit', { x: 0, z: 0 });
  step(w, 1);
  expect((w.entities.get(full)!.pickup as Pickup).collected).toBe(false);
  w.systems.combat!.setLoadout(['weapon.bat'], ['weapon.grenade']);
  const grenade = w.systems.combat!.runner.loadout.current('RIGHT');
  grenade.charges = 0;
  grenade.nextCharge = w.tick + 600;
  pickups.spawn('throwable', { x: 0, z: 0 });
  step(w, 1);
  expect(grenade.charges).toBe(1);
  // Molotovs are unlimited; collecting one leaves other throwables alone.
  w.systems.combat!.setLoadout(['weapon.bat'], ['weapon.grenade', 'weapon.molotov']);
  const [spareGrenade, molotov] = w.systems.combat!.runner.loadout.state.RIGHT.rack;
  spareGrenade.charges = 0;
  spareGrenade.nextCharge = w.tick + 600;
  pickups.spawn('throwable', { x: 0, z: 0 }, 'weapon.molotov');
  step(w, 1);
  expect(w.systems.combat!.runner.loadout.definition(molotov.id).charges).toBe(0);
  expect(w.systems.combat!.runner.loadout.hasAmmo(molotov)).toBe(true);
  expect(spareGrenade.charges).toBe(0);

  pickups.spawn('weapon', { x: 0, z: 0 }, 'weapon.pistol');
  step(w, 1);
  expect(w.systems.combat!.runner.loadout.state.LEFT.rack.map(s => s.id)).toContain('weapon.pistol');
  step(w, 60);
  expect(events(w, 'pickup.collected').filter(e => 'id' in e && e.id === med)).toHaveLength(1);
  w.systems.player!.damage(100, w.tick);
  const key = pickups.spawn('item', { x: 0, z: 0 }, 'key.house');
  step(w, 1);
  expect((w.entities.get(key)!.pickup as Pickup).collected).toBe(false);
  step(w, 150);
  expect(p.inventory).toContain('key.house');
  w.systems.player!.damage(100, w.tick);
  step(w, 150);
  expect(p.inventory).toContain('key.house');
  expect(() => pickups.spawn('weapon', { x: 0, z: 0 }, 'unknown')).toThrow();

  // Breaking a convoy crate yields exactly one targeted supply, even if its
  // break event is repeated after a checkpoint or duplicate notification.
  const crateWorld = await world(),
    { LevelTenEncounters } = await import('../../src/levels/L10/LevelTenEncounters');
  const crateEncounters = new LevelTenEncounters(crateWorld),
    crate = crateWorld.systems.hazards!.spawn('crate', { x: 2, z: 0 });
  crateEncounters.state.convoyCrates = [crate];
  crateWorld.systems.combat!.damage.apply({
    attackId: 1,
    actionId: 'weapon.pistol',
    sourceId: 1,
    targetId: crate,
    origin: { x: 0, z: 0 },
    direction: { x: 1, z: 0 },
    base: 100,
    multiplier: 1,
    type: 'bullet',
    knockback: 0,
    stagger: 0,
  });
  const supply = crateEncounters.state.convoySupplies?.[String(crate)];
  expect(supply).toBeDefined();
  expect(crateWorld.entities.get(supply!)?.pickup).toMatchObject({ kind: 'throwable', item: 'weapon.molotov' });
  crateWorld.events.emit({ type: 'prop.broken', tick: crateWorld.tick, id: crate, pieces: 1 });
  expect(crateEncounters.state.convoySupplies?.[String(crate)]).toBe(supply);

  const r = await world();
  r.systems.combat!.setLoadout(['weapon.bat', 'weapon.knife', 'weapon.crowbar'], ['weapon.grenade']);
  const rack = r.systems.combat!.runner.loadout;
  rack.state.LEFT.index = 1;
  r.systems.pickups!.spawn('weapon', { x: 0, z: 0 }, 'weapon.katana');
  step(r, 1);
  expect(rack.current('LEFT').id).toBe('weapon.knife');
  expect(rack.state.LEFT.rack.map(slot => slot.id)).toContain('weapon.katana');
  expect(r.query({ kind: 'pickup' })).toHaveLength(0);

  const fixed = await world();
  fixed.systems.combat!.setLoadout(['weapon.fire-axe'], ['weapon.handgun']);
  fixed.systems.pickups!.spawn('weapon', { x: 0, z: 0 }, 'weapon.nail-gun');
  step(fixed, 2);
  fixed.setInput({ selectedWeaponKey: 7 });
  step(fixed, 1);
  fixed.clearInput();
  expect(fixed.systems.combat!.runner.loadout.current(fixed.systems.combat!.runner.loadout.state.selectedSide).id).toBe('weapon.nail-gun');
  fixed.systems.pickups!.spawn('weapon', { x: 0, z: 0 }, 'weapon.army-mg');
  step(fixed, 2);
  expect(
    [...fixed.systems.combat!.runner.loadout.state.LEFT.rack, ...fixed.systems.combat!.runner.loadout.state.RIGHT.rack].map(
      slot => slot.id,
    ),
  ).toContain('weapon.army-mg');
  step(fixed, 15);
  fixed.setInput({ selectedWeaponKey: 3 });
  step(fixed, 1);
  fixed.clearInput();
  const fixedLoadout = fixed.systems.combat!.runner.loadout;
  expect(fixedLoadout.current(fixedLoadout.state.selectedSide).id).toBe('weapon.army-mg');
  expect(weaponKey('weapon.nail-gun')).toBe(7);
  expect(weaponKey('weapon.army-mg')).toBe(3);

  // L6's headlamp must collect while crossing its radius, with E released.
  const h = await world();
  move(h, -4);
  const lampId = h.systems.interactables!.spawn('switch', { x: 0, z: 0 }, { radius: 2, holdTime: 0.3 });
  const lamp = h.entities.get(lampId)!;
  lamp.archetype = 'pickup.headlamp';
  lamp.transform.y = 0.9;
  lamp.pickup = { kind: 'item', item: 'headlamp', radius: 1.5, collected: false };
  lamp.interactable!.enabled = false;
  h.setInput({ move: { x: 1, z: 0 }, interact: false });
  step(h, 10);
  expect((lamp.pickup as Pickup).collected).toBe(false);
  expect(lamp.transform.x).toBe(0);
  let approach: { distance: number; speed: number } | undefined;
  for (let i = 0; i < 60; i++) {
    step(h, 1);
    if (!approach && h.entities.get(1)!.inventory?.includes('headlamp')) {
      const courier = h.entities.get(1)!;
      approach = {
        distance: Math.hypot(courier.transform.x, courier.transform.z),
        speed: Math.hypot(courier.survivor!.velocity.x, courier.survivor!.velocity.z),
      };
    }
  }
  expect(approach?.distance).toBeLessThanOrEqual(1.5);
  expect(approach?.speed).toBeGreaterThan(1);
  expect(lamp.interactable).toMatchObject({ completed: true, enabled: false });
  expect(events(h, 'interact.completed').filter(e => e.id === lampId)).toHaveLength(0);
  expect(events(h, 'pickup.collected').filter(e => 'id' in e && e.id === lampId)).toHaveLength(1);
});

test('explosions: every class follows its damage curve, full cover shields, rails take damage, chains are paced and capped, fires burn out', async () => {
  expect(destructionDamage('weapon.fire-axe', 'wood', 10)).toBe(8);
  expect(destructionDamage('weapon.handgun', 'wood', 10)).toBe(0.8);
  expect(destructionDamage('weapon.shotgun', 'glass', 10)).toBe(12);
  expect(destructionDamage('weapon.rocket-launcher', 'concrete', 10)).toBe(15);
  for (const material of ['glass', 'wood', 'metal', 'brick', 'concrete'] as const) {
    expect(destructionDamage('weapon.machine-gun', material, 20), `machine gun ${material}`).toBe(
      destructionDamage('weapon.pistol', material, 20),
    );
    expect(destructionDamage('weapon.army-mg', material, 20), `army mg ${material}`).toBe(
      destructionDamage('weapon.handgun', material, 20),
    );
  }
  expect(destructionDamage('weapon.unlisted', 'brick', 10)).toBeCloseTo(0.12);
  expect(destructionMaterial('prop.fence')).toBe('wood');
  expect(destructionMaterial('veh.sedan-blue')).toBe('metal');
  expect(destructionMaterial('bld.farmhouse')).toBe('brick');
  for (const id of [
    'explosion.pipe-bomb',
    'explosion.propane',
    'explosion.car',
    'explosion.gas-tanks',
    'explosion.molotov',
    'explosion.toxic',
  ]) {
    const w = await world('blast-lab', true),
      d = explosionDef(id),
      at = { x: 0, z: -18 };
    const ids = [0, 0.5, 1].map(f =>
      spawnDummy(w, 'infected.dummy', { x: at.x + d.radius * f * (f === 1 ? 0.999 : 1), z: at.z }, { hp: 5000 }),
    );
    w.systems.explosions!.blast(id, at);
    [0, 0.5, 0.999].forEach((f, i) => {
      const expected = blastDamage(d, d.radius * f),
        dealt = 5000 - w.entities.get(ids[i])!.health.current;
      expect(Math.abs(dealt - expected), `${id} at ${f}`).toBeLessThanOrEqual(Math.max(0.02 * expected, 1e-6));
    });
  }
  const c = await world('blast-lab', true),
    behind = spawnDummy(c, 'infected.dummy', { x: -7, z: 0 }, { hp: 500 }),
    open = spawnDummy(c, 'infected.dummy', { x: -1.5, z: 3.5 }, { hp: 500 });
  const rail = c.systems.barricades!.spawn({
    id: 'blast-rail',
    groupId: 'g',
    a: { x: 2, z: 2 },
    b: { x: 4, z: 2 },
    height: 1,
    initialHp: 300,
  });
  c.systems.explosions!.blast('explosion.propane', { x: -4.5, z: 0 });
  expect(c.entities.get(behind)!.health.current).toBe(500);
  expect(c.entities.get(open)!.health.current).toBeLessThan(500);
  c.systems.explosions!.blast('explosion.propane', { x: 3, z: 0 });
  expect(c.entities.get(rail)!.health.current).toBeCloseTo(300 - (100 * (5 - 2)) / 5, 5);

  const h = await world('combat-arena', true),
    tanks = [-6, -3, 0, 3, 6].map(x => h.systems.hazards!.spawn('propane', { x, z: 8 }));
  h.systems.hazards!.hit(tanks[0], 100, 'bullet');
  step(h, 200);
  const blasts = events(h, 'hazard.exploded');
  expect(blasts.map(e => e.id)).toEqual(tanks);
  for (let i = 1; i < blasts.length; i++) {
    const dt = (blasts[i].tick - blasts[i - 1].tick) / 60;
    expect(dt).toBeGreaterThanOrEqual(0.15);
    expect(dt).toBeLessThanOrEqual(0.3);
  }
  const big = await world('combat-arena', true),
    stack = Array.from({ length: 14 }, (_, i) => big.systems.hazards!.spawn('propane', { x: i * 0.2, z: 8 }));
  big.systems.hazards!.hit(stack[0], 100, 'bullet');
  step(big, 240);
  const ticks = events(big, 'hazard.exploded').map(e => e.tick);
  expect(ticks).toHaveLength(14);
  for (const t of ticks) expect(ticks.filter(u => u >= t && u < t + 60).length).toBeLessThanOrEqual(8);

  const f = await world('combat-arena', true);
  f.systems.explosions!.blast('explosion.barrel', { x: 8, z: 8 });
  const fires = () => f.entities.values().filter(e => e.hazard?.kind === 'fire' && f.tick < e.hazard.activeUntil);
  expect(fires().length).toBeGreaterThan(0);
  step(f, 18 * 30 + 30 * 60 + 2);
  expect(fires()).toHaveLength(0);

  // Production L3 placement ownership: real player input hits the facade, then a blast opens nav/LOS.
  const { world: street, mission } = await loadMission('L3', 17);
  worlds.push(street);
  const destruction = street.systems.destruction!,
    house = destruction.objects.find(o => !o.protected && o.placement.assetId === 'bld.house-a')!;
  expect(house).toBeDefined();
  expect(destruction.objects.filter(o => !o.protected)).toHaveLength(4);
  const glass = house.parts.findIndex(p => p.id === 'window_front'),
    bounds = house.parts[glass].bounds;
  const local = [bounds.max[0] + 2, 1.2, (bounds.min[2] + bounds.max[2]) / 2],
    pos = rotate(local, house.home.q),
    dir = rotate([-1, 0, 0], house.home.q);
  move(street, house.home.p[0] + pos[0], house.home.p[2] + pos[2]);
  street.systems.combat!.damage.god = true;
  const pristine = destruction.snapshot();
  // A restored timeline can reach the same revision by breaking a different window: invalidate the view cache.
  const view = new DestructionView(),
    prototype = new Group(),
    geometry = new BoxGeometry(6.6, 3, 7).translate(0, 1.5, 0),
    material = new MeshBasicNodeMaterial();
  prototype.add(new Mesh(geometry, material));
  view.extract(house, prototype);
  const indices = () => {
    const arrays: number[][] = [];
    view.traverse(n => {
      if (n instanceof Mesh && n.geometry.index) arrays.push(Array.from(n.geometry.index.array));
    });
    return arrays;
  };
  const breakWindow = (name: string) => {
    const part = house.parts.findIndex(p => p.id === name);
    destruction.damage({ object: house, part, local: house.parts[part].bounds.min, distance: 0, normal: [0, 1, 0] }, 'weapon.handgun', 20);
    view.update(destruction);
  };
  breakWindow('window_left');
  const firstIndices = indices();
  destruction.restore(pristine);
  view.update(destruction);
  breakWindow('window_rearL');
  expect(indices(), 'same revision after restore draws the newly broken part').not.toEqual(firstIndices);
  view.dispose();
  geometry.dispose();
  material.dispose();
  destruction.restore(pristine);

  street.systems.combat!.setLoadout(['weapon.handgun'], ['weapon.grenade']);
  street.setInput({ aim: { x: dir[0], z: dir[2] }, aimSource: 'pointer', left: { down: true, held: true, up: false } });
  step(street, 40);
  street.clearInput();
  expect(house.state.revision, 'real handgun input reaches the placement').toBeGreaterThan(0);
  expect(house.state.hp[glass], 'window shatters').toBe(0);
  const fireAt = (weapon: string, local: number[], aim: number[], ticks: number) => {
    const p = rotate(local, house.home.q),
      d = rotate(aim, house.home.q);
    move(street, house.home.p[0] + p[0], house.home.p[2] + p[2]);
    street.systems.combat!.setLoadout([weapon], ['weapon.grenade']);
    street.setInput({ aim: { x: d[0], z: d[2] }, aimSource: 'pointer', left: { down: true, held: true, up: false } });
    step(street, ticks);
    street.clearInput();
  };
  destruction.restore(pristine);
  const markPart = house.parts.findIndex(p => p.role === 'structure');
  const markKind = (actionId: string) => {
    destruction.damage({ object: house, part: markPart, local: house.parts[markPart].bounds.min, distance: 0, normal: [0, 1, 0] }, actionId, 20);
    return house.state.marks.at(-1)!.kind;
  };
  expect(markKind('weapon.handgun'), 'handgun wall mark').toBe('hole');
  expect(markKind('weapon.army-mg'), 'army mg wall mark matches handgun').toBe('hole');
  destruction.restore(pristine);
  fireAt('weapon.shotgun', local, [-1, 0, 0], 25);
  expect(house.state.hp[glass], 'pellets shatter the exposed front window').toBe(0);
  const door = house.parts.findIndex(p => p.role === 'door'),
    db = house.parts[door].bounds;
  // The authored porch shell stands ahead of this recessed door; successive swings clear it first.
  fireAt('weapon.fire-axe', [db.max[0] + 1.2, 1.2, (db.min[2] + db.max[2]) / 2], [-1, 0, 0], 180);
  expect(house.state.hp[door], 'axe breaches a timber door').toBe(0);
  const mgPosition = rotate([-5, 1.2, 0], house.home.q),
    mgDirection = rotate([1, 0, 0], house.home.q);
  const origin = { x: house.home.p[0] + mgPosition[0], y: 1.2, z: house.home.p[2] + mgPosition[2] },
    direction = { x: mgDirection[0], y: 0, z: mgDirection[2] };
  const covered = destruction.trace(origin, direction, 3)!;
  expect(covered.object.id).toBe(house.id);
  expect(destruction.strike('weapon.army-mg', 20, origin, direction, 3), 'unrelated yard cover stops the round').toBe(false);
  const exposed = house.parts
    .filter(p => p.role === 'structure')
    .flatMap(p =>
      [0, 2].flatMap(axis =>
        [-1, 1].map(sign => {
          const at = p.bounds.min.map((v, i) => (v + p.bounds.max[i]) / 2);
          at[1] = 1.2;
          at[axis] = p.bounds[sign < 0 ? 'min' : 'max'][axis] + sign * 0.2;
          const way = [0, 0, 0];
          way[axis] = -sign;
          const a = rotate(at, house.home.q),
            d = rotate(way, house.home.q);
          return { origin: { x: house.home.p[0] + a[0], y: 1.2, z: house.home.p[2] + a[2] }, direction: { x: d[0], y: 0, z: d[2] } };
        }),
      ),
    )
    .find(ray => {
      const hit = destruction.trace(ray.origin, ray.direction, 2);
      return (
        hit &&
        hit.object.id === house.id &&
        house.parts[hit.part].role === 'structure' &&
        hit.distance > 0.05 &&
        street.systems.combat!.query.clearDistance(ray.origin, ray.direction, 2) >= hit.distance - 0.08
      );
    });
  expect(exposed, 'at least one surviving facade is exposed').toBeDefined();
  const thinWall = destruction.trace(exposed!.origin, exposed!.direction, 2)!;
  for (let i = 0; i < 60 && house.state.hp[thinWall.part] > 0; i++)
    destruction.strike('weapon.army-mg', 20, exposed!.origin, exposed!.direction, 2);
  expect(house.state.hp[thinWall.part], 'sustained MG fire chews a thin wall').toBe(0);
  expect(house.state.marks.length).toBeLessThanOrEqual(8);
  const initial = destruction.snapshot(),
    navBefore = street.systems.districts!.nav.cells.slice(),
    wallsBefore = street.systems.interactables!.walls.length;
  const checkpoint = mission.def.checkpoints[0];
  mission.checkpoint(checkpoint);
  street.systems.explosions!.blast(
    'explosion.rocket',
    { x: house.home.p[0], z: house.home.p[2] },
    { actionId: 'weapon.rocket-launcher', radius: 9 },
  );
  expect(house.state.collapsed).toBe(true);
  expect(house.parts.every((p, i) => p.role !== 'roof' || house.state.hp[i] === 0)).toBe(true);
  expect(street.systems.interactables!.walls.length).toBeLessThan(wallsBefore);
  expect(street.systems.districts!.nav.cells.some((v, i) => v === 1 && navBefore[i] === 0)).toBe(true);
  const destroyed = destruction.snapshot();
  mission.restore(checkpoint);
  expect(destruction.snapshot()).toEqual(initial);
  expect(street.systems.interactables!.walls.length).toBe(wallsBefore);
  street.systems.explosions!.blast(
    'explosion.rocket',
    { x: house.home.p[0], z: house.home.p[2] },
    { actionId: 'weapon.rocket-launcher', radius: 9 },
  );
  expect(destruction.snapshot()).toEqual(destroyed);
  destruction.rebuild();
  expect(destruction.snapshot()).toEqual(destroyed);
  const protectedObject = destruction.objects.find(o => o.protected)!;
  destruction.blast('weapon.rocket-launcher', { x: protectedObject.home.p[0], z: protectedObject.home.p[2] }, 20, 1e6);
  expect(protectedObject.state.revision).toBe(0);
  const car = destruction.objects.find(o => !o.protected && o.placement.destruction!.class === 'vehicle')!;
  destruction.blast('weapon.molotov', { x: car.home.p[0], z: car.home.p[2] }, 4, 10);
  expect(car.state.burning).toBeGreaterThan(0);
  expect(car.state.fireEntity).toBeDefined();
  const remainingBurn = car.state.burning;
  mission.checkpoint(checkpoint);
  street.tick += 600;
  mission.restore(checkpoint);
  expect(car.state.burning).toBe(remainingBurn);
  expect(
    street.entities.get(car.state.fireEntity!)!.hazard!.activeUntil,
    'restored fire survives the shifted checkpoint clock',
  ).toBeGreaterThan(street.tick);
  // Isolate fixed-tick fire from the mission director; no rendering or wall-clock timer participates.
  for (let tick = 0; tick < 310; tick++) {
    street.tick++;
    destruction.update();
  }
  expect(car.state.exploded).toBe(true);
  expect(car.state.burning).toBe(0);
  expect(street.systems.hazards!.debris.pieces.length).toBeLessThanOrEqual(32);
  street.systems.hazards!.debris.update(street.tick + 481);
  expect(street.systems.hazards!.debris.snapshot()).toHaveLength(0);

  destruction.restore(pristine);
  expect(destruction.impact(protectedObject.id, 'boss.gorilla.smash', 10000)).toBe(false);
  expect(destruction.impact(house.id, 'boss.gorilla.smash', 150)).toBe(true);
  expect(house.state.collapsed).toBe(true);
  destruction.restore(pristine);
  const vehiclePolicy = car.placement.destruction!;
  car.placement.destruction = { class: 'fuel-tank' };
  expect(destruction.impact(car.id, 'boss.mega.charge', 100)).toBe(true);
  expect(car.state.burning).toBe(60);
  for (let tick = 0; tick < 60; tick++) {
    street.tick++;
    destruction.update();
  }
  expect(car.state.exploded).toBe(true);
  const explosionRevision = car.state.revision;
  for (let tick = 0; tick < 60; tick++) {
    street.tick++;
    destruction.update();
  }
  expect(car.state.revision).toBe(explosionRevision);
  const fuelBody = street.systems.props!.items.find(p => p.id === car.id)!;
  expect(fuelBody.body.isEnabled(), 'exploded movable tank relinquishes its collider').toBe(false);
  destruction.restore(pristine);
  expect(fuelBody.body.isEnabled(), 'checkpoint restores the tank body').toBe(true);
  car.placement.destruction = vehiclePolicy;
  destruction.blast('weapon.molotov', { x: car.home.p[0], z: car.home.p[2] }, 4, 10);
  const tierFire = street.entities.get(car.state.fireEntity!)!;
  const state = destruction.snapshot();
  street.setTier(street.systems.districts!.composition.tier === 6 ? 5 : 6);
  expect(destruction.snapshot()).toEqual(state);
  expect(car.present, 'tier 6 removes this authored car placement').toBe(false);
  expect(tierFire.hazard!.activeUntil).toBe(street.tick);
  expect(destruction.impact(car.id, 'boss.mega.charge', 10000), 'inactive tiers cannot take damage').toBe(false);
  expect(destruction.snapshot()).toEqual(state);
  street.setTier(5);
  expect(car.present).toBe(true);
  expect(tierFire.hazard!.activeUntil).toBeGreaterThan(street.tick);
  // A fire and a queued blast can outlive the physics chunk that owned the car.
  destruction.restore(pristine);
  const streamed = street.systems.props!.items.find(p => p.id === car.id)!;
  const streamedState = street.systems.props!.chunkState(streamed.entityId)!;
  destruction.blast('weapon.rocket-launcher', { x: car.home.p[0], z: car.home.p[2] }, 4, 3000, 5);
  street.systems.props!.unloadChunk(streamed.entityId);
  expect(streamed.body.isValid()).toBe(false);
  expect(() => {
    for (let tick = 0; tick < 310; tick++) {
      street.tick++;
      destruction.update();
    }
  }).not.toThrow();
  expect(car.state.exploded).toBe(true);
  street.systems.props!.loadChunk(streamed.entityId, streamedState);
  const reloaded = street.systems.props!.items.find(p => p.id === car.id)!;
  expect(reloaded.body.isValid()).toBe(true);
  destruction.update();
  expect(destruction.pose(car)).toBe(reloaded.pose);
  destruction.restore(pristine);
  verifyDestructionRollout();
});

test('look-l6-l9 physical decor: L6 pushable decor blocks via PropSystem without changing static nav/colliders, a re-preparation adds none, L9 has none; L10 crossing scenes stay clear and grounded', async () => {
  // New baked ground overlays must enter the shared layer graph, including exact-height ties.
  const { groundPriorities, groundConflicts, groundGroup } = await import('../../tools/layouts/ground-layers');
  const triangles = [0, 0.0002, 0.0002].map((y, i) => ({
    id: String(i),
    material: `m${i}`,
    y,
    points: [
      [0, 0],
      [0, 2],
      [2, 0],
    ] as [number, number][],
  }));
  const ranks = groundPriorities(triangles);
  expect(triangles.map(t => ranks.get(groundGroup(t)))).toEqual([0, 1, 2]);
  expect(groundConflicts(triangles)).toHaveLength(3);
  expect(
    groundConflicts([
      triangles[0],
      {
        ...triangles[1],
        points: [
          [3, 0],
          [3, 2],
          [5, 0],
        ],
      },
    ]),
  ).toHaveLength(0);
  const ramps = triangles.map(t => ({ ...t, slope: [0.15, -0.05] as [number, number] }));
  expect(groundConflicts(ramps)).toHaveLength(3);
  const rampRanks = groundPriorities(ramps);
  expect(ramps.map(t => rampRanks.get(groundGroup(t)))).toEqual([0, 1, 2]);
  expect(groundConflicts([ramps[0], { ...ramps[1], slope: [0.25, -0.05] }])).toHaveLength(0);
  const { readdirSync } = await import('node:fs');
  const { execFileSync } = await import('node:child_process');
  // Decode the real GLBs outside Vitest's module transformer. The same CLI is
  // usable after any authoring tool, including the separately generated W6.
  const paths = readdirSync('public/assets/layouts')
    .filter(p => /\.(base|w\d+)\.glb$/.test(p))
    .map(p => `public/assets/layouts/${p}`);
  expect(() =>
    execFileSync(process.execPath, ['--import', 'tsx', 'tools/layouts/audit-ground.ts', ...paths, '--together', '--check'], {
      timeout: 45_000,
      stdio: 'pipe',
    }),
  ).not.toThrow();
  const { groundDepth, groundLayers } = await import('../../src/render/GroundLayers');
  const { MeshBasicNodeMaterial } = await import('three/webgpu');
  const depth = groundDepth(new MeshBasicNodeMaterial(), groundLayers.puddle);
  expect([depth.polygonOffset, depth.polygonOffsetFactor, depth.polygonOffsetUnits]).toEqual([true, 0, -56]);
  const { staticBatch, staticBatchSharingKey } = await import('../../src/render/assets/staticBatch');
  const { Group, Mesh, PlaneGeometry } = await import('three/webgpu');
  const source = new Group(),
    a = groundDepth(new MeshBasicNodeMaterial(), 0),
    b = groundDepth(new MeshBasicNodeMaterial(), 1);
  expect(staticBatchSharingKey('static-body', a)).not.toBe(staticBatchSharingKey('static-body', b));
  const geometry = new PlaneGeometry(2, 2);
  source.add(new Mesh(geometry, a), new Mesh(geometry, b));
  const batched = staticBatch(source, true);
  expect(
    batched.children.map(o => (o as import('three').Mesh).material).map(m => (m as import('three').Material).userData.groundLayer),
  ).toEqual([0, 1]);
  for (const o of batched.children) {
    const mesh = o as import('three').Mesh;
    mesh.geometry.dispose();
    (mesh.material as import('three').Material).dispose();
  }
  geometry.dispose();
  a.dispose();
  b.dispose();
  depth.dispose();

  const { DistrictWorld } = await import('../../src/sim/world/DistrictWorld');
  const { compositions } = await import('../../src/content/compositions');
  const { districtDecor } = await import('../../src/sim/district/decor');
  const layout = (await import('../../public/assets/layouts/D-SUBWAY.layout.json', { with: { type: 'json' } })).default;
  const build = (skip: boolean) => {
    const copy = structuredClone(layout) as unknown as { geometryHash: string };
    if (skip) copy.geometryHash = 'scene-lab';
    return new DistrictWorld(compositions.L6, [copy as never], 1);
  };
  const plain = build(true),
    dressed = build(false),
    d = dressed.districts[0],
    p = plain.districts[0];
  expect(d.decay.placements.filter(q => q.decor).length).toBeGreaterThan(60);
  expect(dressed.nav.hash).toBe(plain.nav.hash);
  expect(d.decay.colliders).toEqual(p.decay.colliders);
  const plainPushables = new Set(p.pushables.map(q => q.id));
  const decorPushables = d.pushables.filter(q => !plainPushables.has(q.id));
  expect(decorPushables.length).toBeGreaterThan(40);
  expect(decorPushables.every(q => q.decor)).toBe(true);
  expect(
    new DistrictWorld(
      compositions.L6,
      dressed.districts.map(x => x.layout),
      1,
    ).districts[0].decay.placements.length,
  ).toBe(d.decay.placements.length);
  expect(districtDecor('D-CROSSING', [])).toEqual([]);

  // r9-l10pace (vqa58 "minutes of empty dark grass"): L10 crossing scenes. The belt keeps its pieces; the scenes are
  // deterministic, lit, clear of the walked line, roads, encounter slots (lane-shifted groups: their x band at any z) and the
  // console; tall pieces are solids, small ones render-only except the movable camp chairs; nothing intersects an existing solid; all stand on the ground.
  const { cureCrossingLines, cureCrossingStories, crossingScenesBlock } = await import('../../src/levels/L10/crossingStories');
  const { cureRoadsideBelt } = await import('../../src/levels/L10/roadsideBelt');
  const { cure } = await import('../../src/levels/L10/district');
  const { cureEncounters, curePaceEncounters, cureEncounterSlots, cureMedkits, cureConvoyBarrels, cureConvoyCrates } = await import(
    '../../src/levels/L10/encounters'
  );
  const farmGroups = [...cureEncounters, ...curePaceEncounters].filter(
    g => g.region === 'crash-outskirts' || g.region === 'residential-fringe',
  );
  const farmTypes = [...new Set(farmGroups.map(g => g.type).filter(Boolean))].sort();
  expect(farmTypes).toEqual(['barn-defense', 'field-horde', 'lone-pursuer'].sort());
  expect(cureEncounters.find(g => g.id === 'depot-alpha')?.type).toBe('alpha-ambush');
  const depot = cureEncounters.find(g => g.id === 'depot-alpha')!;
  expect(cureEncounterSlots(depot).filter(s => s.archetype === 'infected.alpha')).toHaveLength(1);
  expect(cureMedkits.find(k => k.id === 'industrial-service')?.at).toEqual([857, -55]);
  const dispersalBeats = curePaceEncounters.filter(g => g.setPiece);
  // A checkpoint captured during the billboard fall must preserve its phase
  // when the simulation clock has advanced before restore.
  const { LevelTenEncounters } = await import('../../src/levels/L10/LevelTenEncounters');
  const clockWorld = {
    tick: 1000,
    events: { on: () => {} },
    systems: { infected: null },
  } as unknown as import('../../src/sim/root/SimWorld').SimWorld;
  const encounterClock = new LevelTenEncounters(clockWorld);
  encounterClock.state.billboardFallAt = 970;
  encounterClock.state.hospitalOpenAt = 985;
  const encounterSnapshot = encounterClock.snapshot();
  clockWorld.tick = 1600;
  const { rebaseTicks } = await import('../../src/core/ticks');
  rebaseTicks(encounterSnapshot, encounterClock.ticks, 600); // what restoreSeams does with the seam's descriptor
  encounterClock.restore(encounterSnapshot);
  expect(encounterClock.state.billboardFallAt).toBe(1570);
  expect(encounterClock.state.hospitalOpenAt).toBe(1585);
  // PO 2026-11-30 (farmstead "no zombie"): hunters lost far behind her out of frame leave the route budget; their slot retires.
  const body = (id: number, x: number) => ({ id, transform: { x, z: 0 }, health: { current: 10 }, infected: {} });
  const strays = [body(7, 730), body(8, 850), body(9, 930), body(10, 854), body(11, 845)],
    released: number[] = [];
  const strayPlayer = { transform: { x: 870, z: 0 } };
  const strayWorld = {
    tick: 0,
    events: { on: () => {} },
    entities: { get: () => strayPlayer },
    systems: { infected: { active: strays, director: { unwatched: (at: { x: number }) => at.x !== strayPlayer.transform.x - 25 }, release: (e: { id: number }) => released.push(e.id) } },
  } as unknown as import('../../src/sim/root/SimWorld').SimWorld;
  const strayEncounters = new LevelTenEncounters(strayWorld);
  strayEncounters.state.spawned = { 'farmhouse-defense:3:0': 7, 'farmhouse-defense:4:0': 8 };
  l10Internals(strayEncounters).releaseLostStragglers();
  expect(released, 'farm hunters beyond 18 m retire only behind her and outside the frame').toEqual([7, 8]);
  released.length = 0;
  strays.push(body(12, 850));
  strayEncounters.state.spawned['service-yard-stragglers:infected.runner:0:0'] = 12;
  strayPlayer.transform.x += 1200;
  for (const stray of strays) stray.transform.x += 1200;
  l10Internals(strayEncounters).releaseLostStragglers();
  expect(released, 'outside the farm only its new cohort keeps the short retirement distance').toEqual([7, 12]);
  expect(strayEncounters.state.spawned['service-yard-stragglers:infected.runner:0:0']).toBe(-1);
  expect(strayEncounters.state.spawned['farmhouse-defense:3:0']).toBe(-1);
  expect(dispersalBeats.map(g => g.setPiece)).toEqual([
    'quarantine-gate',
    'propaganda-billboard',
    'scarecrow-field',
    'burning-convoy',
    'dark-underpass',
    'field-hospital',
  ]);
  for (const group of dispersalBeats) expect(cureEncounterSlots(group).length, `${group.id} has a fight`).toBeGreaterThan(0);
  const corridor = (await import('../../src/levels/L10/district')).cure.regions[5].route;
  for (const group of dispersalBeats) {
    const nearest = Math.min(
      ...corridor.slice(1).map((b, i) => {
        const a = corridor[i],
          dx = b[0] - a[0],
          dz = b[1] - a[1],
          t = Math.max(0, Math.min(1, ((group.at[0] - a[0]) * dx + (group.at[1] - a[1]) * dz) / (dx * dx + dz * dz)));
        return Math.hypot(group.at[0] - (a[0] + t * dx), group.at[1] - (a[1] + t * dz));
      }),
    );
    expect(nearest, `${group.id} is staged on the skilled corridor`).toBeLessThan(5);
  }
  expect(farmGroups.reduce((sum, g) => sum + cureEncounterSlots(g).filter(s => s.archetype !== 'infected.dog').length, 0)).toBe(18);
  const { placementColliders } = await import('../../src/content/districts/placementColliders');
  const { walkThroughObjects } = await import('../../src/data/objectCollision');
  type P = [number, number];
  const cureLayout = (await import('../../public/assets/layouts/D-CURE.layout.json', { with: { type: 'json' } }))
    .default as unknown as import('../../src/content/districts/types').DistrictLayout;
  const { levelTenLayouts } = await import('../../src/levels/L10/layout');
  const assembled = new DistrictWorld(compositions.L10, levelTenLayouts([cureLayout]), 42);
  const heights = assembled.groundHeights(),
    nav = assembled.nav;
  let groundMismatches = 0;
  for (let i = 0; i < nav.cells.length; i++)
    if (nav.cells[i]) {
      const x = nav.min[0] + ((i % nav.width) + 0.5) * nav.cellSize,
        z = nav.min[1] + (Math.floor(i / nav.width) + 0.5) * nav.cellSize;
      if (heights[i] !== Math.fround(assembled.groundHeight(x, z))) groundMismatches++;
    }
  expect(groundMismatches, 'rasterized L10 supports and slabs match every exact nav-cell query').toBe(0);
  const actualFarm = assembled.districts[0].layout.placements;
  const chairs = actualFarm.filter(p => p.assetId === 'prop.folding-chair');
  expect(chairs.length, 'L10 route dressing includes reachable folding chairs').toBeGreaterThan(0);
  for (const chair of chairs) {
    expect(chair.decor, `${chair.id} enters the shared movable-prop mechanism`).toBeFalsy();
    expect(chair.fixed, `${chair.id} is not pinned in place`).toBeFalsy();
    expect(assembled.districts[0].pushables.some(p => p.id === chair.id), `${chair.id} has a pushable body`).toBe(true);
    expect(
      assembled.districts[0].decay.colliders.some(c => c.id === chair.id || c.id.startsWith(`${chair.id}/`)),
      `${chair.id} does not retain a static collider alongside its movable body`,
    ).toBe(false);
  }
  const { world: chairWorld } = await loadMission('L10', 17);
  worlds.push(chairWorld);
  const pushedChair = chairWorld.systems.props!.items.find(item => item.assetId === 'prop.folding-chair');
  expect(pushedChair, 'L10 installs its chairs through the ordinary prop system').toBeDefined();
  expect(chairWorld.systems.props!.navWalls.has(pushedChair!.entityId), 'a resting chair blocks infected navigation').toBe(true);
  const courier = chairWorld.entities.get(1)!;
  Object.assign(courier.transform, { x: pushedChair!.pose.p[0] - 0.6, z: pushedChair!.pose.p[2] });
  chairWorld.physics.playerBody!.setTranslation(courier.transform, true);
  chairWorld.physics.world!.propagateModifiedBodyPositionsToColliders();
  chairWorld.physics.world!.step();
  chairWorld.systems.props!.pushSpeed({ ...chairWorld.inputFrame, move: { x: 1, z: 0 } });
  expect(pushedChair!.body.linvel().x, 'walking into the L10 chair moves it through shared push physics').toBeGreaterThan(0);
  expect(
    actualFarm.some(p => p.id === 'l10-setpiece-sinkhole-bowl' && p.assetId === 'decay.crater'),
    'beat 7 uses the ground-cut crater asset',
  ).toBe(true);
  expect(
    actualFarm.some(p => p.id === 'l10-setpiece-sinkhole-detour-rail'),
    'the narrow rim route has a solid outer rail',
  ).toBe(true);
  expect(
    actualFarm.some(p => p.id.startsWith('l10-setpiece-underpass-') || p.assetId === 'prop.l10-underpass'),
    'the old overhead underpass dressing is removed',
  ).toBe(false);
  const sinkholeReachable = nav.flood([1298, 95]);
  expect(nav.walkable([1310, 82]), 'the collapsed road surface is excluded from foot navigation').toBe(false);
  expect(sinkholeReachable[nav.index(1322, 95)], 'the authored corridor reconnects around the sinkhole rim').toBe(1);
  expect(nav.walkable([1310, 74]), 'the one-lane southern rim detour remains passable').toBe(true);
  expect(nav.walkable([1310, 72]), 'the south rail bounds the detour lane').toBe(false);
  expect(assembled.groundHeight(1310, 82), 'the floor support remains beneath the visual pit').toBe(0);
  expect(JSON.stringify((await import('../../src/levels/L10/district')).cure.regions[5].route)).toContain(
    '[1290,95],[1294,95],[1290,74],[1302,74],[1326,74]',
  );
  const routeProps = [
    'evac-bus-open',
    'evac-car-east',
    'evac-car-west',
    'evac-suitcases',
    'evac-child-bike',
    'evac-wait-sign',
    'gate-wreck-west',
    'gate-barricade-north',
    'gate-barricade-south',
    'downed-power-line',
    'crashed-helicopter',
    'convoy-oil-drums',
    'convoy-log',
    'convoy-roadblock-0',
    'convoy-roadblock-1',
    'overpass-rubble-west',
    'overpass-rubble-east',
    'hospital-fence-west',
    'hospital-fence-east',
    'complex-searchlight',
  ];
  for (const id of ['reyes-handset', 'medic-recorder']) {
    const radio = actualFarm.find(item => item.id === `l10-setpiece-${id}`)!;
    expect(radio.decorSolid, `${id} is authored as a route story prop`).toBe(true);
    expect(
      placementColliders([radio], assembled.districts[0].layout.colliders).some(
        c => c.id === radio.id || c.id.startsWith(`${radio.id}/`),
      ),
      `${id} is walk-through litter with no physical collider`,
    ).toBe(false);
  }
  for (const id of routeProps) {
    const p = actualFarm.find(item => item.id === `l10-setpiece-${id}`);
    expect(p, `${id} is in the district placement pipeline`).toBeDefined();
    expect(p!.decorSolid, `${id} is authored as a solid prop`).toBe(true);
    expect(
      placementColliders([p!], assembled.districts[0].layout.colliders).some(c => c.id === p!.id || c.id.startsWith(`${p!.id}/`)),
      `${id} has its own physical collider`,
    ).toBe(true);
  }
  for (const id of ['l10-setpiece-overpass-throwable', 'l10-setpiece-overpass-throwable-north', 'l10-setpiece-overpass-throwable-south'])
    expect(
      assembled.districts[0].pushables.some(p => p.id === id),
      `${id} has a movable physics body`,
    ).toBe(true);
  for (const p of actualFarm.filter(item => item.id.startsWith('l10-setpiece-'))) {
    const movableThrowable = /^l10-setpiece-overpass-throwable(-north|-south)?$/.test(p.id);
    expect(p.decorSolid || movableThrowable, `${p.id} blocks the courier`).toBe(true);
    const colliders = placementColliders([p], assembled.districts[0].layout.colliders);
    const authored = assembled.districts[0].layout.colliders;
    const supported =
      walkThroughObjects.has(p.assetId) ||
      colliders.some(c => c.id === p.id || c.id.startsWith(`${p.id}/`)) ||
      (p.id === 'l10-setpiece-gate-gantry' &&
        ['left', 'right'].every(side => authored.some(c => c.id.startsWith(`${p.id}-${side}-post/solid`)))) ||
      (p.id === 'l10-setpiece-sinkhole-bowl' && authored.some(c => c.id === 'l10-setpiece-sinkhole-bowl/solid')) ||
      (movableThrowable && assembled.districts[0].pushables.some(prop => prop.id === p.id));
    expect(supported, `${p.id} has an authored physical collider`).toBe(true);
  }
  for (const beat of dispersalBeats)
    expect(
      actualFarm.some(
        p =>
          p.id ===
          `l10-setpiece-${beat.setPiece === 'quarantine-gate' ? 'gate-gantry' : beat.setPiece === 'propaganda-billboard' ? 'billboard-frame' : beat.setPiece === 'scarecrow-field' ? 'scarecrow-0' : beat.setPiece === 'burning-convoy' ? 'convoy-truck-a' : beat.setPiece === 'dark-underpass' ? 'sinkhole-bowl' : 'hospital-tent-0'}`,
      ),
      `${beat.setPiece} has fixed district dressing`,
    ).toBe(true);
  for (const [x, z] of [...cureConvoyBarrels, ...cureConvoyCrates])
    for (const [dx, dz] of [
      [0, 0],
      [0.6, 0],
      [-0.6, 0],
      [0, 0.6],
      [0, -0.6],
    ]) {
      const column = Math.floor((x + dx - nav.min[0]) / nav.cellSize),
        row = Math.floor((z + dz - nav.min[1]) / nav.cellSize);
      expect(nav.cells[row * nav.width + column], `convoy barrel at ${x},${z} has clear ground`).toBe(1);
    }
  expect(actualFarm.filter(p => p.assetId === 'veg.corn-block').length).toBeGreaterThan(100);
  for (const [x, z] of [
    [826, 49],
    [869, -15],
    [1216, 62],
    [1333, 55],
  ]) {
    expect(
      actualFarm.some(p => p.id.startsWith('decor-cure-route-corn-') && Math.hypot(p.position[0] - x, p.position[2] - z) < 25),
      `crop edge near QA route ${x}`,
    ).toBe(true);
  }
  expect(actualFarm.some(p => p.id.startsWith('decor-cure-vignette-'))).toBe(true);
  expect(actualFarm.filter(p => p.id.startsWith('l10-barn-grave-'))).toHaveLength(3);
  expect(actualFarm.some(p => p.id === 'l10-find-farm-barn')).toBe(true);
  expect(
    new DistrictWorld(
      compositions.L10,
      assembled.districts.map(d => d.layout),
      42,
    ).districts[0].layout.placements,
  ).toHaveLength(actualFarm.length);
  const belt = cureRoadsideBelt(cureLayout.placements),
    stories = cureCrossingStories([...cureLayout.placements, ...belt]);
  expect(cureCrossingStories([...cureLayout.placements, ...belt])).toEqual(stories);
  const { cureForecourtDecor } = await import('../../src/levels/L10/forecourts');
  const apron = cureForecourtDecor([...cureLayout.placements, ...belt, ...stories]);
  const { clearFarmFromRoads, clearFarmFromSurfaces, cureFarmDecor, cureRoadsideFarmDecor, cureSouthernFieldDecor } = await import(
    '../../src/levels/L10/farmLayout'
  );
  const farm = cureFarmDecor([...cureLayout.placements, ...belt, ...stories, ...apron]);
  expect(farm.filter(p => p.assetId === 'veg.corn-block').length).toBeGreaterThan(100);
  const { cureVignetteCatalogue, cureVignettes } = await import('../../src/levels/L10/vignettes');
  const vignettes = cureVignettes([...cureLayout.placements, ...belt, ...stories, ...apron, ...farm]);
  const { cureEvacuationLane } = await import('../../src/levels/L10/vignettes');
  const clearedFarm = clearFarmFromSurfaces(farm, cureEvacuationLane(vignettes));
  expect(clearedFarm.filter(p => p.assetId === 'veg.corn-block').length).toBeGreaterThan(100);
  expect(clearedFarm.filter(p => p.assetId !== 'veg.corn-block').map(p => [p.id, p.assetId])).toEqual(
    farm.filter(p => p.assetId !== 'veg.corn-block').map(p => [p.id, p.assetId]),
  );
  expect(clearedFarm.filter(p => p.assetId !== 'veg.corn-block' && !p.id.startsWith('decor-cure-farm-field-'))).toEqual(
    farm.filter(p => p.assetId !== 'veg.corn-block' && !p.id.startsWith('decor-cure-farm-field-')),
  );
  const southernField = cureSouthernFieldDecor([...cureLayout.placements, ...belt, ...stories, ...apron, ...farm, ...vignettes]);
  const roadsideFarm = cureRoadsideFarmDecor([...cureLayout.placements, ...belt, ...stories, ...apron, ...farm, ...vignettes]);
  expect(
    roadsideFarm.filter(p => (p.position[0] >= 802 && p.position[0] <= 897) || (p.position[0] >= 1117 && p.position[0] <= 1397)).length,
  ).toBeGreaterThan(0);
  expect(southernField.some(p => p.assetId === 'veg.corn-block' && p.position[2] < -100)).toBe(true);
  // Last step: pieces on a road lane slide off it (placement sweep, PO L10 6cfd8e02); it moves pieces in place, so it gets a copy.
  const { clearDecorFromLanes } = await import('../../src/levels/L10/decor');
  expect(districtDecor('D-CURE', cureLayout.placements)).toEqual(
    clearDecorFromLanes(
      structuredClone(clearFarmFromRoads([...belt, ...stories, ...apron, ...clearedFarm, ...roadsideFarm, ...vignettes, ...southernField])),
    ),
  );
  expect(cureVignettes([...cureLayout.placements, ...belt, ...stories, ...apron, ...farm])).toEqual(vignettes);
  expect(cureVignetteCatalogue.every(v => v.pieces.length >= 3 && v.pieces.length <= 8)).toBe(true);
  const vignetteGroups = new Set(vignettes.map(p => p.id.replace(/-\d+$/, '')));
  expect(vignetteGroups.size).toBeGreaterThanOrEqual(85);
  expect(vignettes.every(p => p.decor && p.fixed)).toBe(true);
  const farmOverlaps = vignettes.flatMap(p =>
    clearedFarm
      .filter(
        q =>
          p.visualAabb.min[0] < q.visualAabb.max[0] &&
          p.visualAabb.max[0] > q.visualAabb.min[0] &&
          p.visualAabb.min[2] < q.visualAabb.max[2] &&
          p.visualAabb.max[2] > q.visualAabb.min[2],
      )
      .map(q => [p.id, q.id]),
  );
  expect(farmOverlaps, 'vignette footprints must clear corn and farm structures').toEqual([]);
  expect(placementColliders(vignettes, []).every(c => c.aabb.physicsOnly)).toBe(true);
  const { cureVignetteDecals, cureWallMessages } = await import('../../src/levels/L10/vignettes');
  const { DistrictDecals } = await import('../../src/render/district/DistrictDecals');
  const { DataTexture } = await import('three/webgpu');
  const rows = cureVignetteDecals(vignettes),
    paint = rows.filter(r => !r.ground),
    casings = rows.filter(r => r.cell === 12);
  expect(paint).toHaveLength(35);
  expect(casings.filter(r => r.highOnly)).toHaveLength(casings.length / 2);
  expect(cureWallMessages).toEqual(['HELP: 3 INSIDE', 'AUTHORIZED PERSONNEL ONLY: BIOHAZARD LEVEL 4']);
  expect(paint.every(r => r.cell === 0 || r.cell === 1)).toBe(true);
  const serviceLane = cureEvacuationLane(vignettes);
  expect(serviceLane).toHaveLength(3);
  expect(serviceLane.every(s => s.surface === 'asphalt')).toBe(true);
  expect(serviceLane[0].polygon[2][0] - serviceLane[0].polygon[0][0]).toBeGreaterThan(128);
  const sample = casings[0],
    pair = casings.filter(r => r.scene === sample.scene);
  const decals = new DistrictDecals(pair, new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1));
  const focus = { x: sample.position[0], z: sample.position[2] };
  decals.update(focus, false);
  expect(decals.visibleIds()).toHaveLength(2);
  decals.update(focus, true);
  expect(decals.visibleIds()).toHaveLength(1);
  decals.update({ x: 0, z: 0 }, true);
  expect(decals.visibleIds()).toHaveLength(0);
  decals.dispose();
  const roofRows = cureVignetteDecals(actualFarm).filter(row => row.roof);
  const roofDecal = new DistrictDecals(roofRows, new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1));
  const roofFocus = { x: 761, z: -26 };
  roofDecal.update(roofFocus, false);
  expect(roofDecal.visibleIds()).toContain('l10-barn-help-roof');
  roofDecal.update(roofFocus, false, true);
  expect(roofDecal.visibleIds()).not.toContain('l10-barn-help-roof');
  expect(roofDecal.children.slice(1).every(child => !child.visible)).toBe(true);
  roofDecal.update(roofFocus, false, false);
  expect(roofDecal.visibleIds()).toContain('l10-barn-help-roof');
  roofDecal.dispose();

  expect(apron.some(p => p.position[0] > 1437 && p.roadLife)).toBe(true);
  expect(stories.filter(q => q.fieldLight).length).toBeGreaterThan(60);
  for (const li of cureCrossingLines.keys())
    expect(stories.some(q => q.id.startsWith(`decor-cure-cross-${li}-`) && q.fieldLight)).toBe(true);
  expect(stories.some(q => q.id.includes('-hero-r4-command'))).toBe(true);
  expect(stories.some(q => q.id.includes('-hero-r4-evac'))).toBe(true);
  expect(stories.some(q => q.id.includes('-hero-r6-triage'))).toBe(true);
  const seg = (q: P, a: P, b: P) => {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      l = dx * dx + dz * dz,
      t = l ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dz) / l)) : 0;
    return Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dz);
  };
  const dist = (q: P, line: readonly P[]) => Math.min(...line.slice(1).map((b, i) => seg(q, line[i], b)));
  const roads: P[][] = [
    ...cure.regions.map(r => r.route),
    ...cure.detours.map(r => r.route),
    [cure.regions[5].route[1], cure.anchors['corridor-breach'], cure.anchors['r6-r7-seam'], cure.regions[6].route[5]],
  ];
  const shifted = (e: { id: string }) => e.id.includes('-direct-') || e.id.startsWith('corridor-');
  const slotsOf = (e: (typeof cureEncounters)[number]) => cureEncounterSlots(e);
  const slots = cureEncounters.filter(e => !e.assault && !shifted(e)).flatMap(slotsOf),
    laneSlots = cureEncounters.filter(shifted).flatMap(slotsOf);
  const consoleAt = cure.anchors['cure-console'];
  for (const q of stories) {
    const a = q.visualAabb,
      line = cureCrossingLines[Number(q.id.split('-')[3])].line;
    for (const c of [
      [a.min[0], a.min[2]],
      [a.min[0], a.max[2]],
      [a.max[0], a.min[2]],
      [a.max[0], a.max[2]],
    ] as P[]) {
      expect(dist(c, line)).toBeGreaterThanOrEqual(3.2);
      for (const r of roads) expect(dist(c, r)).toBeGreaterThanOrEqual(8);
    }
    expect(Math.hypot(q.position[0] - consoleAt[0], q.position[2] - consoleAt[1])).toBeGreaterThan(100);
    expect(slots.some(s => s.x > a.min[0] - 4 && s.x < a.max[0] + 4 && s.z > a.min[2] - 4 && s.z < a.max[2] + 4)).toBe(false);
    expect(laneSlots.some(s => s.x > a.min[0] - 4 && s.x < a.max[0] + 4)).toBe(false);
    expect(
      cureLayout.colliders.some(
        c =>
          !c.walkable &&
          c.aabb.max[1] > 0.05 &&
          a.min[0] < c.aabb.max[0] &&
          a.max[0] > c.aabb.min[0] &&
          a.min[2] < c.aabb.max[2] &&
          a.max[2] > c.aabb.min[2],
      ),
    ).toBe(false);
  }
  const solids = stories.filter(q => q.decorSolid);
  const movableChairs = stories.filter(q => q.assetId === 'prop.folding-chair');
  expect(movableChairs.length).toBeGreaterThan(0);
  expect(stories.every(q => q.decor || q.assetId === 'prop.folding-chair')).toBe(true);
  expect(movableChairs.every(q => !q.decor && q.decorSolid && !q.fixed)).toBe(true);
  expect(solids.length > 40).toBe(crossingScenesBlock);
  const { pushableProps } = await import('../../src/data/pushableProps');
  const smallStory = stories.filter(q => !q.decorSolid && q.assetId !== 'prop.folding-chair'),
    walkStory = smallStory.filter(q => walkThroughObjects.has(q.assetId)),
    physicalStory = smallStory.filter(q => !walkThroughObjects.has(q.assetId));
  expect(placementColliders(walkStory, [])).toEqual([]);
  const storyColliders = placementColliders(physicalStory, []),
    storyIds = new Set(storyColliders.map(c => c.id.split('/')[0]));
  expect(storyColliders.every(c => c.aabb.physicsOnly)).toBe(true);
  expect(physicalStory.every(q => storyIds.has(q.id) || !!pushableProps[q.assetId])).toBe(true);
  expect(physicalStory.some(q => !!pushableProps[q.assetId]), 'story crates/pallets enter the movable-prop path').toBe(true);
  const solidColliders = placementColliders(solids.filter(q => q.assetId !== 'prop.folding-chair'), []),
    solidIds = new Set(solidColliders.map(c => c.id.split('/')[0]));
  // Physics-only: they stop the courier but are no AI nav wall (qa:accept L10-03: nav solids starved the corridor-breach group).
  expect(solidColliders.every(c => c.aabb.physicsOnly)).toBe(true);
  expect(solids.filter(q => q.assetId !== 'prop.folding-chair').every(q => solidIds.has(q.id))).toBe(true);
  expect(movableChairs.every(q => !solidIds.has(q.id)), 'chairs use movable bodies instead of static scene colliders').toBe(true);
  // Ground under each piece without the scenes (a sandbag pallet carries its own 25 cm walkable deck).
  const bare = new DistrictWorld(compositions.L10, [{ ...cureLayout, placements: [...cureLayout.placements, ...belt] }], 32);
  for (const q of stories)
    for (const [x, z] of [
      [q.visualAabb.min[0], q.visualAabb.min[2]],
      [q.visualAabb.max[0], q.visualAabb.max[2]],
    ])
      expect(Math.abs(bare.groundHeight(x, z))).toBeLessThan(0.05);
  const platform = cureLayout.placements.find(q => q.assetId === 'kit.dispersal-platform')!;
  const [px, , pz] = platform.position;
  expect(bare.pavingHeight(px, pz)).toBeCloseTo(3.08);
  expect(bare.supportBelow(px, pz, 0), 'a ground-level infected under the deck stays below it').toBe(0);
  expect(bare.supportBelow(px + 8.1, pz, 0), 'the lowest stair tread remains a valid first step').toBeCloseTo(0.1);
  const { heightRouteWaypoint } = await import('../../src/sim/ai/infected/InfectedSystem');
  const waypoint = heightRouteWaypoint(bare, { transform: { x: px + 10, y: 0.7, z: pz, yaw: 0 } } as never, { x: px, y: 3.78, z: pz });
  expect(waypoint?.x).toBeCloseTo(px + 8.07, 1);
  const chase = await world('survivor', true);
  chase.systems.districts = bare;
  chase.enableInfected();
  const infected = chase.systems.infected!,
    walker = chase.entities.get(infected.spawn('infected.runner', { x: px + 10, z: pz }, { state: 'chase' }))!;
  for (let tick = 0; tick < 2400; tick++) {
    infected.seek(walker, { x: px, y: 3.78, z: pz });
    walker.transform.y = 0.7 + bare.supportBelow(walker.transform.x, walker.transform.z, walker.transform.y - 0.7);
    chase.tick++;
  }
  expect(walker.transform.y, 'a pursuer must walk all the way up the stairs onto the deck').toBeCloseTo(3.78);
}, 60_000);
