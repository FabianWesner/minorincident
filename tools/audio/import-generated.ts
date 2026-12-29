/**
 * Takes an approved recording generated for the game into the audio ledger: a FLAC master in assets/audio/generated/ and its
 * source and cue recipe in assets/audio/imports.json. The cue itself is declared in the cue table (story lines:
 * `LevelAudio.lineVoices`); then `npx tsx tools/audio/build.ts <bank>` and `npx tsx tools/credits/generate.ts`.
 *
 * Usage: npx tsx tools/audio/import-generated.ts <cue id> <file.wav> --made YYYY-MM-DD [--start seconds] [--filter ffmpeg-filter]
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

const ledger = 'assets/audio/imports.json',
  masters = 'assets/audio/generated';
const args = process.argv.slice(2);
const option = (name: string): string | undefined => {
  const at = args.indexOf(`--${name}`);
  return at < 0 ? undefined : args.splice(at, 2)[1];
};
const made = option('made'),
  start = Number(option('start') ?? 0),
  filter = option('filter'),
  [cue, wav] = args;
if (!cue || !wav || !made || !/^\d{4}-\d\d-\d\d$/.test(made) || !Number.isFinite(start))
  throw new Error('Usage: import-generated.ts <cue id> <file.wav> --made YYYY-MM-DD [--start seconds] [--filter ffmpeg-filter]');
// L10.voss-cure.wav becomes story10-voss-cure: the names appear on the credits screen, which is shared code without level ids.
const name = basename(wav)
    .replace(/\.wav$/, '')
    .replace(/^L(\d+)\./, 'story$1-')
    .replaceAll('.', '-'),
  file = `${masters}/${name}.flac`;
mkdirSync(masters, { recursive: true });
// bitexact keeps encoder and date tags out, so the same recording always gives the same master hash.
const encoded = spawnSync('ffmpeg', [
  '-hide_banner',
  '-loglevel',
  'error',
  '-y',
  '-i',
  wav,
  '-map_metadata',
  '-1',
  '-fflags',
  '+bitexact',
  '-flags:a',
  '+bitexact',
  '-c:a',
  'flac',
  '-compression_level',
  '12',
  file,
]);
if (encoded.status !== 0) throw new Error(encoded.stderr.toString());
const imports = JSON.parse(readFileSync(ledger, 'utf8')) as {
  sources: Record<string, unknown>;
  cues: Record<string, unknown>;
};
const source = `generated-${name}`;
imports.sources[source] = {
  title: `Codex Sound recordings, ${made}: ${name}`,
  author: 'Minor Incident contributors',
  license: `Generated with Codex Sound for this project on ${made}`,
  licenseUrl: '',
  url: '',
  file,
  member: `${name}.flac`,
  sha256: createHash('sha256').update(readFileSync(file)).digest('hex'),
};
imports.cues[cue] = { source, start, ...(filter ? { filter } : {}) };
writeFileSync(ledger, `${JSON.stringify(imports, null, 2)}\n`);
console.log(`${cue} <- ${file} (from ${start} s)`);
