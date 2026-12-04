import { l10PursuitOf } from '../../../../../src/levels/L10/services';
import { edgeFixtures } from './edgeFixtures';
/** Owns controlled fixture cases and their stable receipt clauses. */
import { Minigun } from '../../../../../src/sim/combat/Minigun';
import { cureHangarWeapons } from '../../../../../src/levels/L10/mission';
import { catalog } from '../../../../../src/data/actions/catalog';
import { barEligible } from '../../../../../src/render/HealthBars';
import { survivor } from '../../../../../src/data/survivor';
import { loadLevel } from '../../../../sim-runner/load';
import { finaleFixtures } from './finaleFixtures';
import { type FixtureContext, type FixtureTasks, arena, step } from '../fixtureContext';
export function fixtureTasks(context: FixtureContext): FixtureTasks {
  return {
    'finale-opening': finaleOpeningTask(context),
    'finale-weapons': finaleWeaponsTask(context),
    'finale-mega': finaleMegaTask(context),
    'campaign-edges': campaignEdgesTask(context),
  };
}

function finaleOpeningTask(context: FixtureContext): FixtureTasks[string] {
  const { tier, add, fixture } = context;
  return async () => {
    {
      await fixture('finale predicate and cure', () => finaleFixtures(tier, add));
      await fixture('dog attacks', async () => {
        const world = await arena(tier);
        try {
          const id = world.systems.infected!.spawn('infected.dog', { x: 1, z: 0 }, { state: 'chase' }),
            dog = world.entities.get(id)!;
          const hits: { tick: number; amount: number; reach: number; attackId: number }[] = [];
          world.events.on('combat.hit', event => {
            if (event.type === 'combat.hit' && event.sourceId === id && event.targetId === 1) {
              const p = world.entities.get(1)!;
              hits.push({
                tick: event.tick,
                amount: event.amount,
                reach: Math.hypot(dog.transform.x - p.transform.x, dog.transform.z - p.transform.z),
                attackId: event.attackId,
              });
            }
          });
          step(world, 600);
          const telegraphs = world.events.events().filter(event => event.type === 'telegraph' && event.sourceId === id);
          const values = { speedRatio: dog.infected!.speed / survivor.speed, hits, telegraphs };
          add('L10-06', 'native dog speed ratio', values.speedRatio, '1.65× nominal player run', Math.abs(values.speedRatio - 1.65) < 1e-6);
          add(
            'L10-06',
            'actual dog hit damage/reach',
            hits,
            '10 HP each; reach≤2 m',
            hits.length ? hits.every(hit => hit.amount === 10 && hit.reach <= 2) : undefined,
          );
          add(
            'L10-06',
            'actual dog telegraph duration',
            telegraphs,
            '≥0.6 s',
            telegraphs.length
              ? telegraphs.every(event => event.type === 'telegraph' && 'duration' in event && event.duration >= 0.6)
              : undefined,
          );
          const cooldowns = hits.slice(1).map((hit, index) => (hit.tick - hits[index].tick) / 60 - 0.65);
          add(
            'L10-06',
            'dog cooldown between hit and next windup',
            cooldowns,
            '≥2 s',
            cooldowns.length ? cooldowns.every(seconds => seconds >= 2 - 1 / 60) : undefined,
          );
        } finally {
          world.dispose();
        }
      });
    }
  };
}

function finaleWeaponsTask(context: FixtureContext): FixtureTasks[string] {
  const { add, fixture } = context;
  return async () => {
    {
      await fixture('minigun state machine', () => {
        const gun = new Minigun();
        gun.spin = 1;
        let rounds = 0;
        for (let tick = 0; tick < 60; tick++) rounds += gun.step(true);
        add(
          'L10-10',
          'minigun rounds and heat per full-speed second',
          { rounds, heat: gun.heat },
          '20 rounds; heat+0.125',
          rounds === 20 && Math.abs(gun.heat - 0.125) < 1e-6,
        );
        for (let tick = 0; tick < 600 && !gun.locked; tick++) gun.step(true);
        add('L10-10', 'minigun overheat lock', gun.snapshot(), 'locked at100%', gun.locked && gun.heat === 1);
        gun.restore({ heat: 0.4, locked: true });
        const lockedAt40 = gun.locked;
        gun.step(false);
        add(
          'L10-10',
          'minigun unlock threshold',
          { lockedAt40, afterCooling: gun.snapshot() },
          'still locked at40%, unlock below40%',
          lockedAt40 && gun.heat < 0.4 && !gun.locked,
        );
      });
    }
  };
}

