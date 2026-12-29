import { expect, test } from 'vitest';
import { levelBrowserTool, registerLevelBrowserTools } from '../../../src/render/levelTools';

declare module '../../../src/render/levelTools' {
  interface LevelBrowserTools {
    'test-duplicate-key': () => number;
  }
}

test('browser tool registration rejects two contributors of one key instead of letting order decide', () => {
  expect(() =>
    registerLevelBrowserTools([{ 'test-duplicate-key': () => 1 }, { 'test-duplicate-key': () => 2 }]),
  ).toThrow('Duplicate level browser tool: test-duplicate-key');
  expect(() => levelBrowserTool('test-duplicate-key')).toThrow('Level browser tool is not installed');
  registerLevelBrowserTools([{ 'test-duplicate-key': () => 3 }]);
  expect(levelBrowserTool('test-duplicate-key')()).toBe(3);
});
