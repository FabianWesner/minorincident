import { ESLint } from 'eslint';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';

// R13-2: the type-aware cast guard rejects every shape that reaches private/removed game internals. The probe lives on
// disk because the rule needs the project service (typescript-eslint projectService); it is removed afterwards.
const dir = mkdtempSync(join(process.cwd(), 'tools', 'private-casts-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

async function lint(name: string, code: string) {
  const file = join(dir, `${name}.ts`);
  writeFileSync(file, code);
  const [result] = await new ESLint().lintFiles([file]);
  return result.messages.filter(message => message.ruleId === 'privateCasts/no-private-cast').map(message => message.message);
}

const header = `import type { Game } from '../../src/game/Game';
import type { LevelNineDriving } from '../../src/levels/L9/LevelNineDriving';
`;

test('tool-private-casts rejects scene-global, call-result, local, any and bracket reach', async () => {
  const cases = [
    `export function a() { return (window.__SCENE__ as unknown as { game: Game }).game; }`,
    `export function b(g: Game) { return (g as unknown as { prefetchedMission: object }).prefetchedMission; }`,
    `export function c(d: LevelNineDriving) { return (d as unknown as { placeCar(c: unknown, x: number, z: number, yaw: number): void }).placeCar; }`,
    `export function d(g: Game) { return (g as any).world; }`,
    `export function e(g: Game) { return g['prefetchedMission']; }`,
  ];
  for (const [index, code] of cases.entries()) expect(await lint(`bad${index}`, header + code), code).not.toHaveLength(0);
});

test('testInternals is one seam shared by the level tests and its own acceptance tools', async () => {
  const eslint = new ESLint();
  const sameDir = mkdtempSync(join(process.cwd(), 'tools', 'qa', 'acceptance', 'levels', 'L3', 'seam-'));
  const crossDir = mkdtempSync(join(process.cwd(), 'tools', 'scenelab', 'seam-'));
  try {
    const sameFile = join(sameDir, 'probe.ts');
    writeFileSync(sameFile, `import { testInternals } from '../../../../../src/levels/L3/LevelThreeCollapse';\nexport const seam = testInternals;`);
    const [sameLevel] = await eslint.lintFiles([sameFile]);
    expect(sameLevel.messages.filter(message => message.ruleId === 'testSeams/no-test-internals')).toHaveLength(0);
    const crossFile = join(crossDir, 'probe.ts');
    writeFileSync(crossFile, `import { testInternals } from '../../src/levels/L3/LevelThreeCollapse';\nexport const seam = testInternals;`);
    const [crossLevel] = await eslint.lintFiles([crossFile]);
    expect(crossLevel.messages.some(message => message.ruleId === 'testSeams/no-test-internals')).toBe(true);
  } finally {
    rmSync(sameDir, { recursive: true, force: true });
    rmSync(crossDir, { recursive: true, force: true });
  }
});

test('tool-private-casts allows the typed page globals and page-owned debug records', async () => {
  const allowed = [
    `export function ok(a: { player: { x: number } }) { return window.__SCENE__!.game.view.diagnostics().snapshot().camera && a.player.x; }`,
    `export function page() { return (window as unknown as { __playtestClicks: unknown[] }).__playtestClicks; }`,
    `export function world(g: Game) { return g.world.tick; }`,
  ];
  for (const [index, code] of allowed.entries()) expect(await lint(`ok${index}`, header + code), code).toHaveLength(0);
});
