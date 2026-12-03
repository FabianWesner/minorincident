/** Runs isolated weapon inputs against a level-owned specimen and reports its native incapacitation rule. */
import { arena, type FixtureContext } from './fixtureContext';
export interface NativeWeaponSample {
  weapon: string;
  flank: boolean;
  value: unknown;
  dead: boolean;
  hits: number;
  seconds: number;
}
export interface NativeWeaponPolicy {
  weapons: readonly string[];
  flanks: readonly boolean[];
  specimen: string;
  hp?: number;
  report(sample: NativeWeaponSample, add: FixtureContext['add']): void;
}
export async function nativeWeapons(context: FixtureContext, policy: NativeWeaponPolicy) {
  const { tier, level, fixture, add } = context;
  await fixture('native weapon incapacitation', async () => {
    for (const weapon of policy.weapons)
      for (const flank of policy.flanks) {
        const world = await arena(tier);
        try {
          world.scenario = level;
          const ai = world.systems.infected!,
            player = world.entities.get(1)!;
          const ranged = !['weapon.fists', 'weapon.bat'].includes(weapon),
            at = { x: ranged ? 6 : 1.3, z: 0 };
          const id = ai.spawn(policy.specimen, at, {
            state: 'idle',
            yaw: flank ? Math.PI / 2 : Math.PI,
          });
          const enemy = world.entities.get(id)!;
          if (policy.hp !== undefined) enemy.health.current = enemy.health.max = policy.hp;
          const initialHp = enemy.health.current;
          ai.update = () => {}; // Isolate weapon mechanics; this is not a mortal fight policy.
          world.systems.combat!.setLoadout([weapon], ['weapon.kick']);
          for (let tick = 0; tick < 1200 && enemy.health.current > 0; tick++) {
            const dx = enemy.transform.x - player.transform.x,
              dz = enemy.transform.z - player.transform.z,
              distance = Math.hypot(dx, dz) || 1;
            world.setInput({
              move: !ranged && distance > 1.1 ? { x: dx / distance, z: dz / distance } : { x: 0, z: 0 },
              aimSource: 'keyboard',
              aim: { x: dx / distance, z: dz / distance },
              aimPoint: { x: enemy.transform.x, z: enemy.transform.z },
              left: { down: false, held: true, up: false },
            });
            world.update();
          }
          const hits = world.events.events().filter(event => event.type === 'combat.hit' && event.targetId === id && event.amount > 0);
          const value = {
            weapon,
            flank,
            initialHp,
            endHp: enemy.health.current,
            hitCount: hits.length,
            seconds: world.tick / 60,
            hpAmounts: hits.map(event => (event.type === 'combat.hit' ? event.amount : 0)),
            isolatedAI: true,
          };
          policy.report({ weapon, flank, value, dead: enemy.health.current <= 0, hits: hits.length, seconds: world.tick / 60 }, add);
        } finally {
          world.dispose();
        }
      }
  });
}
