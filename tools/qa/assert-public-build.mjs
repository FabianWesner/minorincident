// Fails when a public build (default dist/, or the directory given as the first argument) emits any QA hook marker.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] ?? 'dist';
const files = readdirSync(dir, { recursive: true })
  .map(String)
  .filter(path => /\.(?:js|html)$/.test(path));
assert(files.includes('index.html'), `public build must contain ${dir}/index.html`);
const artifact = files.map(path => readFileSync(join(dir, path), 'utf8')).join('\n');
for (const marker of ['__SS__', '__SCENE__', '__MOTIONLAB__', '__ASSET__', 'testApi', 'SceneLab', 'MotionLab'])
  assert(!artifact.includes(marker), `public build unexpectedly emits QA marker ${marker}`);
console.log(`[public-build] PASS: ${files.length} HTML/JS files in ${dir} contain no QA hooks`);
