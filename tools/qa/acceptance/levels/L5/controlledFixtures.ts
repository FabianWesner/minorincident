import { edgeFixtures } from './edgeFixtures';
/** Owns controlled fixture cases and their stable receipt clauses. */
import { shotgunStart, shotgunDamage } from './shotgun';
import { l5Alphas, l5AlphasPass } from './alphas';
import { type FixtureContext, type FixtureTasks } from '../fixtureContext';
import { nativeWeapons } from '../nativeWeapons';
export function fixtureTasks(context: FixtureContext): FixtureTasks {
  const { tier, add, fixture, result } = context;
  const tasks: FixtureTasks = {};
  tasks['alpha-reachability'] = async () => {
    await fixture('living Alpha reachability after ordinary cellar exit', async () => {
      const value = await l5Alphas(tier);
      add(
        'L5-04',
        'living Alphas have body-clear routes after actual cellar exit',
        value,
        'at least2 living Alphas; every actual body has a legal path to the street courier',
        l5AlphasPass(value),
      );
    });
  };
  tasks['shotgun-approach'] = async () => {
    await fixture('initial shotgun approach and close-shell incapacitation', async () => {
      const start = await shotgunStart(tier),
        regular = await shotgunDamage(tier, 'infected.runner'),
        alpha = await shotgunDamage(tier, 'infected.alpha');
      add(
        'L5-01',
        'authored shotgun start distance and moving approach pickup',
        start,
        'start≤3m; moving E-free approach; shelf collection≤2.2m; exactly one collection',
        start.pass,
      );
      add(
        'L5-01',
        'one close shotgun shell incapacitates60HP regular',
        regular,
        'one actual shell; native60HP specimen incapacitated',
        regular.pass,
      );
      add(
        'L5-01',
        'two close shotgun shells incapacitate300HP Alpha within0.6s',
        alpha,
        'two actual shells; native300HP Alpha incapacitated≤0.6s from first action start including raise',
        alpha.pass,
      );
    });
  };
  tasks['native-weapons'] = () =>
    nativeWeapons(context, {
      weapons: ['weapon.shotgun'],
      flanks: [false],
      specimen: 'infected.runner',
      report({ value }, add) {
        add('L5-01', 'shotgun shells versus native regular', value, 'native result; full approach/Alpha timing row still open', undefined);
      },
    });

  tasks['campaign-edges'] = () =>
    fixture('campaign edge cases', async () => {
      result.observations ??= {};
      await edgeFixtures(tier, add, result.observations);
    });
  return tasks;
}
