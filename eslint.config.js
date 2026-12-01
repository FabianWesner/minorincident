import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'folio-2025/**',
      'preview/**',
      'assets/**',
      'experiment/**',
      'references/**',
      'initial-drafts/**',
      'epics-pipeline/**',
    ],
  },
  ...tseslint.configs.recommended,
  // Ratchet rule (tools/qa/lint-ratchet.ts, baseline tools/qa/lint-baseline.json): warning counts may only go down.
  {
    files: ['src/**/*.ts', 'tests/**/*.ts', 'tools/**/*.ts'],
    rules: { 'max-lines-per-function': ['warn', { max: 100, skipBlankLines: true, skipComments: true }] },
  },
  {
    files: ['src/sim/**/*.ts', 'src/physics/**/*.ts', 'src/core/**/*.ts', 'src/levels/**/*.ts'],
    // Level views (src/levels/LN/views, the src/levels/views.ts registry) are browser code: they draw the level.
    ignores: ['src/core/Ticker.ts', 'src/levels/*/views/**', 'src/levels/views.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        'window',
        'document',
        'navigator',
        'location',
        'HTMLElement',
        'HTMLCanvasElement',
        'requestAnimationFrame',
        'performance',
        'Date',
      ],
      'no-restricted-properties': ['error', { object: 'Math', property: 'random', message: 'Use a seeded Rng stream.' }],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['three/webgpu', 'three/tsl', '**/render/**', '**/ui/**', '**/debug/**', '*dom*'],
              message: 'Keep simulation dependencies headless.',
            },
          ],
        },
      ],
    },
  },
  {
    // Ratchet (may only go down; target 80): the infected package after the InfectedSystem split.
    files: ['src/sim/ai/infected/**/*.ts'],
    rules: { 'max-lines-per-function': ['error', { max: 254, skipBlankLines: true, skipComments: true }] },
  },
);
