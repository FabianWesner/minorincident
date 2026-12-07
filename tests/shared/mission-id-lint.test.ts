/** Mission-owned IDs must not leak into shared systems, regardless of the access form. */
import { ESLint } from 'eslint';
import { cpSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';

// These fixtures exercise syntax-only mission-ID rules; production files retain project-backed parsing.
test('shared code rejects single-level mission IDs', async () => {
  const eslint = new ESLint({ overrideConfig: { languageOptions: { parserOptions: { projectService: false, project: false } } } });
  for (const code of [
    "const value = mission.state.actors['arena-gate-switch'];",
    'const value = mission.state.actors.nadia;',
    "const value = mission.state.gates['fire-shutter'];",
    "const value = mission.def.anchors['fire-bay-trigger'];",
    "const value = mission.def.anchors['crash-approach'];",
    "const value = mission.def.anchors['crash-wreck'];",
    "const value = mission.def.anchors['new-unindexed-anchor'];",
    "const value = mission.state.actors['new-unindexed-actor'];",
    "const value = mission.state.items.includes('parcel');",
    "mission.collect('parcel');",
    "mission.collect('new-undiscovered-item');",
    "mission.state.items.includes('new-undiscovered-item');",
    "mission.setGate('new-undiscovered-gate', false);",
    "mission.setGate('fire-shutter', false);",
    "const value = pickup.item === 'corgi-toy';",
    "const value = arbitrary === 'corgi-toy';",
    "const value = arbitrary != 'corgi-toy';",
    "const missionId = 'arena-gate-switch';",
    "const arbitrary = 'arena-gate-switch';",
    "consume('arena-gate-switch');",
    "api.send('corgi-toy');",
    "const choice = flag ? 'corgi-toy' : 'other';",
    "void 'corgi-toy';",
    "throw 'corgi-toy';",
    'const value = `${"corgi-toy"}`;',
    "consume(flag ? 'corgi-toy' : 'other');",
    "function missionName() { return 'corgi-toy'; }",
    "const missionName = () => 'corgi-toy';",
    "state.marker = 'corgi-toy';",
    "switch (key) { case 'corgi-toy': break; }",
    "const arbitrary = 'arena-gate-switch' as const;",
    "type MissionActorId = 'arena-gate-switch';",
    "interface Entry { value: 'corgi-toy' }",
    "const options = { anchor: 'fire-bay-trigger' };",
    "const options = { 'anchor': 'fire-bay-trigger' };",
    "const config = { arbitrary: 'corgi-toy' };",
    "const config = { kind: 'gate', id: 'corgi-toy' };",
    "class Fixture { vehicles: any; run() { this.vehicles.get('corgi-toy'); } }",
    "type CivilianProp = 'corgi-toy';",
    "const config = { asset: 'veh.example', id: 'corgi-toy' };",
    "const photoSpots = [['corgi-toy', [1, 2, 3]]];",
    "interface Foo { kind: 'corgi-toy' }",
    "const action = { kind: 'gate', id: 'fire-shutter' };",
    "const missionAnchors = ['fire-bay-trigger'];",
    "const values = ['corgi-toy'];",
    "consume(['corgi-toy']);",
    "const value = () => ['corgi-toy'];",
    "const values = ['corgi-toy'] as const;",
    "const missionActors = { 'arena-gate-switch': 1 };",
    "const arbitrary = { 'arena-gate-switch': 1 };",
    "const arbitrary = { 'machine-gun': 1 };",
    "const arbitrary: Record<string, NoiseKind> = { 'machine-gun': 'pistol' };",
    "const anchorId = 'cure-crash';",
    "const arbitrary = 'l4-start';",
    "const arbitrary = 'l5-out';",
    "const point = anchor('fire-bay-trigger');",
    'const value = mission.state.actors[`arena-gate-switch`];',
  ]) {
    const [result] = await eslint.lintText(code, { filePath: 'src/game/missionIdProbe.ts' });
    expect(
      result.messages.some(message => message.ruleId === 'level/no-mission-state-literal'),
      code,
    ).toBe(true);
  }
});

test('new shared source files stop at 800 lines', async () => {
  const eslint = new ESLint({ overrideConfig: { languageOptions: { parserOptions: { projectService: false, project: false } } } });
  const [result] = await eslint.lintText(`${'// line\n'.repeat(800)}export {};\n`, { filePath: 'src/game/sizeProbe.ts' });
  expect(result.messages.some(message => message.ruleId === 'sourceSize/no-growth')).toBe(true);
});

test('debug and content code cannot use a level mission ID', async () => {
  const eslint = new ESLint({ overrideConfig: { languageOptions: { parserOptions: { projectService: false, project: false } } } });
  for (const filePath of ['src/debug/idProbe.ts', 'src/content/idProbe.ts']) {
    for (const code of [
      "const actor = mission.state.actors['arena-gate-switch'];",
      'const actor = mission.state.actors.nadia;',
      "const value = 'corgi-toy';",
    ]) {
      const [result] = await eslint.lintText(code, { filePath });
      expect(
        result.messages.some(message => message.ruleId === 'level/no-mission-id-literal'),
        `${filePath}: ${code}`,
      ).toBe(true);
    }
  }
  const [sharedAnchor] = await eslint.lintText("const point = 'pair-plaza';", { filePath: 'src/game/sharedAnchorProbe.ts' });
  expect(sharedAnchor.messages.some(message => message.ruleId === 'level/no-mission-state-literal')).toBe(false);
  const district = 'src/content/districts/D-CIVIC.ts';
  for (const [code, rejected] of [
    ["anchor('exit');", false],
    ["anchor('fire-bay-trigger');", true],
  ] as const) {
    const [result] = await eslint.lintText(code, { filePath: district });
    expect(
      result.messages.some(message => message.ruleId === 'level/no-mission-id-literal'),
      code,
    ).toBe(rejected);
  }
  const prop = "type CivilianProp = 'parcel'; const present = (_clip: string, _prop?: CivilianProp) => {}; present('carry', 'parcel');";
  const [result] = await eslint.lintText(prop, { filePath: 'src/debug/propProbe.ts' });
  expect(result.messages.some(message => message.ruleId === 'level/no-mission-id-literal')).toBe(false);
  for (const code of [
    "const vehicle = { kind: 'exit' };",
    "const gate = { kind: 'gate', id: 'exit' };",
    "const leaving = vehicle?.phase === 'exit';",
  ]) {
    const [result] = await eslint.lintText(code, { filePath: 'src/debug/fixtureProbe.ts' });
    expect(
      result.messages.some(message => message.ruleId === 'level/no-mission-id-literal'),
      code,
    ).toBe(false);
  }
  const [phase] = await eslint.lintText("passenger.phase = 'exit';", { filePath: 'src/debug/fixtureProbe.ts' });
  expect(phase.messages.some(message => message.ruleId === 'level/no-mission-id-literal')).toBe(false);
  const [weaponList] = await eslint.lintText("const weapons = new Set(['bat', 'axe']);", { filePath: 'src/debug/fixtureProbe.ts' });
  expect(weaponList.messages.some(message => message.ruleId === 'level/no-mission-id-literal')).toBe(false);
  const comparison = "type CivilianProp = 'parcel'; function render(prop: CivilianProp) { return prop === 'parcel'; }";
  const [sharedComparison] = await eslint.lintText(comparison, { filePath: 'src/debug/fixtureProbe.ts' });
  expect(sharedComparison.messages.some(message => message.ruleId === 'level/no-mission-id-literal')).toBe(false);
});

test('a reference from another package does not change ID ownership', async () => {
  const root = mkdtempSync(join(tmpdir(), 'mission-id-lint-'));
  try {
    symlinkSync(resolve('node_modules'), join(root, 'node_modules'), 'dir');
    copyFileSync('eslint.config.js', join(root, 'eslint.config.mjs'));
    mkdirSync(join(root, 'tools/qa'), { recursive: true });
    cpSync('tools/lint', join(root, 'tools/lint'), { recursive: true });
    copyFileSync('tools/qa/levelPathRoots.ts', join(root, 'tools/qa/levelPathRoots.ts'));
    mkdirSync(join(root, 'src/sim/level'), { recursive: true });
    copyFileSync('src/sim/level/level.ts', join(root, 'src/sim/level/level.ts'));
    copyFileSync('src/sim/level/crossLevelFields.json', join(root, 'src/sim/level/crossLevelFields.json'));
    copyFileSync('src/sim/level/sceneReferences.json', join(root, 'src/sim/level/sceneReferences.json'));
    copyFileSync('src/sim/level/campaignEntries.json', join(root, 'src/sim/level/campaignEntries.json'));
    writeFileSync(join(root, 'eslint-size-baseline.json'), '{}');
    for (const dir of ['src/levels/L1', 'src/levels/L2', 'src/content/districts', 'src/game'])
      mkdirSync(join(root, dir), { recursive: true });
    writeFileSync(join(root, 'src/levels/L1/mission.ts'), "export const def = { items: ['owned-item', 'shared-item'] };\n");
    writeFileSync(
      join(root, 'src/levels/L2/mission.ts'),
      "const value = state.items['owned-item']; export const def = { items: ['shared-item'] };\n",
    );
    const eslint = new ESLint({
      cwd: root,
      overrideConfigFile: join(root, 'eslint.config.mjs'),
      overrideConfig: { languageOptions: { parserOptions: { tsconfigRootDir: root, projectService: false, project: false } } },
    });
    for (const [id, rejected] of [
      ['owned-item', true],
      ['shared-item', false],
    ] as const) {
      const [result] = await eslint.lintText(`const value = '${id}';`, { filePath: 'src/game/probe.ts' });
      expect(
        result.messages.some(message => message.ruleId === 'level/no-mission-state-literal'),
        `${id}: ${JSON.stringify(result.messages)}`,
      ).toBe(rejected);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
