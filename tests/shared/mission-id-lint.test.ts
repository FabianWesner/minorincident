/** Mission-owned IDs must not leak into shared systems, regardless of the access form. */
import { ESLint } from 'eslint';
import { expect, test } from 'vitest';

test('shared code rejects single-level mission IDs', async () => {
  const eslint = new ESLint();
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
    "const missionId = 'arena-gate-switch';",
    "const arbitrary = 'arena-gate-switch';",
    "const arbitrary = 'arena-gate-switch' as const;",
    "const options = { anchor: 'fire-bay-trigger' };",
    "const options = { 'anchor': 'fire-bay-trigger' };",
    "const missionAnchors = ['fire-bay-trigger'];",
    "const values = ['corgi-toy'];",
    "const values = ['corgi-toy'] as const;",
    "const missionActors = { 'arena-gate-switch': 1 };",
    "const arbitrary = { 'arena-gate-switch': 1 };",
    "const arbitrary = { 'machine-gun': 1 };",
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
  const eslint = new ESLint();
  const [result] = await eslint.lintText(`${'// line\n'.repeat(800)}export {};\n`, { filePath: 'src/game/sizeProbe.ts' });
  expect(result.messages.some(message => message.ruleId === 'sourceSize/no-growth')).toBe(true);
});

test('debug and content code cannot use a level mission ID', async () => {
  const eslint = new ESLint();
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
});
