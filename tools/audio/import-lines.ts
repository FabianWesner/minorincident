/**
 * Takes the spoken lines approved by ear into the game, and no others: ledger and masters (import-generated.ts), the table of
 * the level (src/levels/<level>/views/lineVoices.ts) and its bank. A line that is not on the list stays text.
 *
 * Usage: npx tsx tools/audio/import-lines.ts <approved.json> --made YYYY-MM-DD
 *   approved.json: [{ "id": "L1.pickup.clerk", "wav": "/path/L1.pickup.clerk.wav" }, ...]
 * Then npx tsx tools/credits/generate.ts.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2),
  flag = args.indexOf('--made'),
  made = flag < 0 ? undefined : args.splice(flag, 2)[1],
  [list] = args;
if (!list || !made) throw new Error('Usage: import-lines.ts <approved.json> --made YYYY-MM-DD');
const approved = JSON.parse(readFileSync(list, 'utf8')) as { id: string; wav: string }[],
  tsx = (...run: string[]) => execFileSync('npx', ['tsx', ...run], { stdio: 'inherit' }),
  seconds = (wav: string) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav]).toString());
for (const level of new Set(approved.map(({ id }) => id.split('.', 1)[0]))) {
  const file = `src/levels/${level}/views/lineVoices.ts`,
    { lineVoices } = (await import(pathToFileURL(file).href)) as { lineVoices: Record<string, number> },
    rows = { ...lineVoices };
  for (const { id, wav } of approved)
    if (id.startsWith(`${level}.`)) {
      tsx('tools/audio/import-generated.ts', `voice.${id}`, wav, '--made', made);
      rows[id] = Math.round(seconds(wav) * 100) / 100;
    }
  const table = Object.entries(rows).map(([id, length]) => `  '${id}': ${length},\n`);
  writeFileSync(
    file,
    `/** The approved recordings of this level: line id and length in seconds. Written by tools/audio/import-lines.ts. */\nexport const lineVoices: Readonly<Record<string, number>> = {\n${table.join('')}};\n`,
  );
  tsx('tools/audio/build.ts', `voice-${level}`);
}
