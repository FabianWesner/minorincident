import { ESLint } from 'eslint';
import { expect, test } from 'vitest';

test('level/no-self-id catches switch and includes checks while allowing other ids', async () => {
  const eslint = new ESLint();
  for (const code of [
    "switch (world.level?.id) { case 'L2': break; }",
    "if (['L2'].includes(world.level.id)) run();",
    "if (['L2'].includes(mission.def.id)) run();",
  ]) {
    const [result] = await eslint.lintText(code, { filePath: 'src/levels/L2/noSelfIdFixture.ts' });
    expect(
      result.messages.some(message => message.ruleId === 'level/no-self-id'),
      code,
    ).toBe(true);
  }
  for (const code of [
    "switch (world.level?.id) { case 'L3': break; }",
    "if (['L3'].includes(world.level.id)) run();",
    "if (['L2'].includes(world.scenario.id)) run();",
  ]) {
    const [result] = await eslint.lintText(code, { filePath: 'src/levels/L2/noSelfIdFixture.ts' });
    expect(
      result.messages.some(message => message.ruleId === 'level/no-self-id'),
      code,
    ).toBe(false);
  }
  for (const code of ['save.results?.L8', "save.results?.['L8']", 'x.levelServices.L7', "x.levelServices['l10']", 'interface Results { L8: number }', "interface Results { 'l8': number }", "interface Results { ['L8']: number }", "const x = { ['L8']: 1 }"]) {
    const [result] = await eslint.lintText(code, { filePath: 'src/sim/sharedFixture.ts' });
    expect(result.messages.some(message => message.ruleId === 'level/no-level-identity'), code).toBe(true);
  }
  const [dynamic] = await eslint.lintText('const x = { [L8]: 1 };', { filePath: 'src/sim/sharedFixture.ts' });
  expect(dynamic.messages.some(message => message.ruleId === 'level/no-level-identity')).toBe(false);
});
