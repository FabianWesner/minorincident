import { ESLint } from 'eslint';
import { expect, test } from 'vitest';

test('jsonImports/require-json-attribute guards static and dynamic JSON imports in src, tools and tests', async () => {
  const eslint = new ESLint();
  const cases = [
    ["import manifest from './manifest.json';", 'src/assets/jsonImportFixture.ts', true],
    ["import manifest from './manifest.json' with { type: 'json' };", 'src/assets/withAttribute.ts', false],
    ["async function load() { return import('./manifest.json'); }", 'tools/assets/pack.ts', true],
    [
      "async function load() { return import('./manifest.json', { with: { type: 'json' } }); }",
      'tests/shared/asset-contract.test.ts',
      false,
    ],
    ["import manifest from './manifest.js';", 'src/assets/otherImport.ts', false],
  ] as const;
  for (const [code, filePath, flagged] of cases) {
    const [result] = await eslint.lintText(code, { filePath });
    expect(result.messages.some(message => message.ruleId === 'jsonImports/require-json-attribute'), code).toBe(flagged);
  }
});
