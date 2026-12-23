// Which files does the hosted workbench still need? It must always hold one complete build.
//   npx tsx tools/figurebench/sync.ts <live version from get_artifact>   prints the publish_files arguments
//   npx tsx tools/figurebench/sync.ts --done <version publish_files returned>
// The hashes of the last upload are kept beside the target pictures. If the live version is not
// the recorded one, somebody uploaded without this script: then every file is sent again.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

type Upload = { version: string; files: Record<string, string> };
const slug = '2ac563fa-b635-4cd2-ad58-edb34c61f5ae';
const dist = 'tools/figurebench/dist/',
  store = process.env.FIGURE_UPLOADS ?? '/Users/wesner/Workspace/mi-figurebench/';
const record = store + 'uploaded.json',
  plan = store + 'upload-plan.json';
const load = (file: string): Upload | undefined => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined);
const [first, second] = process.argv.slice(2);
if (!first || (first === '--done' && !second)) throw Error('Usage: sync.ts <live version> | sync.ts --done <new version>');
if (first === '--done') {
  const planned = load(plan);
  if (!planned) throw Error('Nothing was planned');
  writeFileSync(record, JSON.stringify({ version: second, files: planned.files }, null, 1));
  console.log('Recorded ' + second);
} else {
  // Skips every figure that already passed, so this costs nothing right after a check.
  const check = spawnSync('npx', ['tsx', 'tools/figurebench/check.ts'], { stdio: ['ignore', 2, 2] });
  if (check.status) throw Error('The preview check failed: do not update the hosted workbench');
  const files = Object.fromEntries(
    readdirSync(dist).map(file => [
      file,
      createHash('sha256')
        .update(readFileSync(dist + file))
        .digest('hex'),
    ]),
  );
  const live = load(record);
  const known = live?.version === first ? live.files : {};
  const changed = Object.keys(files).filter(file => known[file] !== files[file]);
  const remove = Object.keys(live?.files ?? {}).filter(file => !files[file]);
  writeFileSync(plan, JSON.stringify({ version: first, files }));
  // One call takes at most 64 MiB. The viewer goes last, so it never meets older packs for long.
  const viewer = /^(bench|index|progress)\./;
  changed.sort((a, b) => Number(viewer.test(a)) - Number(viewer.test(b)));
  const calls: string[][] = [[]];
  let bytes = 0;
  for (const file of changed) {
    const size = statSync(dist + file).size;
    if (bytes + size > 60 * 2 ** 20) {
      calls.push([]);
      bytes = 0;
    }
    bytes += size;
    calls.at(-1)!.push(file);
  }
  if (!changed.length && !remove.length) console.log('The hosted workbench is up to date: publish nothing.');
  else {
    if (known !== live?.files) console.log('Live version ' + first + ' was not uploaded with sync.ts: sending every file.');
    console.log(
      calls.length +
        ' publish_files call(s), each with every file listed; base_version of a later call is the version the one before returned.',
    );
    calls.forEach((names, i) =>
      console.log(
        JSON.stringify({
          slug,
          base_version: i ? '<version from the call before>' : first,
          files: names.map(as => ({ as, path: resolve(dist + as) })),
          ...(i === calls.length - 1 && remove.length ? { remove } : {}),
        }),
      ),
    );
    console.log('Then: npx tsx tools/figurebench/sync.ts --done <version the last call returned>');
  }
}
