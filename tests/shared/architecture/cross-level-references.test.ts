import ts from 'typescript';
import { expect, test } from 'vitest';
import { architectureProgram } from '../../helpers/architecture/architectureProgram';
import { crossLevelReferences } from '../../helpers/architecture/crossLevelReferences';

test('level packages do not import or name another level', () => {
  expect(crossLevelReferences(architectureProgram().getSourceFiles())).toEqual([]);
});

test('cross-level reference guard covers imports, exports, type imports and identity literals', () => {
  const source = ts.createSourceFile('/fixture/src/levels/L5/probe.ts', `
import '../L7/events';
export * from '../L7/data';
type Other = import('../L7/state').State;
const dynamic = import('../L7/index');
const event = 'l7.follower-alarm';
const cue = 'music-L10-fx';
const own = 'l5.cellar';
`, ts.ScriptTarget.Latest, true);
  expect(crossLevelReferences([source])).toHaveLength(6);
});
