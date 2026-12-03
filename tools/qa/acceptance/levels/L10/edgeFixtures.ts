/** Owns level-specific controlled fixture inputs and their acceptance evidence. */
import { runLevel } from '../../../../sim-runner/levels';
import { loadLevel } from '../../../../sim-runner/load';
import { preset } from '../../../../../src/sim/progression/Campaign';
import type { Tier } from '../../../accept/probe';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import { relocatePlayer } from '../../../../../src/sim/missions/kit/placement';
import { cure } from '../../../../../src/levels/L10/district';
import { cureWeaponPickups } from '../../../../../src/levels/L10/encounters';
import { emptyInput } from '../../../../../src/core/InputFrame';
import { transactArsenal } from '../../../../../src/sim/progression/arsenal';
import { l10EncountersOf } from '../../../../../src/levels/L10/services';
type Add = (id: string, clause: string, value: unknown, target: string, pass: boolean | undefined) => void;
export async function edgeFixtures(tier: Tier, add: Add, observations: Record<string, unknown>): Promise<void> {
  const campaign = preset('L10-default');
  campaign.settings.quality = tier;
  const world = await loadLevel('L10', 1, campaign, 0, { quality: tier });
  try {
    const player = world.entities.get(1)!,
      start = { x: player.transform.x, z: player.transform.z };
    const at = cure.anchors['crash-machete'];
    const distance = Math.hypot(at[0] - start.x, at[1] - start.z);
    const navClear = world.systems.infected!.nav.clear(at[0], at[1], 0.5);
    const lineOfSight = world.systems.infected!.nav.visible(start, { x: at[0], z: at[1] }, 0);
    const initialRacks = {
      LEFT: world.systems.combat!.runner.loadout.state.LEFT.rack.map(slot => slot.id),
      RIGHT: world.systems.combat!.runner.loadout.state.RIGHT.rack.map(slot => slot.id),
    };
    const initialHealth = player.health.current;
    const collection: { value: { tick: number; distance: number } | null; count: number } = { value: null, count: 0 };
    const stop = world.events.on('pickup.collected', event => {
      if (event.type !== 'pickup.collected' || !('actionId' in event) || event.actionId !== 'weapon.machete') return;
      collection.count++;
      collection.value = { tick: event.tick, distance: Math.hypot(player.transform.x - at[0], player.transform.z - at[1]) };
    });
    for (let ticks = 0; ticks < 60 && collection.count === 0; ticks++) {
      world.applyInput({ ...emptyInput(), move: { x: 1, z: 0 } }, 'keyboard');
      world.update();
    }
    for (let ticks = 0; ticks < 60 && collection.count > 0; ticks++) {
      world.applyInput(emptyInput(), 'keyboard');
      world.update();
    }
    stop();
    const racks = world.systems.combat!.runner.loadout.state;
    const weapons = [...racks.LEFT.rack, ...racks.RIGHT.rack].map(slot => slot.id);
    const pickupCopies = [...world.entities.iterate()].filter(
      e => e.pickup && 'actionId' in e.pickup && e.pickup.actionId === 'weapon.machete',
    ).length;
    const value = {
      setup: 'fresh L10 unarmed start; walk east on the crash-site exit line for at most 1 s, then check no respawn',
      start,
      anchor: { x: at[0], z: at[1] },
      distance,
      navClear,
      lineOfSight,
      initialRacks,
      initialHealth,
      collected: collection.value,
      collectionCount: collection.count,
      healthAfter: player.health.current,
      found: world.systems.missions!.state.states['found-barn-machete'],
      weapons,
      pickupCopies,
      authoredMacheteCount: cureWeaponPickups.filter(pickup => pickup.action === 'weapon.machete').length,
    };
    observations['L10/crash-site-machete'] = value;
    // Unarmed = the two innate actions (fists LEFT, kick RIGHT: Combat.setLoadout's empty-side fallback),
    // as L9-08 already reads it since 726e0c61; the kick is not a weapon find.
    const beforePickup = [...initialRacks.LEFT, ...initialRacks.RIGHT].every(id => id === 'weapon.fists' || id === 'weapon.kick');
    add(
      'L10-05',
      'crash-site machete is a visible, walkable one-time pickup within ~6 m of the unarmed start',
      value,
      'both racks fists-only; one machete ≤6 m, clear walk and sight; picked up within 1 s without health loss; no barn copy or respawn',
      beforePickup &&
        distance <= 6 &&
        navClear &&
        lineOfSight &&
        !!collection.value &&
        collection.value.tick <= 60 &&
        collection.count === 1 &&
        initialHealth === player.health.current &&
        world.systems.missions!.state.states['found-barn-machete'] === true &&
        weapons.includes('weapon.machete') &&
        pickupCopies === 0 &&
        cureWeaponPickups.filter(pickup => pickup.action === 'weapon.machete').length === 1,
    );
  } finally {
    world.dispose();
  }
  const inventoryRuns: { added: string[]; censuses: string[]; spawned: Record<string, number> }[] = [];
  for (const added of [[], cureWeaponPickups.map(pickup => pickup.action)]) {
    const save = preset('L10-default');
    save.settings.quality = tier;
    const comparison = await loadLevel('L10', 1, save, 0, { quality: tier });
    try {
      if (added.length) transactArsenal(comparison, [...added], []);
      const censuses: string[] = [];
      for (let tick = 0; tick < 240; tick++) {
        comparison.applyInput(emptyInput(), 'keyboard');
        comparison.update();
        censuses.push(
          JSON.stringify(
            comparison.systems.infected!.active.map(e => ({
              id: e.id,
              archetype: e.archetype,
              x: e.transform.x,
              z: e.transform.z,
              hp: e.health.current,
            })),
          ),
        );
      }
      inventoryRuns.push({ added: [...added], censuses, spawned: { ...l10EncountersOf(comparison)!.state.spawned } });
    } finally {
      comparison.dispose();
    }
  }
  const same =
    JSON.stringify(inventoryRuns[0].censuses) === JSON.stringify(inventoryRuns[1].censuses) &&
    JSON.stringify(inventoryRuns[0].spawned) === JSON.stringify(inventoryRuns[1].spawned);
  observations['L10/inventory-only-opening'] = {
    ticks: 240,
    runs: inventoryRuns.map(({ added, spawned }) => ({ added, spawned })),
    identical: same,
  };
  add(
    'L10-05',
    'inventory alone does not release enemies at the crash start',
    observations['L10/inventory-only-opening'],
    'same seed and stationary input at the crash start, with or without all five story weapon finds: identical 240-tick infected census and encounter ledger',
    same,
  );
  const locationChecks: { anchor: string; identical: boolean; births: number[] }[] = [];
  for (const find of cureWeaponPickups) {
    const cases: { census: string[]; spawned: Record<string, number>; births: number }[] = [];
    for (const grant of [false, true]) {
      const save = preset('L10-default');
      save.settings.quality = tier;
      const comparison = await loadLevel('L10', 1, save, 0, { quality: tier });
      try {
        const [x, z] = cure.anchors[find.anchor];
        relocatePlayer(comparison, x, z);
        if (grant)
          transactArsenal(
            comparison,
            cureWeaponPickups.map(pickup => pickup.action),
            [],
          );
        let births = 0;
        const spawn = comparison.systems.infected!.spawn.bind(comparison.systems.infected!);
        comparison.systems.infected!.spawn = (...args: Parameters<typeof spawn>) => {
          const id = spawn(...args);
          births++;
          return id;
        };
        const census: string[] = [];
        for (let tick = 0; tick < 240; tick++) {
          comparison.applyInput(emptyInput(), 'keyboard');
          comparison.update();
          census.push(
            JSON.stringify(
              comparison.systems.infected!.active.map(e => ({
                id: e.id,
                archetype: e.archetype,
                x: e.transform.x,
                z: e.transform.z,
                hp: e.health.current,
              })),
            ),
          );
        }
        cases.push({ census, spawned: { ...l10EncountersOf(comparison)!.state.spawned }, births });
      } finally {
        comparison.dispose();
      }
    }
    locationChecks.push({
      anchor: find.anchor,
      births: cases.map(c => c.births),
      identical: JSON.stringify(cases[0]) === JSON.stringify(cases[1]),
    });
  }
  observations['L10/inventory-only-locations'] = { ticks: 240, locationChecks };
  add(
    'L10-05',
    'inventory alone does not change admissions at pickup locations',
    observations['L10/inventory-only-locations'],
    'matched fresh-world four-second stationary comparisons at all five story weapon anchors, with and without all five weapons',
    locationChecks.every(c => c.identical),
  );
  const routeSave = preset('L10-default');
  routeSave.settings.quality = tier;
  const finds: { action: string; tick: number; retained: boolean }[] = [];
  const beforeFind = new Map<string, ReturnType<NonNullable<SimWorld['systems']['missions']>['saveResume']>>();
  let storyOnly = false;
  const route = await runLevel('L10', 'complete', 1, undefined, 'auto', routeSave, undefined, 0, {
    quality: tier,
    beforeBegin: routeWorld => {
      storyOnly = routeWorld.systems.missions!.def.steps.every(step => !/\b(machete|rifle|molotov|nail.?gun|weapon)\b/i.test(step.text));
      const update = routeWorld.update.bind(routeWorld);
      routeWorld.update = () => {
        const player = routeWorld.entities.get(1)!;
        for (const pickup of cureWeaponPickups) {
          const id = l10EncountersOf(routeWorld)?.state.weapons?.[pickup.id];
          const entity = id === undefined ? undefined : routeWorld.entities.get(id);
          if (
            !beforeFind.has(pickup.id) &&
            entity?.pickup &&
            Math.hypot(player.transform.x - entity.transform.x, player.transform.z - entity.transform.z) <= 8
          )
            beforeFind.set(pickup.id, routeWorld.systems.missions!.saveResume());
        }
        update();
      };
      routeWorld.events.on('pickup.collected', event => {
        if (
          event.type !== 'pickup.collected' ||
          !('actionId' in event) ||
          event.pickupId <= 0 ||
          !cureWeaponPickups.some(
            pickup => pickup.action === event.actionId && l10EncountersOf(routeWorld)?.state.weapons?.[pickup.id] === event.pickupId,
          )
        )
          return;
        const racks = routeWorld.systems.combat!.runner.loadout.state;
        finds.push({
          action: event.actionId,
          tick: event.tick,
          retained: [...racks.LEFT.rack, ...racks.RIGHT.rack].some(slot => slot.id === event.actionId),
        });
      });
    },
  });
  const expected = cureWeaponPickups.map(pickup => pickup.action);
  const completeFinds = expected.every(action => finds.some(find => find.action === action && find.retained));
  const routeValue = { run: route, storyOnly, expected, finds };
  observations['L10/story-pickup-route'] = routeValue;
  add(
    'L10-05',
    'five retained approach pickups and story-only objectives',
    routeValue,
    'ordinary complete route collects each of five physical story finds into a rack; no checkpoint flashbang; objective text names no weapon',
    route.completed ? storyOnly && completeFinds : undefined,
  );
  const naturalCases: { pickup: string; captured: boolean; identical?: boolean; births?: number[] }[] = [];
  for (const pickup of cureWeaponPickups) {
    const snapshot = beforeFind.get(pickup.id);
    if (!snapshot) {
      naturalCases.push({ pickup: pickup.id, captured: false });
      continue;
    }
    const cases: { census: string[]; spawned: Record<string, number>; births: number }[] = [];
    for (const grant of [false, true]) {
      const save = preset('L10-default');
      save.settings.quality = tier;
      const comparison = await loadLevel('L10', 1, save, 0, { quality: tier });
      try {
        comparison.systems.missions!.loadResume(structuredClone(snapshot));
        if (grant)
          transactArsenal(
            comparison,
            cureWeaponPickups.map(find => find.action),
            [],
          );
        let births = 0;
        const spawn = comparison.systems.infected!.spawn.bind(comparison.systems.infected!);
        comparison.systems.infected!.spawn = (...args: Parameters<typeof spawn>) => {
          const id = spawn(...args);
          births++;
          return id;
        };
        const census: string[] = [];
        for (let tick = 0; tick < 240; tick++) {
          comparison.applyInput(emptyInput(), 'keyboard');
          comparison.update();
          census.push(
            JSON.stringify(
              comparison.systems.infected!.active.map(e => ({
                id: e.id,
                archetype: e.archetype,
                x: e.transform.x,
                z: e.transform.z,
                hp: e.health.current,
              })),
            ),
          );
        }
        cases.push({ census, spawned: { ...l10EncountersOf(comparison)!.state.spawned }, births });
      } finally {
        comparison.dispose();
      }
    }
    naturalCases.push({
      pickup: pickup.id,
      captured: true,
      identical: JSON.stringify(cases[0]) === JSON.stringify(cases[1]),
      births: cases.map(c => c.births),
    });
  }
  observations['L10/inventory-only-natural-route'] = { ticks: 240, cases: naturalCases };
  add(
    'L10-05',
    'inventory alone cannot release enemies',
    observations['L10/inventory-only-natural-route'],
    'same naturally reached pre-pickup state with and without all five story weapons: identical infected census, births and encounter ledger over 240 ticks',
    naturalCases.every(c => c.captured) ? naturalCases.every(c => c.identical) : undefined,
  );
}
