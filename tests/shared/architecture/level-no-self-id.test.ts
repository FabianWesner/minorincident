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

test('shared tools lint level identifiers and level service imports', async () => {
  const eslint = new ESLint();
  const [identifier] = await eslint.lintText("import { l10PursuitOf } from '../../src/levels/L10/services';", {
    filePath: 'tools/qa/accept/health-bar-fixtures.ts',
  });
  expect(identifier.messages.map(message => message.ruleId)).toContain('level/no-level-identifier');
  expect(identifier.messages.some(message => message.ruleId === 'no-restricted-syntax')).toBe(true);
  const [packageTool] = await eslint.lintText("import { l10PursuitOf } from '../../../../../src/levels/L10/services';", {
    filePath: 'tools/qa/acceptance/levels/L10/probe.ts',
  });
  expect(packageTool.messages.some(message => message.ruleId === 'level/no-cross-level')).toBe(false);
  const [crossPackageTool] = await eslint.lintText("import { l9PursuitOf } from '../../../../../src/levels/L9/services';", {
    filePath: 'tools/qa/acceptance/levels/L10/probe.ts',
  });
  expect(crossPackageTool.messages.some(message => message.ruleId === 'level/no-cross-level')).toBe(true);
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
  for (const [code, filePath, expected] of [
    ["import '../levels/L1/probe';", 'tools/qa/acceptance/levels/L2/probe.ts', true],
    ["import '../acceptance/levels/L1/qa';", 'tools/qa/acceptance/levels/registry.ts', false],
    ["import './levels/L1/bot';", 'src/debug/bot/registry.ts', false],
  ] as [string, string, boolean][]) {
    const [result] = await eslint.lintText(code, { filePath });
    expect(result.messages.some(message => message.ruleId === (filePath.includes('/levels/L2/') ? 'level/no-cross-level' : 'level/no-level-path')), `${filePath}: ${code}`).toBe(expected);
  }
  const config = await eslint.calculateConfigForFile('tools/qa/threat/proof.ts');
  expect(config?.rules['level/no-level-path']).toEqual([2]);
  const root = new URL('../../../', import.meta.url);
  const roots = ['tools/qa/acceptance/levels/registry.ts', 'tools/qa/acceptance/targets.ts', 'tools/playtest/level-scripts.ts', 'tools/sim-runner/scenario-registry.ts', 'src/debug/bot/registry.ts'];
  const coversAllLevels = (entry: string) => {
    const seen = new Set<string>(), found = new Set<string>();
    const visit = (relative: string) => {
      if (seen.has(relative)) return;
      seen.add(relative);
      let source: string;
      try { source = readFileSync(new URL(relative, root), 'utf8'); } catch { return; }
      for (const match of relative.matchAll(/(?:^|\/)L(10|[1-9])(?=\/)/g)) {
        found.add(`L${match[1]}`);
      }
      for (const match of source.matchAll(/(?:from\s*|import\s*\()(['"])([^'"]+)\1/g)) {
        const specifier = match[2];
        if (!specifier.startsWith('.')) continue;
        const base = new URL(specifier, new URL(relative, root));
        for (const suffix of ['', '.ts', '.js', '.mjs', '/index.ts']) {
          const candidate = new URL(base.href.replace(/\/$/, '') + suffix);
          try {
            const path = decodeURIComponent(candidate.pathname).replace(`${decodeURIComponent(root.pathname)}`, '');
            readFileSync(candidate, 'utf8');
            visit(path);
            break;
          } catch { /* try the next source suffix */ }
        }
      }
    };
    visit(entry);
    return Array.from({ length: 10 }, (_, index) => `L${index + 1}`).every(level => found.has(level));
  };
  for (const entry of roots) expect(coversAllLevels(entry), `${entry} must reach every level package`).toBe(true);
});

test('level/no-cross-level catches foreign level prefixes in a level folder', async () => {
  const eslint = new ESLint();
  for (const code of ["const event = 'l7.follower-alarm';", "const row = 'L2-12';", "const event = `l7.follower-alarm`;", "const event = `l7.${suffix}`;"]) {
    const [result] = await eslint.lintText(code, { filePath: 'tools/qa/acceptance/levels/L5/probe.ts' });
    expect(result.messages.some(message => message.ruleId === 'level/no-cross-level'), code).toBe(true);
  }
  const [sourceCross] = await eslint.lintText("import '../L7/layout';", { filePath: 'src/levels/L5/probe.ts' });
  expect(sourceCross.messages.some(message => message.ruleId === 'level/no-cross-level')).toBe(true);
  const [sourceOwn] = await eslint.lintText("import '../L5/layout';", { filePath: 'src/levels/L5/probe.ts' });
  expect(sourceOwn.messages.some(message => message.ruleId === 'level/no-cross-level')).toBe(false);
  const [dynamicImport] = await eslint.lintText('const load = import(`../L7/runner`);', { filePath: 'tools/qa/acceptance/levels/L5/probe.ts' });
  expect(dynamicImport.messages.some(message => message.ruleId === 'level/no-cross-level')).toBe(true);
  const [bot] = await eslint.lintText("import '../L10/bot'; const event = 'l10.alarm';", { filePath: 'src/debug/bot/levels/L1/bot.ts' });
  expect(bot.messages.filter(message => message.ruleId === 'level/no-cross-level')).toHaveLength(2);
  const [own] = await eslint.lintText("const event = 'l5.cellar';", { filePath: 'tools/qa/acceptance/levels/L5/probe.ts' });
  expect(own.messages.some(message => message.ruleId === 'level/no-cross-level')).toBe(false);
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
