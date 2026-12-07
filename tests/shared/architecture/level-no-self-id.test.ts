import { levelIds } from '../../../src/sim/level/level';
import { ESLint } from 'eslint';
import { LEVEL_PATH_ROOTS } from '../../../tools/qa/levelPathRoots';
import { existsSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import path from 'node:path';
import { expect, test } from 'vitest';


// Real dependencies are immutable during a test run. Reuse their ASTs across isolated fixture programs.
const dependencySources = new Map<string, ts.SourceFile>();

function fixtureLint() {
  const eslint = new ESLint();
  return {
    lintFiles: eslint.lintFiles.bind(eslint),
    calculateConfigForFile: eslint.calculateConfigForFile.bind(eslint),
    async lintText(code: string, options: { filePath: string }) {
      const target = options.filePath;
      const filePath = path.resolve(target);
      let modulePath = path.relative(path.dirname(filePath), path.resolve('src/sim/level/level')).replaceAll('\\', '/');
      if (!modulePath.startsWith('.')) modulePath = `./${modulePath}`;
      const names = ['levelAt', 'levelIds', 'levelNumber', 'nextLevel'].filter(name => new RegExp(`\\b${name}\\b`).test(code));
      const prefix = code.includes('import ') || !names.length ? '' : `import { ${names.join(', ')} } from '${modulePath}';\n`;
      const registryNames = ['levelPackage', 'levelPackages'].filter(name => new RegExp(`\\b${name}\\b`).test(code));
      const registry = registryNames.length && !code.includes('import ') ? `import { ${registryNames.join(', ')} } from '${modulePath.replace(/level$/, 'levelRegistry')}';\n` : '';
      const declarations = ['id', 'x'].filter(name => !new RegExp(`(?:const|let|var)\\s+${name}\\b`).test(code)).filter(name => new RegExp(`\\b${name}\\.(slice|substring|replace)`).test(code)).map(name => `declare const ${name}: import('${modulePath}').LevelId;`).join('\n');
      const progress = /\bsave\b/.test(code) && !/(?:const|let|var)\s+save\b/.test(code)
        ? `declare const save: Pick<import('${modulePath.replace(/level\/level$/, 'progression/Campaign')}').CampaignSave, 'completedLevels' | 'unlockedLevel'>;\n` : '';
      const identity = /\bid\b/.test(code) && !/(?:const|let|var)\s+id\b/.test(code) && !declarations.includes('const id:')
        ? `declare const id: import('${modulePath}').LevelId;\n` : '';
      const orderNames = ['precedingCampaignLevel', 'followingCampaignLevel', 'adjacentCampaignPreset'].filter(name => new RegExp(`\\b${name}\\b`).test(code));
      const orderImport = orderNames.length && !code.includes('import ')
        ? `import { ${orderNames.join(', ')} } from '${path.resolve('tools/qa/acceptance/campaignOrder')}';\n` : '';
      const typed = prefix + registry + orderImport + declarations + progress + identity + code;
      const config = ts.readConfigFile('tsconfig.json', ts.sys.readFile);
      const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, process.cwd());
      const host = ts.createCompilerHost(parsed.options);
      const original = host.getSourceFile.bind(host);
      host.getSourceFile = (file, language, onError) => {
        if (path.resolve(file) === filePath) return ts.createSourceFile(filePath, typed, ts.ScriptTarget.Latest, true);
        const cached = dependencySources.get(file);
        if (cached) return cached;
        const source = original(file, language, onError);
        if (source) dependencySources.set(file, source);
        return source;
      };
      host.fileExists = file => path.resolve(file) === filePath || ts.sys.fileExists(file);
      const program = ts.createProgram([filePath], parsed.options, host);
      const isolated = new ESLint({ overrideConfig: {
        files: ['**/*.{ts,js,mjs}'],
        languageOptions: { parserOptions: { projectService: false, programs: [program] } },
      } });
      const results = await isolated.lintText(typed, { filePath });
      const compilerErrors = program.getSemanticDiagnostics(program.getSourceFile(filePath)!).filter(diagnostic =>
        [2305, 2322, 2339, 2345, 2724].includes(diagnostic.code) && /LevelNumber|'L1'|"L1"|armedRun|rewardedRun|indexOf|slice|CampaignOrder|levelsAfterFirst/.test(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')));
      results[0].messages.push(...compilerErrors.map(diagnostic => ({
        ruleId: 'typescript', severity: 2 as const, line: 1, column: 1,
        message: ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'),
      })));
      return results;
    },
  };
}

test('level/no-self-id catches switch and includes checks while allowing other ids', async () => {
  const eslint = fixtureLint();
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
  const eslint = fixtureLint();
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
  const eslint = fixtureLint();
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
  for (const entry of LEVEL_PATH_ROOTS) {
    const source = readFileSync(new URL(`../../../${entry}`, import.meta.url), 'utf8');
    const direct = new Set([...source.matchAll(/(?:from\s*|import\s*\()(['"])([^'"]+)\1/g)]
      .flatMap(match => [...match[2].matchAll(/(?:^|\/)(?:levels\/)?L(10|[1-9])(?=\/|$)/g)].map(level => level[0].split('/').find(part => /^L\d+$/.test(part))!)));
    expect(levelIds.filter(level => !direct.has(level)), `${entry} directly lists each package`).toEqual([]);
  }
});

test('level/no-cross-level catches foreign level prefixes in a level folder', async () => {
  const eslint = fixtureLint();
  const fixtures: [string, string][] = [
    ["const id = 'L7';", 'tools/qa/acceptance/levels/L5/probe.ts'],
    ["const id = 'L7Alarm';", 'src/levels/L5/probe.ts'],
    ["const id = 'l7_x';", 'src/levels/L5/probe.ts'],
    ["const id = 'l6EscapedSurvivors';", 'src/levels/L5/probe.ts'],
    ["const id = 'path/src/levels/L7/data';", 'tools/qa/acceptance/levels/L5/probe.ts'],
    ["const id = `prefix-${suffix}-l7_alarm`;", 'src/levels/L5/probe.ts'],
    ["const id = `l${number}Alarm`;", 'src/levels/L5/probe.ts'],
    ["const id = 'l7.follower-alarm';", 'tools/qa/acceptance/levels/L5/probe.ts'],
    ["const id = 'L2-12';", 'tools/qa/acceptance/levels/L5/probe.ts'],
    ['const id = results.L6;', 'src/levels/L5/probe.ts'],
    ['const id = results?.L6;', 'src/levels/L5/probe.ts'],
    ["const id = results['L6'];", 'src/levels/L5/probe.ts'],
    ["const id = results?.['L6'];", 'src/levels/L5/probe.ts'],
    ['const result = { L6: value };', 'tools/qa/acceptance/levels/L5/probe.ts'],
    ["const result = { ['L6']: value };", 'tools/qa/acceptance/levels/L5/probe.ts'],
    ["const id = 'L' + 6;", 'src/levels/L5/probe.ts'],
    ["const id = 'L' + n;", 'src/levels/L5/probe.ts'],
    ["const id = 'L' + (5 + 1);", 'tools/qa/acceptance/levels/L5/probe.ts'],
    ["const id = ['L', 6].join('');", 'src/levels/L5/probe.ts'],
    ["const id = 'L'.concat(n);", 'src/levels/L5/probe.ts'],
    ["const id = ['L'].concat(n);", 'tools/qa/acceptance/levels/L5/probe.ts'],
    ['const level = levelAt(6);', 'src/levels/L5/probe.ts'],
    ['const level = levelPackage(6);', 'tools/qa/acceptance/levels/L5/probe.ts'],
    ['const level = levelIds[5];', 'src/levels/L5/probe.ts'],
    ["const id = 6 + 'L';", 'tools/qa/acceptance/levels/L5/probe.ts'],
    ["const id = precedingCampaignLevel('L6');", 'src/levels/L7/probe.ts'],
    ["const id = precedingCampaignLevel(precedingCampaignLevel('L7'));", 'src/levels/L7/probe.ts'],
    ["declaredCampaignEntry('anything', 'L3');", 'tools/qa/acceptance/levels/L5/probe.ts'],
    ["const id = `l7.${suffix}`;", 'tools/qa/acceptance/levels/L5/probe.ts'],
  ];
  for (const [code, filePath] of fixtures) {
    const [result] = await eslint.lintText(code, { filePath });
    expect(result.messages.some(message => ['typescript', 'level/no-cross-level', 'level/no-shared-numeric-level-identity', 'level/no-level-folder-position'].includes(message.ruleId ?? '')), code).toBe(true);
  }
  for (const [code, filePath, expected] of [
    ["const id = 'L5';", 'src/levels/L5/probe.ts', false],
    ['const id = results.L5;', 'src/levels/L5/probe.ts', false],
    ["const id = `prefix-l${number}Alarm`;", 'src/levels/L5/probe.ts', true],
    ["const target = 'L7' as const; precedingCampaignLevel(target);", 'src/levels/L7/probe.ts', true],
    ["const target = 'L7' as const; levelNumber(target);", 'src/levels/L7/probe.ts', false],
    ["let target = 'L7'; precedingCampaignLevel(target);", 'src/levels/L7/probe.ts', true],
  ] as [string, string, boolean][]) {
    const [result] = await eslint.lintText(code, { filePath });
    expect(result.messages.some(message => ['typescript', 'level/no-cross-level', 'level/no-shared-numeric-level-identity', 'level/no-level-folder-position'].includes(message.ruleId ?? '')), code).toBe(expected);
  }
  for (const [code, expected] of [
    ["const qa = { clause: 'compare L4' };", false],
    ["const qa = { clause: { target: 'L4' } };", true],
    ["const qa = { setup: { level: 'L6' } };", true],
    ["const qa = { target: 'L4' };", true],
    ["const rng = new Rng(seed, 'L4-stream');", false],
  ] as [string, boolean][]) {
    const [result] = await eslint.lintText(code, { filePath: 'tools/qa/acceptance/levels/L5/probe.ts' });
    expect(result.messages.some(message => ['typescript', 'level/no-cross-level', 'level/no-shared-numeric-level-identity', 'level/no-level-folder-position'].includes(message.ruleId ?? '')), code).toBe(expected);
  }
  for (const filePath of ['src/levels/L2/index.ts', 'src/levels/L8/index.ts', 'src/levels/L8/preset.ts']) {
    const [result] = await eslint.lintFiles([filePath]);
    expect(result.messages.some(message => message.ruleId === 'level/no-cross-level'), filePath).toBe(false);
  }
  const [declaredPair] = await eslint.lintFiles(['tools/qa/acceptance/levels/L5/gen-scenes.mjs']);
  expect(declaredPair.messages.some(message => message.ruleId === 'level/no-cross-level'), 'catalogued L5 to L4 recognition pair').toBe(false);
  const [sourceCross] = await eslint.lintText("import '../L7/layout';", { filePath: 'src/levels/L5/probe.ts' });
  expect(sourceCross.messages.some(message => message.ruleId === 'level/no-cross-level')).toBe(true);
  expect(sourceCross.messages.filter(message => message.ruleId === 'level/no-cross-level')).toHaveLength(1);
  const [sourceOwn] = await eslint.lintText("import '../L5/layout';", { filePath: 'src/levels/L5/probe.ts' });
  expect(sourceOwn.messages.some(message => message.ruleId === 'level/no-cross-level')).toBe(false);
  const [indexOrderImport] = await eslint.lintText("import { levelAt, levelIds, levelNumber, nextLevel, levelPackage } from '../../sim/level/level';", { filePath: 'src/levels/L7/probe.ts' });
  expect(indexOrderImport.messages.some(message => message.ruleId === 'level/no-cross-level')).toBe(false);
  const [dynamicImport] = await eslint.lintText('const load = import(`../L7/runner`);', { filePath: 'tools/qa/acceptance/levels/L5/probe.ts' });
  expect(dynamicImport.messages.some(message => message.ruleId === 'level/no-cross-level')).toBe(true);
  const [bot] = await eslint.lintText("import '../L10/bot'; const event = 'l10.alarm';", { filePath: 'src/debug/bot/levels/L1/bot.ts' });
  expect(bot.messages.filter(message => message.ruleId === 'level/no-cross-level')).toHaveLength(2);
  const [own] = await eslint.lintText("const event = 'l5.cellar';", { filePath: 'tools/qa/acceptance/levels/L5/probe.ts' });
  expect(own.messages.some(message => message.ruleId === 'level/no-cross-level')).toBe(false);
  const [rngStream] = await eslint.lintText("const rng = new Rng(624, 'look-l6-l9:tunnel');", { filePath: 'src/levels/L6/decor.ts' });
  expect(rngStream.messages.some(message => message.ruleId === 'level/no-cross-level')).toBe(false);
  for (const [code, filePath] of [
    ["add('L3-06', 'PO trace: the L5-08 tolerance');", 'tools/qa/acceptance/levels/L3/batteries.ts'],
    ["const row = { clause: 'actual L6 carried identities', review: 'L5 full roster' };", 'tools/qa/acceptance/levels/L7/nativeRows.ts'],
    ["const review = { review: 'compare L4/L5 views' };", 'tools/qa/acceptance/levels/L5/reportPolicy.ts'],
  ] as [string, string][]) {
    const [description] = await eslint.lintText(code, { filePath });
    expect(description.messages.some(message => message.ruleId === 'level/no-cross-level'), code).toBe(false);
  }
});

test('round-20 cross-level and numeric probes fail in source and tool level folders', async () => {
  const eslint = fixtureLint();
  const probes: [string, string][] = [];
  for (const filePath of ['src/levels/L9/probe.ts', 'tools/qa/acceptance/levels/L9/probe.ts']) {
    probes.push(["const x = { layout: crop('L4', at, r) };", filePath], ["out(`qa-l5-pair-${key}-l4`, {});", filePath]);
  }
  for (const filePath of ['src/levels/L7/probe.ts', 'tools/qa/acceptance/levels/L7/probe.ts']) {
    probes.push(
      ["const x = levelAt(levelNumber('L7') - 2);", filePath],
      ["const x = levelIds[levelIds.indexOf('L7') + k];", filePath],
      ['const x = levelIds.at(k);', filePath],
      ['const x = levelIds.slice(5, 6)[0];', filePath],
      ['const x = levelPackages()[5];', filePath],
      ["const P = 'L'; const id = P + n;", filePath],
      ["const x = nextLevel(nextLevel('L5'));", filePath],
      ['const x = `L${n}`;', filePath],
      ['const c = save.completedLevels; if (c < 9) run();', filePath],
    );
  }
  for (const [code, filePath] of probes) {
    const [result] = await eslint.lintText(code, { filePath });
    expect(result.messages.some(message => ['typescript', 'level/no-cross-level', 'level/no-shared-numeric-level-identity', 'level/no-level-folder-position'].includes(message.ruleId ?? '')), `${filePath}: ${code}`).toBe(true);
  }
});

test('shared tools catch level names at camel-case boundaries without flagging LOD or barycentric l1/l2', async () => {
  const eslint = fixtureLint();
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
  for (const id of ['l7Alarm', 'l7_x']) {
    const [result] = await eslint.lintText(`const id = '${id}';`, { filePath: 'src/sim/sharedFixture.ts' });
    expect(result.messages.some(message => message.ruleId === 'level/no-level-id-literal'), id).toBe(true);
  }
});

test('bot composition stays inside debug and its contract has no level implementation imports', () => {
  const registry = readFileSync(new URL('../../../src/debug/bot/registry.ts', import.meta.url), 'utf8');
  const contract = readFileSync(new URL('../../../src/debug/bot/contract.ts', import.meta.url), 'utf8');
  expect(registry).not.toMatch(/from ['"][^'"]*tools\//);
  expect(contract).not.toMatch(/from ['"][^'"]*\/levels\//);
  expect(existsSync(new URL('../../../tools/qa/acceptance/levels/bots.ts', import.meta.url))).toBe(false);
  expect(existsSync(new URL('../../../tools/qa/acceptance/levels/botContract.ts', import.meta.url))).toBe(false);
});

test('shared source rejects numeric level identity in every reviewed form', async () => {
  const eslint = fixtureLint();
  const probes = [
    'const x = levelAt(6);', 'const x = levelPackage(9);', 'const x = levelIds[5];',
    'const x = Number(id.slice(1));', 'const x = save.completedLevels > 8;',
    'const x = save.unlockedLevel === 6;', "const x = 'L' + n;", "const x = 'L' + 7;",
    'const id = `L${n}`;', 'const n = parseInt(id.slice(1));', 'const n = +x.slice(1);', 'const x = levelIds.at(k);',
    'const x = levelIds[levelIds.indexOf(id) + k];', 'const x = nextLevel(nextLevel(id));',
  ];
  for (const filePath of ['src/sim/sharedFixture.ts', 'tools/qa/r21NumericFixture.ts', 'tests/helpers/architecture/probe.ts']) for (const code of probes) {
    const [result] = await eslint.lintText(code, { filePath });
    expect(result.messages.some(message => ['typescript', 'level/no-shared-numeric-level-identity', 'level/no-level-number-erasure', 'level/no-level-folder-position'].includes(message.ruleId ?? '')), code).toBe(true);
  }
  for (const code of ['const x = levelAt(levelNumber(id));', 'const x = save.completedLevels > threshold;']) {
    const [result] = await eslint.lintText(code, { filePath: 'src/sim/sharedFixture.ts' });
    expect(result.messages.some(message => ['typescript', 'level/no-shared-numeric-level-identity', 'level/no-level-number-erasure', 'level/no-level-folder-position'].includes(message.ruleId ?? '')), code).toBe(false);
  }
  for (const filePath of ['tools/qa/acceptance/levels/L7/probe.ts', 'tests/helpers/architecture/probe.ts']) {
    const [result] = await eslint.lintText('const c = save.completedLevels; if (c < 9) run();', { filePath });
    expect(result.messages.some(message => ['typescript', 'level/no-shared-numeric-level-identity', 'level/no-level-number-erasure', 'level/no-level-folder-position'].includes(message.ruleId ?? '')), filePath).toBe(true);
  }
  for (const [filePath, code, rejected] of [
    ['tools/qa/acceptance/levels/L7/probe.ts', 'if (save.completedLevels === 6) run();', true],
    ['tools/qa/acceptance/levels/L7/probe.ts', 'if (save.completedLevels === 7) run();', true],
    ['tools/qa/acceptance/levels/L5/probe.ts', 'if (save.completedLevels >= 8) run();', true],
    ['tools/qa/acceptance/levels/L10/probe.ts', 'if (save.completedLevels === 10) run();', true],
  ] as [string, string, boolean][]) {
    const [result] = await eslint.lintText(code, { filePath });
    expect(result.messages.some(message => ['typescript', 'level/no-shared-numeric-level-identity', 'level/no-level-number-erasure', 'level/no-level-folder-position'].includes(message.ruleId ?? '')), code).toBe(rejected);
  }
});

test('round-23 branded-position escapes fail in every shared and per-level surface', async () => {
  const eslint = fixtureLint();
  const cases = [
    `import { levelNumber } from '${path.resolve('src/sim/level/level')}'; declare const save: import('${path.resolve('src/sim/progression/Campaign')}').CampaignSave; if (save.completedLevels >= levelNumber('L9') - 4) run();`,
    `import { levelIds, type LevelId } from '${path.resolve('src/sim/level/level')}'; declare const id: LevelId; if (levelIds.indexOf(id) >= 6) run();`,
    `import type { LevelNumber } from '${path.resolve('src/sim/level/level')}'; declare const x: LevelNumber; if (Number(x) > 6) run();`,
    `import type { CampaignSave } from '${path.resolve('src/sim/progression/Campaign')}'; declare const save: CampaignSave; if ((save.completedLevels as number) >= 5) run();`,
    `import type { LevelNumber } from '${path.resolve('src/sim/level/level')}'; const seven = 7 as LevelNumber;`,
    `import type { LevelNumber } from '${path.resolve('src/sim/level/level')}'; declare let x: LevelNumber; +x;`,
    `import type { LevelNumber } from '${path.resolve('src/sim/level/level')}'; declare const x: LevelNumber; const convert = Number; convert(x) > 6;`,
    `import type { LevelNumber } from '${path.resolve('src/sim/level/level')}'; declare let x: LevelNumber; x++;`,
    `import type { LevelNumber } from '${path.resolve('src/sim/level/level')}'; declare const x: LevelNumber; const f = (): number => x;`,
    `import type { LevelNumber } from '${path.resolve('src/sim/level/level')}'; declare const x: LevelNumber; const box: { value: number } = { value: x };`,
    `import type { LevelId } from '${path.resolve('src/sim/level/level')}'; declare const raw: string; const id = raw as LevelId;`,
    `import type { LevelId } from '${path.resolve('src/sim/level/level')}'; type Id = LevelId; declare const raw: string; const id = raw as Id;`,
    `import type { LevelId } from '${path.resolve('src/sim/level/level')}'; declare const id: LevelId; [...id][1] === '5';`,
    `import { levelNumber, lastLevelNumber, levelIds, levelAt, type LevelId } from '${path.resolve('src/sim/level/level')}'; declare const id: LevelId; declare const s: import('${path.resolve('src/sim/progression/Campaign')}').CampaignSave; s.completedLevels > levelNumber('L9') + 3`,
    `import { levelNumber, lastLevelNumber, levelIds, levelAt, type LevelId } from '${path.resolve('src/sim/level/level')}'; declare const id: LevelId; declare const s: import('${path.resolve('src/sim/progression/Campaign')}').CampaignSave; Number(s.completedLevels) >= 5`,
    `import { levelNumber, lastLevelNumber, levelIds, levelAt, type LevelId } from '${path.resolve('src/sim/level/level')}'; declare const id: LevelId; declare const s: import('${path.resolve('src/sim/progression/Campaign')}').CampaignSave; const n: number = s.completedLevels; n >= 5`,
    `import { levelNumber, lastLevelNumber, levelIds, levelAt, type LevelId } from '${path.resolve('src/sim/level/level')}'; declare const id: LevelId; declare const s: import('${path.resolve('src/sim/progression/Campaign')}').CampaignSave; s.completedLevels.valueOf() >= 5`,
    `import { levelNumber, lastLevelNumber, levelIds, levelAt, type LevelId } from '${path.resolve('src/sim/level/level')}'; declare const id: LevelId; declare const s: import('${path.resolve('src/sim/progression/Campaign')}').CampaignSave; levelIds.indexOf('L9') - 4`,
    `import { levelNumber, lastLevelNumber, levelIds, levelAt, type LevelId } from '${path.resolve('src/sim/level/level')}'; declare const id: LevelId; declare const s: import('${path.resolve('src/sim/progression/Campaign')}').CampaignSave; levelIds.indexOf(id) + 1 === 7`,
    `import { levelNumber, lastLevelNumber, levelIds, levelAt, type LevelId } from '${path.resolve('src/sim/level/level')}'; declare const id: LevelId; declare const s: import('${path.resolve('src/sim/progression/Campaign')}').CampaignSave; levelIds.findIndex(x => x === id) > 5`,
    `import { levelNumber, lastLevelNumber, levelIds, levelAt, type LevelId } from '${path.resolve('src/sim/level/level')}'; declare const id: LevelId; declare const s: import('${path.resolve('src/sim/progression/Campaign')}').CampaignSave; levelIds.slice(0, 4).includes(id)`,
    `import { levelNumber, lastLevelNumber, levelIds, levelAt, type LevelId } from '${path.resolve('src/sim/level/level')}'; declare const id: LevelId; declare const s: import('${path.resolve('src/sim/progression/Campaign')}').CampaignSave; s.completedLevels >= lastLevelNumber - 3`,
    `import { levelNumber, lastLevelNumber, levelIds, levelAt, type LevelId } from '${path.resolve('src/sim/level/level')}'; declare const id: LevelId; declare const s: import('${path.resolve('src/sim/progression/Campaign')}').CampaignSave; const n: number = levelNumber(id); n > 6`,
    `import { levelNumber, lastLevelNumber, levelIds, levelAt, type LevelId } from '${path.resolve('src/sim/level/level')}'; declare const id: LevelId; declare const s: import('${path.resolve('src/sim/progression/Campaign')}').CampaignSave; Number(levelNumber(id)) === 7`,
    `import { levelNumber, lastLevelNumber, levelIds, levelAt, type LevelId } from '${path.resolve('src/sim/level/level')}'; declare const id: LevelId; declare const s: import('${path.resolve('src/sim/progression/Campaign')}').CampaignSave; (levelNumber(id) as number) > 6`,
  ];
  const surfaces = [
    'src/levels/L9/probe.ts', 'src/sim/sharedFixture.ts', 'src/render/sharedFixture.ts',
    'src/content/sharedFixture.ts', 'tools/qa/sharedFixture.ts', 'tests/helpers/architecture/probe.ts',
  ];
  for (const filePath of surfaces) for (const code of cases) {
    const [result] = await eslint.lintText(code, { filePath });
    expect(result.messages.some(message => ['typescript', 'level/no-shared-numeric-level-identity', 'level/no-level-number-erasure', 'level/no-level-folder-position'].includes(message.ruleId ?? '')), `${filePath}: ${code}`).toBe(true);
  }
  for (const filePath of ['src/levels/L9/probe.ts', 'tools/qa/acceptance/levels/L7/probe.ts']) {
    const [result] = await eslint.lintText(`declare const s: import('${path.resolve('src/sim/progression/Campaign')}').CampaignSave; Object.values(s.results ?? {})[4];`, { filePath });
    expect(result.messages.some(message => message.ruleId?.startsWith('level/')), filePath).toBe(true);
  }
  {
    const [result] = await eslint.lintText(`import { levelAt, levelNumber } from '${path.resolve('src/sim/level/level')}'; levelAt(levelNumber('L4'));`, { filePath: 'src/content/sharedFixture.ts' });
    expect(result.messages.some(message => message.ruleId?.startsWith('level/'))).toBe(true);
  }
  const [untyped] = await eslint.lintText(`const probe = (s) => s.completedLevels >= 4;`, { filePath: 'tools/qa/untypedFixture.mjs' });
  const [untypedConversion] = await eslint.lintText(`import { levelNumber } from '${path.resolve('src/sim/level/level')}'; const id = 'L9'; Number(levelNumber(id)) > 6;`, { filePath: 'tools/qa/untypedFixture.mjs' });
  expect(untypedConversion.messages.some(message => message.ruleId === 'level/no-level-number-erasure')).toBe(true);
  expect(untyped.messages.some(message => ['typescript', 'level/no-shared-numeric-level-identity', 'level/no-level-number-erasure'].includes(message.ruleId ?? ''))).toBe(true);
});

test.each(['src/levels/L7', 'tools/qa/acceptance/levels/L7', 'src/sim', 'tools/qa', 'tests/helpers/architecture'])('round-21 resolved symbol and type probes in %s', async scope => {
  const eslint = fixtureLint();
  {
    const relative = path.relative(scope, 'src/sim/level/level').replaceAll('\\', '/');
    const module = relative.startsWith('.') ? relative : `./${relative}`;
    const registry = module.replace(/level$/, 'levelRegistry');
    const prelude = `import * as order from '${module}'; import * as reg from '${registry}';
      declare const n: number;
      declare const save: import('${path.resolve('src/sim/progression/Campaign')}').CampaignSave;
      declare const missionId: order.LevelId;
      declare const mission: { def: { id: order.LevelId } };
      const SIX = 6; const FIVE = 5;`;
    const probes = [
      'order.levelAt(5)', 'order.levelIds[5]', `(await import('${module}')).levelIds[4]`,
      'Object.values(reg.levelPackages)[4]', 'order.lastLevelNumber - 3',
      'const { completedLevels: c } = save; c < 4', "save['completedLevels'] > 9",
      'save.completedLevels + 3 === 9', 'save.completedLevels === FIVE',
      'Number(missionId.slice(1))', 'Number(mission.def.id.slice(1))',
      '`src/levels/L${n}/hooks.ts`', '`prefix-L${n}`', "'L'.concat(n)", "['L', n].join('')",
      'order.levelAt(5 + 1)', 'order.levelAt(SIX)', 'order.levelIds.slice(5)[0]', 'reg.levelPackages()[5]',
      'parseInt(missionId.substring(1), 10)', '+missionId.slice(1)', "Number(missionId.replace(/^L/, ''))",
    ];
    for (const probe of probes) {
      // All scopes reject numeric identity; level folders additionally reject every order API use.
      if (!scope.includes('/L7') && ['Object.values(reg.levelPackages)[4]', 'order.lastLevelNumber - 3'].includes(probe)) continue;
      const imports = probe.includes('order.') || probe.includes('missionId') || probe.includes('mission.') ? prelude : prelude.replace(/import \* as order[^;]+;/, '').replace(/declare const missionId[^;]+;/, '').replace(/declare const mission[^;]+;/, '');
      const [result] = await eslint.lintText(`${imports}\n${probe};`, { filePath: `${scope}/probe.ts` });
      expect(result.messages.filter(message => message.fatal), `${scope}: ${probe}`).toEqual([]);
      expect(result.messages.some(message => ['typescript', 'level/no-cross-level', 'level/no-shared-numeric-level-identity', 'level/no-level-folder-position'].includes(message.ruleId ?? '')), `${scope}: ${probe}`).toBe(true);
    }
  }
  for (const code of ["declare const actor: { id: string }; Number(actor.id.slice(1));", "const order = { levelAt: (n: number) => n }; order.levelAt(6);"]) {
    const [result] = await eslint.lintText(code, { filePath: 'src/sim/probe.ts' });
    expect(result.messages.some(message => ['typescript', 'level/no-shared-numeric-level-identity', 'level/no-level-number-erasure', 'level/no-level-folder-position'].includes(message.ruleId ?? '')), code).toBe(false);
  }
});

test('round-22 brand rejects numeric arguments independently of spelling', () => {
  const target = path.resolve('src/sim/r22-type-probe.ts');
  const module = path.resolve('src/sim/level/level');
  for (const expression of ['order.levelAt(5)', "order['levelAt'](5)", 'order.levelAt(FIVE)', 'order.levelAt(order.lastLevelNumber - 3)', 'order.levelAt(order.levelNumber(id) + 1)']) {
    const text = `import * as order from '${module}'; declare const id: order.LevelId; const FIVE = 5; ${expression};`;
    const config = ts.readConfigFile('tsconfig.json', ts.sys.readFile);
    const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, process.cwd());
    const host = ts.createCompilerHost(parsed.options);
    const original = host.getSourceFile.bind(host);
    host.getSourceFile = (file, language, onError) => file === target ? ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true) : original(file, language, onError);
    const program = ts.createProgram([target], parsed.options, host);
    const diagnostics = program.getSemanticDiagnostics(program.getSourceFile(target)!);
    expect(diagnostics.some(diagnostic => diagnostic.code === 2345 && ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n').includes('LevelNumber')), expression).toBe(true);
  }
});

test('round-22 progress constants fail across comparison, switch, collection and Math shapes', async () => {
  const eslint = fixtureLint();
  const prelude = `import { levelNumber, lastLevelNumber, levelAt, levelIds, type LevelId } from '${path.resolve('src/sim/level/level')}';
    declare const id: LevelId; declare const save: { completedLevels: ReturnType<typeof levelNumber> }; const FIVE = 5 as const;`;
  for (const expression of [
    'levelNumber(id) === 7', 'levelNumber(id) > 6',
    '[4, 5].includes(save.completedLevels)', 'switch (save.completedLevels) { case 4: break; }',
    'save.completedLevels > FIVE', "save['completedLevels'] > 4", 'Math.max(save.completedLevels, 4) === 4',
    'levelIds[levelIds.length - 4]',
  ]) {
    const [result] = await eslint.lintText(`${prelude}\n${expression}`, { filePath: 'src/sim/sharedFixture.ts' });
    expect(result.messages.filter(message => message.fatal), expression).toEqual([]);
    expect(result.messages.some(message => ['typescript', 'level/no-shared-numeric-level-identity', 'level/no-level-number-erasure', 'level/no-level-folder-position'].includes(message.ruleId ?? '')), expression).toBe(true);
  }
});

test('sandbox scenario strings only count as level identity when they match or prefix a LevelId', async () => {
  const eslint = fixtureLint();
  const level = path.resolve('src/sim/level/level');
  const missionTypes = path.resolve('src/sim/missions/types');
  const prelude = `import type { LevelId } from '${level}';
    import type { SandboxMissionId } from '${missionTypes}';
    declare const scenario: LevelId | SandboxMissionId;`;
  const identity = ['scenario === "L9"', "scenario.startsWith('L1')", "scenario.startsWith('L')"];
  const sandboxNames = ["scenario === 'smoke-lab'", "scenario.startsWith('blast')", "scenario.startsWith('perf-horde-')"];
  for (const expression of identity) {
    const [result] = await eslint.lintText(`${prelude}\n${expression}`, { filePath: 'src/debug/qaSpots.ts' });
    expect(result.messages.filter(message => message.fatal), expression).toEqual([]);
    expect(result.messages.some(message => ['level/no-level-identity', 'level/no-shared-numeric-level-identity'].includes(message.ruleId ?? '')), expression).toBe(true);
  }
  for (const expression of sandboxNames) {
    const [result] = await eslint.lintText(`${prelude}\n${expression}`, { filePath: 'src/debug/qaSpots.ts' });
    expect(result.messages.filter(message => message.fatal), expression).toEqual([]);
    expect(result.messages.some(message => message.ruleId === 'level/no-shared-numeric-level-identity'), expression).toBe(false);
  }
});

test.each([
  'src/levels/L9/probe.ts', 'tools/qa/acceptance/levels/L9/probe.ts',
  'tools/qa/acceptance/levels/L9/probe.mjs', 'src/sim/sharedFixture.ts',
  'tools/qa/probe.ts', 'tools/qa/probe.mjs', 'tools/qa/probe.js', 'tests/helpers/architecture/probe.ts',
])('every round-22 review shape fails in %s', async filePath => {
  const eslint = fixtureLint();
  const level = path.resolve('src/sim/level/level');
  const campaign = path.resolve('src/sim/progression/Campaign');
  const compositions = path.resolve('src/content/compositions');
  const constants = path.resolve('tests/fixtures/level-identity/constants');
  const prelude = `import * as order from '${level}';
    import { campaignStartLevel, armedRunBefore, rewardedRunBefore } from '${campaign}';
    import { compositions } from '${compositions}'; import { FIVE } from '${constants}';
    const o = order; const k = 'levelIds'; const progressKey = 'completedLevels'; const n = Math.random();
    ${filePath.endsWith('.ts') ? `declare const id: import('${level}').LevelId; declare const s: import('${campaign}').CampaignSave; declare const mission: import('${path.resolve('src/sim/missions/Mission')}').Mission; declare const bag: { id: order.LevelId; pkg: import('${level}').LevelPackage };` : `/** @type {import('${level}').LevelId} */ const id = 'L9';\n    /** @type {import('${campaign}').CampaignSave} */ const s = {};\n    /** @type {import('${path.resolve('src/sim/missions/Mission')}').Mission} */ const mission = {};\n    /** @type {{ id: order.LevelId, pkg: import('${level}').LevelPackage }} */ const bag = {};`}
    ${filePath.endsWith('.ts') ? 'const fields = { five: 5 } as const; const bounds = [4, 5] as const;' : '/** @type {{ readonly five: 5 }} */ const fields = { five: 5 };\n    /** @type {readonly [4, 5]} */ const bounds = [4, 5];'};`;
  const [baseline] = await eslint.lintText(prelude, { filePath });
  expect(baseline.messages.filter(message => ['typescript', 'level/no-shared-numeric-level-identity', 'level/no-cross-level', 'level/no-level-number-erasure', 'level/no-level-folder-position'].includes(message.ruleId ?? '')), `${filePath}: valid prelude`).toEqual([]);
  const shared = [
    "order['levelAt'](5)", 'order.levelAt(FIVE)', 'order.levelAt(fields.five)',
    'order.levelAt(order.lastLevelNumber - 3)', 'order.levelIds[order.levelIds.length - 4]',
    'order.levelNumber(id) === 7', 'order.levelNumber(id) > 6',
    's[progressKey] > 4', 'Math.max(s.completedLevels, 4) === 4',
    '[4, 5].includes(s.completedLevels)', 'bounds.includes(s.completedLevels)', 'bounds.indexOf(s.completedLevels)', 'switch (s.completedLevels) { case 4: break; }',
    's.completedLevels > FIVE', 's.completedLevels > fields.five', 'Number(mission.def.id.slice(1))', 'Number(mission.state.id.slice(1))', "Number(id.split('L')[1])", 'id.match(/\\d+/)', "id.slice(1) === '4'",
    "`${'L'}${n}`", '`L` + n', "const prefix = 'L'; prefix + n", 'order.levelIds[4]', 'order.levelIds.at(4)', 'const copy = order.levelIds.slice(); console.log(copy[4])', 'function declaredSupplier() { const copy = order.levelIds.slice(); return copy[4]; } declaredSupplier()',
    'armedRunBefore(5)', 'rewardedRunBefore(3, 2)', 'armedRun(5)', 'rewardedRun(3, 2)',
  ];
  const owner = filePath.includes('/L9/');
  const probes = owner ? [...shared, 'order.previousLevelNumber(order.previousLevelNumber(order.levelNumber(id)))', 'order.lastLevel()', 'campaignStartLevel()', 'o[k][4]',
    "Reflect.get(o, 'levelIds')", 'Object.keys(compositions)[3]',
    `await import('${level.replace(/level$/, '')}' + 'level.ts')`,
  ] : shared;
  for (const expression of probes) {
    const legacy = /^(armedRun|rewardedRun)\(/.exec(expression)?.[1];
    const legacyImport = legacy ? `import { ${legacy} } from '${campaign}';` : '';
    const [result] = await eslint.lintText(`${legacyImport}\n${prelude}\n${expression}`, { filePath });
    expect(result.messages.filter(message => message.fatal), expression).toEqual([]);
    expect(result.messages.some(message => ['typescript', 'level/no-shared-numeric-level-identity', 'level/no-cross-level', 'level/no-level-number-erasure', 'level/no-level-folder-position'].includes(message.ruleId ?? '')), `${filePath}: ${expression}`).toBe(true);
  }
});

test('level identity rules fail closed when parser type information is absent', async () => {
  const eslint = new ESLint({ overrideConfig: {
    files: ['**/*.{ts,js,mjs}'],
    languageOptions: { parserOptions: { programs: null, projectService: false, project: false } },
  } });
  for (const filePath of ['src/levels/L9/probe.ts', 'tools/qa/quality-switch.mjs']) {
    const [result] = await eslint.lintText('const harmless = 1;', { filePath });
    expect(result.messages.filter(message => message.fatal)).toEqual([]);
    expect(result.messages.some(message => message.ruleId === 'level/no-shared-numeric-level-identity' && message.message.includes('require TypeScript type information'))).toBe(true);
  }
});

test('level folders use shared boundary helpers instead of deriving positions', async () => {
  const eslint = fixtureLint();
  const prelude = `import * as order from '${path.resolve('src/sim/level/level')}';
    import { enterLevel } from '${path.resolve('src/sim/progression/Campaign')}';
    const save = {} as import('${path.resolve('src/sim/progression/Campaign')}').CampaignSave;`;
  const [allowed] = await eslint.lintText(`enterLevel(save, 'L9');`, { filePath: 'src/levels/L9/probe.ts' });
  expect(allowed.messages.filter(message => ['typescript', 'level/no-shared-numeric-level-identity', 'level/no-cross-level', 'level/no-level-number-erasure', 'level/no-level-folder-position'].includes(message.ruleId ?? ''))).toEqual([]);
  const [foreign] = await eslint.lintText(`${prelude}
    const foreign = order.previousLevelNumber(order.levelNumber('L9'));`, { filePath: 'src/levels/L9/probe.ts' });
  expect(foreign.messages.some(message => ['level/no-shared-numeric-level-identity', 'level/no-level-folder-position'].includes(message.ruleId ?? ''))).toBe(true);
});


test('every round-24 reviewer position probe fails in its original surface', async () => {
  const eslint = fixtureLint();
  const probes = JSON.parse(readFileSync('tests/fixtures/level-identity/round24-probes.json', 'utf8')) as { file: string; code: string; label?: string }[];
  for (const probe of probes) {
    const [result] = await eslint.lintText(probe.code, { filePath: probe.file });
    expect(result.messages.filter(message => message.fatal), probe.label ?? probe.code).toEqual([]);
    expect(result.messages.some(message => message.ruleId === 'typescript' || message.ruleId?.startsWith('level/')), `${probe.file}: ${probe.label ?? probe.code}`).toBe(true);
  }
});


test('only the level installer may import levelRegistry anywhere under src/levels', async () => {
  const eslint = fixtureLint();
  const code = `import { registerLevels } from '${path.resolve('src/sim/level/levelRegistry')}';`;
  for (const filePath of ['src/levels/shared.ts', 'src/levels/L9/probe.ts', 'src/levels/install.ts']) {
    const [result] = await eslint.lintText(code, { filePath });
    expect(result.messages.some(message => message.ruleId === 'level/no-level-folder-position'), filePath).toBe(!filePath.endsWith('/install.ts'));
  }
});

test('round-25 campaign positions follow order provenance, with ordinary LevelId lists allowed', async () => {
  const eslint = fixtureLint();
  const module = path.resolve('src/sim/level/level');
  const prelude = `import { levelIds, type LevelId } from '${module}';
    declare const id: LevelId; const copied = [...levelIds];`;
  const caught = [
    'levelIds.indexOf(id) > 5', 'copied.findIndex(x => x === id) > 5',
    'const [, , third] = levelIds;', 'const rank = new Map(levelIds.map((l, i) => [l, i])); rank.get(id)! > 5',
    'levelIds.flatMap((l, i) => i > 5 ? [l] : [])',
    'Array.prototype.indexOf.call(levelIds, id) > 5', 'Array.prototype.at.apply(levelIds, [5])',
    'levelIds.keys().length',
  ];
  for (const expression of caught) {
    const [result] = await eslint.lintText(`${prelude} ${expression}`, { filePath: 'src/sim/sharedFixture.ts' });
    expect(result.messages.some(message => message.ruleId === 'level/no-shared-numeric-level-identity'), expression).toBe(true);
  }
  const allowed = [
    'declare const levels: LevelId[]; levels.length !== 1',
    'declare const levels: LevelId[]; for (const [index] of levels.entries()) { index % 2; }',
    'declare const levels: LevelId[]; levels.map((level, i) => `${i + 1}/${levels.length}`)',
  ];
  for (const expression of allowed) {
    const [result] = await eslint.lintText(`${prelude} ${expression}`, { filePath: 'tools/qa/probe.ts' });
    expect(result.messages.some(message => message.ruleId === 'level/no-shared-numeric-level-identity'), expression).toBe(false);
  }
});

test('round-26 stored-position and level-id text probes are rejected while typed catalogue use remains valid', async () => {
  const eslint = fixtureLint();
  const level = path.resolve('src/sim/level/level');
  const codec = path.resolve('src/sim/progression/levelNumberCodec');
  const seams = path.resolve('src/sim/level/seams');
  const prelude = `import { levelAt, levelIds, nextLevelNumber, previousLevelNumber, lastLevelNumber, noCompletedLevels, firstLevel, levelNumber, type LevelId } from '${level}'; declare const id: LevelId; declare const maybe: LevelId | undefined; declare const dynamic: unknown;`;
  const caught = [
    'maybe?.slice(1) === \'5\'', 'maybe?.endsWith(\'0\')', 'maybe?.at(-1)', 'maybe?.[1]',
    'id[1]', 'String(id).slice(1)', '`${id}`.slice(1)', 'id.length === 3',
    'nextLevelNumber(nextLevelNumber(noCompletedLevels)) > 5',
    '[...new Set(levelIds)].indexOf(id) > 5', 'Object.entries(levelIds).length > 5',
    'const copied: LevelId[] = []; for (const item of levelIds) copied.push(item); copied.indexOf(id) > 5',
    `import { readStoredLevelNumber } from '${codec}'; readStoredLevelNumber(dynamic, levelIds);`,
    `import { catalogueLevel } from '${seams}'; catalogueLevel(5);`,
  ];
  for (const expression of caught) {
    const [result] = await eslint.lintText(`${prelude} ${expression}`, { filePath: 'src/sim/sharedFixture.ts' });
    expect(result.messages.some(message => message.ruleId === 'level/no-shared-numeric-level-identity'), expression).toBe(true);
  }
  const [removedDecoder] = await eslint.lintText(`import { readLevelNumber } from '${level}'; readLevelNumber(dynamic);`, { filePath: 'src/sim/sharedFixture.ts' });
  expect(removedDecoder.messages.some(message => message.ruleId === 'typescript' || message.message.includes('has no exported member'))).toBe(true);
  const allowed = [
    'levelAt(levelNumber(firstLevel())) ?? firstLevel()',
    `import { stableLevelKey } from '${codec}'; stableLevelKey(levelNumber(id));`,
    `import { catalogueLevel } from '${seams}'; catalogueLevel(5);`,
  ];
  for (const [index, expression] of allowed.entries()) {
    const filePath = index === 1 ? 'src/sim/progression/Campaign.ts' : index === 2 ? 'src/sim/level/seams.ts' : 'src/sim/sharedFixture.ts';
    const [result] = await eslint.lintText(`${prelude} ${expression}`, { filePath });
    expect(result.messages.some(message => message.ruleId === 'level/no-shared-numeric-level-identity'), expression).toBe(false);
  }
});

test('catalogue decoding and selection range validation retain their honest boundary operations', async () => {
  const eslint = fixtureLint();
  const level = path.resolve('src/sim/level/level');
  const cases = [
    { filePath: 'src/sim/level/seams.ts', code: `import { levelIds } from '${level}'; export function catalogueLevel(position: 1 | 2) { if (position > levelIds.length) throw Error(); return levelIds[position - 1]!; }` },
    { filePath: 'tools/selectionFixture.ts', code: `import { levelsAfter, type LevelId } from '${level}'; declare const id: LevelId; declare const selected: LevelId[]; if (levelsAfter(id).length === selected.length) throw Error();` },
  ];
  for (const fixture of cases) {
    const [result] = await eslint.lintText(fixture.code, { filePath: fixture.filePath });
    expect(result.messages.filter(message => ['level/no-level-number-erasure', 'level/no-shared-numeric-level-identity'].includes(message.ruleId ?? ''))).toEqual([]);
  }
});

test('complete neutral tool fixture tables are allowed while partial level tables remain forbidden', async () => {
  const eslint = fixtureLint();
  const [complete] = await eslint.lintText(`const files = { L1: null, L2: 'a', L3: 'b', L4: 'c', L5: 'd', L6: 'e', L7: 'f', L8: 'g', L9: 'h', L10: 'i' };`, { filePath: 'tools/fixtureTable.ts' });
  expect(complete.messages.filter(message => message.message.includes('Object keyed by level'))).toEqual([]);
  const [partial] = await eslint.lintText(`const files = { L2: 'a' };`, { filePath: 'tools/fixtureTable.ts' });
  expect(partial.messages.some(message => message.message.includes('Object keyed by level'))).toBe(true);
});

test('round-25 persistence number codecs remain positional escape hatches', async () => {
  const eslint = fixtureLint();
  const codec = path.resolve('src/sim/progression/levelNumberCodec');
  const level = path.resolve('src/sim/level/level');
  const probes = [
    'writeLevelNumber(save.completedLevels) >= 5', 'writeLevelNumber(levelNumber(id)) === 7',
    '[0,1,2,3,4,5,6,7,8,9,10][writeLevelNumber(levelNumber(id))]',
  ];
  for (const expression of probes) {
    const code = `import { writeLevelNumber } from '${codec}'; import { levelNumber, type LevelId } from '${level}'; declare const id: LevelId; declare const save: { completedLevels: ReturnType<typeof levelNumber> }; ${expression};`;
    const [result] = await eslint.lintText(code, { filePath: 'src/sim/sharedFixture.ts' });
    expect(result.messages.some(message => message.ruleId === 'level/no-shared-numeric-level-identity'), expression).toBe(true);
  }
});

test('round-25 codec module has a closed importer set for named, namespace, dynamic and re-export access', async () => {
  const eslint = fixtureLint();
  const codec = path.resolve('src/sim/progression/levelNumberCodec');
  for (const code of [
    `import { storedCampaign } from '${codec}';`,
    `import * as persistence from '${codec}';`,
    `const persistence = import('${codec}');`,
    `export { storedCampaign } from '${codec}';`,
    `export * from '${codec}';`,
  ]) {
    const [result] = await eslint.lintText(code, { filePath: 'src/sim/sharedFixture.ts' });
    expect(result.messages.some(message => message.ruleId === 'level/no-shared-numeric-level-identity'), code).toBe(true);
  }
});
