// Fails when a public build (default dist/, or the directory given as the first argument) ships QA or test code.
// 1. Module list: the build's own report (`.public-build.json`, written by publicModuleReport in tools/build/load-plugins.ts
//    from the rendered modules of every chunk) must exist and name no module from tests/, src/debug/ or a fixtures folder.
// 2. Markers: no QA hook name, QA scenario name or bot report key may appear in the emitted HTML/JS.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] ?? 'dist';
const files = readdirSync(dir, { recursive: true })
  .map(String)
  .filter(path => /\.(?:js|html)$/.test(path));
assert(files.includes('index.html'), `public build must contain ${dir}/index.html`);

const reportPath = join(dir, '.public-build.json');
assert(existsSync(reportPath), `public build has no module report (${reportPath}); was it built with the public vite config?`);
const report = JSON.parse(readFileSync(reportPath, 'utf8'));
assert(report.modules > 0, 'public build module report lists no source modules');
assert.deepEqual(report.forbidden, [], `public build bundles QA/test modules:\n  ${report.forbidden.join('\n  ')}`);

const artifact = files.map(path => readFileSync(join(dir, path), 'utf8')).join('\n');
const markers = [
  // QA hooks
  '__SS__',
  '__SCENE__',
  '__MOTIONLAB__',
  '__ASSET__',
  'testApi',
  'SceneLab',
  'MotionLab',
  // QA scenario arenas (src/debug/scenarios)
  'perf-l1-foliage-200',
  'perf-night-street',
  'perf-horde-200',
  'barricade-lab',
  'blast-lab',
  'prop-yard',
  'interact-yard',
  'survivor-ring',
  // bot report keys (src/debug/bot)
  'infectedAfterExit',
  'technicianId',
];
for (const marker of markers) assert(!artifact.includes(marker), `public build unexpectedly emits QA marker ${marker}`);
console.log(
  `[public-build] PASS: ${files.length} HTML/JS files in ${dir}, ${report.modules} source modules, no QA/test modules or markers`,
);
