import { ESLint } from 'eslint';
import { existsSync, readFileSync } from 'node:fs';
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
  for (const code of ['interface Api { l8Boarding(): number }', 'interface Api { l1Bot: () => void }', 'abstract class Api { abstract l9Thing(): number }']) {
    const [result] = await eslint.lintText(code, { filePath: 'src/sim/sharedFixture.ts' });
    expect(result.messages.some(message => message.ruleId === 'level/no-level-identity'), code).toBe(true);
  }
  const [dynamic] = await eslint.lintText('const x = { [L8]: 1 };', { filePath: 'src/sim/sharedFixture.ts' });
  expect(dynamic.messages.some(message => message.ruleId === 'level/no-level-identity')).toBe(false);
});

test('shared tools lint level identifiers and level service imports while per-level tool folders may import them', async () => {
  const eslint = new ESLint();
  const [identifier] = await eslint.lintText("import { l10PursuitOf } from '../../src/levels/L10/services';", {
    filePath: 'tools/qa/accept/health-bar-fixtures.ts',
  });
  expect(identifier.messages.map(message => message.ruleId)).toContain('level/no-level-identifier');
  expect(identifier.messages.some(message => message.ruleId === 'no-restricted-syntax')).toBe(true);
  const [packageTool] = await eslint.lintText("import { l10PursuitOf } from '../../../../../src/levels/L10/services';", {
    filePath: 'tools/qa/acceptance/levels/L10/probe.ts',
  });
  expect(packageTool.messages.some(message => message.ruleId === 'no-restricted-syntax')).toBe(false);
});

test('tools and debug reject every level package path syntax except declared composition roots', async () => {
  const eslint = new ESLint();
  const cases: [string, string][] = [
    ["import '../levels/L1/bot';", 'src/debug/qaSpots.ts'],
    ["export { x } from '../levels/L2/probe';", 'tools/qa/threat/proof.ts'],
    ["export * from '../levels/L3/probe';", 'tools/qa/threat/proof.ts'],
    ["const x = import('../levels/L4/probe');", 'tools/qa/threat/proof.ts'],
    ["type X = import('../levels/L5/probe').X;", 'tools/qa/threat/proof.ts'],
    ["import '../acceptance/levels/L6/probe';", 'tools/qa/threat/proof.ts'],
  ];
  for (const [code, filePath] of cases) {
    const [result] = await eslint.lintText(code, { filePath });
    expect(result.messages.some(message => message.ruleId === 'level/no-level-path'), `${filePath}: ${code}`).toBe(true);
  }
  for (const [code, filePath] of [
    ["import '../levels/L1/probe';", 'tools/qa/acceptance/levels/L2/probe.ts'],
    ["import '../acceptance/levels/L1/qa';", 'tools/qa/acceptance/levels/registry.ts'],
    ["import './levels/L1/bot';", 'src/debug/bot/registry.ts'],
  ]) {
    const [result] = await eslint.lintText(code, { filePath });
    expect(result.messages.some(message => message.ruleId === 'level/no-level-path'), `${filePath}: ${code}`).toBe(false);
  }
  const config = await eslint.calculateConfigForFile('tools/qa/threat/proof.ts');
  expect(config?.rules['level/no-level-path']).toEqual([2]);
  const eslintSource = readFileSync(new URL('../../../eslint.config.js', import.meta.url), 'utf8');
  for (const root of ['tools/qa/acceptance/levels/registry.ts', 'tools/qa/acceptance/targets.ts', 'tools/playtest/level-scripts.ts', 'tools/sim-runner/scenario-registry.ts', 'src/debug/bot/registry.ts'])
    expect(eslintSource).toContain(`'${root}'`);
});

test('shared tools catch level names at camel-case boundaries without flagging LOD or barycentric l1/l2', async () => {
  const eslint = new ESLint();
  for (const id of ['isConfinedInClosedL8Pen', 'previousL10Result', 'hasL2Fixture']) {
    const [result] = await eslint.lintText(`const ${id} = 1;`, { filePath: 'tools/qa/threat/proof.ts' });
    expect(result.messages.some(message => message.ruleId === 'level/no-level-identifier'), id).toBe(true);
  }
  for (const id of ['lod2Variants', 'barycentricWeights']) {
    const [result] = await eslint.lintText(`const ${id} = 1;`, { filePath: 'tools/qa/threat/proof.ts' });
    expect(result.messages.some(message => message.ruleId === 'level/no-level-identifier'), id).toBe(false);
  }
  const [bare] = await eslint.lintText("const level = 'L8';", { filePath: 'tools/qa/threat/proof.ts' });
  expect(bare.messages.some(message => message.ruleId === 'level/no-level-id-literal')).toBe(true);
  const [cliDefault] = await eslint.lintText("const options = { level: { type: 'string', default: 'L1' } };", { filePath: 'tools/qa/threat/proof.ts' });
  expect(cliDefault.messages.some(message => message.ruleId === 'level/no-level-id-literal')).toBe(false);
});

test('bot composition stays inside debug and its contract has no level implementation imports', () => {
  const registry = readFileSync(new URL('../../../src/debug/bot/registry.ts', import.meta.url), 'utf8');
  const contract = readFileSync(new URL('../../../src/debug/bot/contract.ts', import.meta.url), 'utf8');
  expect(registry).not.toMatch(/from ['"][^'"]*tools\//);
  expect(contract).not.toMatch(/from ['"][^'"]*\/levels\//);
  expect(existsSync(new URL('../../../tools/qa/acceptance/levels/bots.ts', import.meta.url))).toBe(false);
  expect(existsSync(new URL('../../../tools/qa/acceptance/levels/botContract.ts', import.meta.url))).toBe(false);
});
