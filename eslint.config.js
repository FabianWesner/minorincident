import tseslint from 'typescript-eslint';

// Level logic stays in its level package (docs/process/level-package-design.md section 5.1). Shared code reaches a level
// only through LevelRules / LevelSimHooks / LevelController / LevelPresentation (src/sim/missions/level.ts).
const LEVEL = '^L([1-9]|10)$';
const noLevelLogic = [
  { selector: `Literal[value=/${LEVEL}/]`, message: 'Level id in shared code: use world.rules or a level hook.' },
  {
    selector: `MemberExpression[property.name=/^l([1-9]|10)$/]:matches([object.property.name=/^(missions|mission|state|def)$/], [object.name=/^(mission|missions|state|def|s)$/])`,
    message: 'Per-level mission state/controller read in shared code: use a LevelSimHooks member or LevelPresentation.',
  },
  {
    selector: 'MemberExpression[property.name=/^(l7Encounters|l7Departure|l10Encounters)$/]',
    message: 'Level world service read in shared code: use a level hook.',
  },
  {
    selector: 'ImportDeclaration[source.value=/((^|\\/)levels\\/)|((^|\\/)data\\/l\\d)/]',
    message:
      'Shared code never imports anything under src/levels (packages are installed by the composition roots) or level data (src/data/lN).',
  },
  {
    selector: 'TSImportType[argument.literal.value=/(^|\\/)levels\\//]',
    message: 'Type import of a level module in shared code: move the type into the shared contract.',
  },
];

// Level-prefixed ids ('l6.service-gate', 'L10-night', `l4.klaxon`) in shared code are level identity the selectors above
// cannot see. Its own rule id gives it its own ratchet count (tools/qa/lint-baseline.json).
const LEVEL_ID = /^l(?:[1-9]|10)[.-]/i;
const levelIds = {
  rules: {
    'no-level-id-literal': {
      meta: { type: 'suggestion', schema: [] },
      create: context => {
        const report = (node, text) =>
          LEVEL_ID.test(text) &&
          context.report({ node, message: `Level id '${text}' in shared code: move it into the level package (data, rules or a hook).` });
        return {
          Literal: node => typeof node.value === 'string' && report(node, node.value),
          TemplateElement: node => report(node, node.value.cooked ?? ''),
        };
      },
    },
  },
};

// Host libm differs between macOS arm64 and Linux x64 for these functions (and for `**` with exponents other than 2), so
// simulation-feeding code uses src/core/deterministicMath.ts instead (one bit-identical result on every platform).
const HOST_MATH = new Set(['sin', 'cos', 'tan', 'atan', 'atan2', 'asin', 'acos', 'hypot', 'exp', 'log', 'pow']);
const determinism = {
  rules: {
    'no-host-math': {
      meta: { type: 'problem', schema: [] },
      create: context => {
        const pow = node =>
          !(node.right.type === 'Literal' && node.right.value === 2) &&
          context.report({
            node,
            message: '`**` with an exponent other than 2 differs across platforms: use dPow (src/core/deterministicMath.ts).',
          });
        return {
          MemberExpression: node =>
            node.object.type === 'Identifier' &&
            node.object.name === 'Math' &&
            !node.computed &&
            HOST_MATH.has(node.property.name) &&
            context.report({
              node,
              message: `Math.${node.property.name} differs across platforms: use the d-function from src/core/deterministicMath.ts.`,
            }),
          BinaryExpression: node => node.operator === '**' && pow(node),
          AssignmentExpression: node => node.operator === '**=' && pow(node),
        };
      },
    },
  },
};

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
    files: ['src/sim/**/*.ts', 'src/core/**/*.ts', 'src/physics/**/*.ts', 'src/render/**/*.ts', 'src/ui/**/*.ts', 'src/audio/**/*.ts'],
    ignores: ['src/sim/missions/level.ts'],
    plugins: { level: levelIds },
    rules: { 'level/no-level-id-literal': 'warn' },
  },
  {
    // Shared data never imports a level package or level data (levels provide their values or own the data).
    files: ['src/data/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'warn',
        ...noLevelLogic.filter(r => r.selector.startsWith('ImportDeclaration') || r.selector.startsWith('TSImportType')),
      ],
    },
  },
  {
    // Everything that feeds the simulation (and the bots that drive the fingerprint) is platform-identical.
    files: [
      'src/sim/**/*.ts',
      'src/levels/**/*.ts',
      'src/core/**/*.ts',
      'src/data/**/*.ts',
      'src/content/**/*.ts',
      'src/physics/**/*.ts',
      'src/debug/bot/**/*.ts',
      'tools/sim-runner/**/*.ts',
    ],
    ignores: ['src/levels/*/views/**', 'src/levels/views.ts', 'src/core/deterministicMath.ts'],
    plugins: { determinism },
    rules: { 'determinism/no-host-math': 'error' },
  },
  {
    // The infected package holds the 80-line target (no function over 80 lines).
    files: ['src/sim/ai/infected/**/*.ts'],
    rules: { 'max-lines-per-function': ['error', { max: 80, skipBlankLines: true, skipComments: true }] },
  },
);
