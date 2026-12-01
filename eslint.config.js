import tseslint from 'typescript-eslint';

// Level logic stays in its level package (docs/process/level-package-design.md section 5.1). Shared code reaches a level
// only through LevelRules / LevelSimHooks / LevelController / LevelPresentation (src/sim/missions/level.ts).
const LEVEL = '^L([1-9]|10)$';
const noLevelLogic = [
  { selector: `Literal[value=/${LEVEL}/]`, message: 'Level id in shared code: use worldRules()/missionRules() or a level hook.' },
  {
    selector: `MemberExpression[property.name=/^l([1-9]|10)$/]:matches([object.property.name=/^(missions|mission|state|def)$/], [object.name=/^(mission|missions|state|def|s)$/])`,
    message: 'Per-level mission state/controller read in shared code: use a LevelSimHooks member or LevelPresentation.',
  },
  {
    selector: 'MemberExpression[property.name=/^(l7Encounters|l7Departure|l10Encounters)$/]',
    message: 'Level world service read in shared code: use a level hook.',
  },
  {
    selector: 'ImportDeclaration[source.value=/(levels\\/(L([1-9]|10)|registry|install|views)(\\/|$))|((^|\\/)data\\/l\\d)/]',
    message: 'Shared code never imports a level package or level data (src/levels/LN, src/data/lN).',
  },
  {
    selector: 'TSImportType[argument.literal.value=/levels\\/L([1-9]|10)\\//]',
    message: 'Type import of a level module in shared code: move the type into the shared contract.',
  },
];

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
    // Ratchet (warnings may only go down; tools/qa/lint-baseline.json): no level logic in shared folders.
    files: ['src/sim/**/*.ts', 'src/core/**/*.ts', 'src/physics/**/*.ts', 'src/render/**/*.ts', 'src/ui/**/*.ts', 'src/audio/**/*.ts'],
    // The contract itself names the level ids.
    ignores: ['src/sim/missions/level.ts'],
    rules: { 'no-restricted-syntax': ['warn', ...noLevelLogic] },
  },
  {
    // Shared data never imports a level package or level data (levels provide their values or own the data).
    files: ['src/data/**/*.ts'],
    // Open (review M6): Dale's hiding spot in the shared roster is derived from the L4 convoy route.
    ignores: ['src/data/survivorRoster.ts'],
    rules: {
      'no-restricted-syntax': [
        'warn',
        ...noLevelLogic.filter(r => r.selector.startsWith('ImportDeclaration') || r.selector.startsWith('TSImportType')),
      ],
    },
  },
  {
    // Campaign progression reaches level policy only through LevelCampaign: no import from src/levels at all.
    files: ['src/sim/progression/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'warn',
        ...noLevelLogic,
        {
          selector: 'ImportDeclaration[source.value=/(^|\\/)levels\\//]',
          message: 'Progression never imports from src/levels: use LevelCampaign.',
        },
        {
          selector: 'TSImportType[argument.literal.value=/(^|\\/)levels\\//]',
          message: 'Progression never imports from src/levels: use LevelCampaign.',
        },
      ],
    },
  },
  {
    // The infected package holds the 80-line target (no function over 80 lines).
    files: ['src/sim/ai/infected/**/*.ts'],
    rules: { 'max-lines-per-function': ['error', { max: 80, skipBlankLines: true, skipComments: true }] },
  },
);