function finaleMegaTask(context: FixtureContext): FixtureTasks[string] {
  const { tier, add, fixture } = context;
  return async () => {
    {
      await fixture('Mega damage thresholds', async () => {
        const world = await loadLevel('L10', 1, undefined, 0, { quality: tier });
        try {
          const boss = l10PursuitOf(world)!,
            id = boss.introduce({ x: 580, z: -12.5 }),
            entity = world.entities.get(id)!;
          const hp = entity.health.max,
            rockets: number[] = [];
          const courier = world.entities.get(1)!.transform;
          const barBeforeCure = barEligible(entity, courier, true, new Set(world.systems.missions!.state.states['cure-installed'] ? [] : [entity.id]), false, false, world);
          add(
            'L10-02',
            'Mega world bar hidden before cure installation',
            barBeforeCure,
            'pursuing Mega bar hidden before cure',
            !barBeforeCure,
          );
          let hitSequence = 0;
          const hit = (actionId: string, base: number, rocket = false) =>
            world.systems.combat!.damage.apply({
              attackId: ++hitSequence,
              actionId,
              sourceId: 1,
              targetId: id,
              origin: { x: 547, z: -12.5 },
              direction: { x: 1, z: 0 },
              base,
              multiplier: 1,
              type: rocket ? 'explosive' : 'bullet',
              knockback: 0,
              stagger: 0,
              direct: rocket,
            });
          for (let i = 0; i < 20; i++) hit('weapon.rocket-launcher', 99999, true);
          // PO 2026-11-29 (restating 11-12 "I can hurt it, but it recovers very fast, so I cannot kill it"): before the cure the Mega can
          // be hurt but never killed — it stays alive at or above its 50 % floor under overwhelming fire and is back to full within 20 s.
          const afterRockets = entity.health.current;
          for (let i = 0; i < 200; i++) hit('weapon.rocket-launcher', 99999, true);
          const floorHp = entity.health.current,
            alive = floorHp > 0 && !world.systems.missions!.state.states['mega-dead'];
          step(world, 20 * 60);
          const recovered = entity.health.current;
          add(
            'L10-02',
            'walk Mega immunity including direct rockets',
            { hp, afterRockets, floorHp, recovered },
            'before installation: alive, never below 50% HP under overwhelming fire, back to full within 20 s (PO 2026-11-29)',
            alive && floorHp >= hp * 0.5 && recovered >= hp,
          );
          entity.health.current = hp;
          world.systems.missions!.state.states['cure-installed'] = true;
          const barAfterCure = barEligible(entity, courier, true, new Set(world.systems.missions!.state.states['cure-installed'] ? [] : [entity.id]), false, false, world);
          add('L10-12', 'Mega world bar shown after cure installation', barAfterCure, 'pursuing Mega bar shown after cure', barAfterCure);
          const damage = cureHangarWeapons
            .filter(id => catalog[id].damage > 0)
            .map(id => {
              entity.health.current = hp;
              return { id, amount: hit(id, catalog[id].damage, id === 'weapon.rocket-launcher') };
            });
          add(
            'L10-12',
            'every damaging returned weapon hurts finale Mega',
            damage,
            'positive actual production damage for every damaging hangar weapon',
            damage.every(row => row.amount > 0),
          );
          entity.health.current = hp;
          for (let i = 0; i < 10; i++) {
            hit('weapon.rocket-launcher', 99999, true);
            rockets.push(entity.health.current);
          }
          add(
            'L10-12',
            'Mega direct rocket9/10 HP threshold',
            { hp, remaining: rockets },
            'survives9; dies on10',
            rockets.slice(0, 9).every(value => value > 0) && rockets[9] <= 0,
          );
        } finally {
          world.dispose();
        }
      });
    }
  };
}

function campaignEdgesTask(context: FixtureContext): FixtureTasks[string] {
  const { tier, add, fixture, result } = context;
  return () =>
    fixture('campaign edge cases', async () => {
      result.observations ??= {};
      await edgeFixtures(tier, add, result.observations);
    });
}
