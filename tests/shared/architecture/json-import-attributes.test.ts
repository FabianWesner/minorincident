import { ESLint } from 'eslint';
import { expect, test } from 'vitest';

test('jsonImports/require-json-attribute guards static and dynamic JSON imports in src, tools and tests', async () => {
  const eslint = new ESLint();
  const cases = [
    {
      code: `import missingAttribute from './manifest.json'; import withAttribute from './manifest.json' with { type: 'json' }; import javascript from './manifest.js';`,
      filePath: 'src/assets/jsonImportFixture.ts',
      flagged: true,
    },
    {
      code: `async function load() { return import('./manifest.json'); }`,
      filePath: 'tools/assets/pack.ts',
      flagged: true,
    },
    {
      code: `async function load() { return import('./manifest.json', { with: { type: 'json' } }); }`,
      filePath: 'tests/shared/asset-contract.test.ts',
      flagged: false,
    },
  ] as const;
  for (const { code, filePath, flagged } of cases) {
    const [result] = await eslint.lintText(code, { filePath });
    expect(result.messages.filter(message => message.ruleId === 'jsonImports/require-json-attribute'), code).toHaveLength(flagged ? 1 : 0);
  }
});
