/**
 * Lint ratchet: ESLint errors fail; warnings are counted per rule and may only go down.
 * Baseline: tools/qa/lint-baseline.json ({ rule: count }). A rule whose count rises fails; a lower count is reported so
 * the baseline can be tightened with --update (commit the new baseline with the change that reduced it).
 *
 *   npx tsx tools/qa/lint-ratchet.ts                  lint the repo, check errors and the ratchet
 *   npx tsx tools/qa/lint-ratchet.ts --errors-only    lint, print errors, write test-results/gate/eslint.json (gate `lint`)
 *   npx tsx tools/qa/lint-ratchet.ts --input <json>   ratchet an existing `eslint -f json` result (gate `lint-ratchet`)
 *   npx tsx tools/qa/lint-ratchet.ts --update         rewrite the baseline from the current counts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative } from 'node:path';
import { ESLint } from 'eslint';

const baselinePath = 'tools/qa/lint-baseline.json';
/** Folders whose counts of `perFolderRules` are ratcheted on their own. */
const perFolder = ['src/render', 'src/audio'];
const perFolderRules = ['max-lines-per-function'];
const targets = ['src', 'tests', 'tools', 'functions', '*.config.ts', 'eslint.config.js'];
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const option = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? undefined : args[i + 1];
};

type Results = Pick<ESLint.LintResult, 'filePath' | 'messages' | 'errorCount' | 'warningCount'>[];
async function lint(): Promise<Results> {
  const results = await new ESLint().lintFiles(targets);
  const file = option('output') ?? 'test-results/gate/eslint.json';
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(results));
  return results;
}

const results: Results = option('input') ? JSON.parse(readFileSync(option('input')!, 'utf8')) : await lint();
let failed = false;
const errors = results.flatMap(r =>
  r.messages.filter(m => m.severity === 2).map(m => ({ file: relative(process.cwd(), r.filePath), ...m })),
);
if (!option('input')) {
  for (const e of errors.slice(0, 40)) console.error(`${e.file}:${e.line}:${e.column} ${e.ruleId ?? 'parse'} ${e.message}`);
  if (errors.length > 40) console.error(`... ${errors.length - 40} more`);
  console.log(`[lint] ${results.length} files, ${errors.length} errors, ${results.reduce((n, r) => n + r.warningCount, 0)} warnings`);
  failed = errors.length > 0;
}

if (!flag('errors-only')) {
  const counts: Record<string, number> = {};
  for (const r of results) {
    const folder = perFolder.find(f => relative(process.cwd(), r.filePath).startsWith(`${f}/`));
    for (const m of r.messages) {
      if (m.severity !== 1) continue;
      counts[m.ruleId ?? 'other'] = (counts[m.ruleId ?? 'other'] ?? 0) + 1;
      // Per-folder ratchets of selected rules (key `rule@folder`), so one folder's progress cannot hide another's growth.
      if (folder && m.ruleId && perFolderRules.includes(m.ruleId))
        counts[`${m.ruleId}@${folder}`] = (counts[`${m.ruleId}@${folder}`] ?? 0) + 1;
    }
  }
  const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
  if (flag('update')) {
    writeFileSync(baselinePath, JSON.stringify(sorted, null, 2) + '\n');
    console.log(`[lint-ratchet] baseline written: ${JSON.stringify(sorted)}`);
  } else {
    const baseline = JSON.parse(readFileSync(baselinePath, 'utf8')) as Record<string, number>;
    for (const rule of new Set([...Object.keys(baseline), ...Object.keys(sorted)])) {
      const was = baseline[rule] ?? 0,
        now = sorted[rule] ?? 0;
      if (now > was) {
        failed = true;
        console.error(`[lint-ratchet] FAIL ${rule}: ${now} warnings (baseline ${was}); fix the new ones, never raise the baseline`);
      } else if (now < was) console.log(`[lint-ratchet] ${rule}: ${now} < baseline ${was}; tighten with --update`);
    }
    if (!failed) console.log(`[lint-ratchet] ok: ${JSON.stringify(sorted)}`);
  }
}
process.exitCode = failed ? 1 : 0;
