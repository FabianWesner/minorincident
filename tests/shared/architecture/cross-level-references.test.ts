import ts from 'typescript';
import { expect, test } from 'vitest';
import { architectureProgram } from '../../helpers/architecture/architectureProgram';
import { crossLevelReferences } from '../../helpers/architecture/crossLevelReferences';

test('level packages do not import or name another level', async () => {
  expect(await crossLevelReferences(architectureProgram().getSourceFiles())).toEqual([]);
});

test('cross-level reference guard covers imports, exports, type imports and identity literals', async () => {
  const source = ts.createSourceFile('/fixture/src/levels/L5/probe.ts', `
import '../L7/events';
export * from '../L7/data';
type Other = import('../L7/state').State;
const dynamic = import('../L7/index');
const event = 'l7.follower-alarm';
const cue = 'music-L10-fx';
const own = 'l5.cellar';
const template = \`l7.\${suffix}\`;
const ownTemplate = \`l5.\${suffix}\`;
`, ts.ScriptTarget.Latest, true);
  const violations = await crossLevelReferences([source]);
  const lines = [...new Set(violations.map(failure => Number(/probe.ts:(\d+)/.exec(failure)?.[1])))].sort((a, b) => a - b);
  expect(lines).toEqual([2, 3, 4, 5, 6, 7, 9]);
});
