/** Writes generated asset tables as bounded, formatted modules while preserving authored entry order. */
import { mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { format, resolveConfig } from 'prettier';

export async function writeGeneratedTable(
  path: string,
  header: string,
  imports: string,
  type: string,
  declaration: string,
  data: Record<string, unknown>,
  perAsset = false,
  check = false,
): Promise<void> {
  const folder = path.replace(/\.ts$/, ''),
    config = (await resolveConfig(path)) ?? {},
    groups: { name: string; entries: [string, unknown][]; lines: number }[] = [],
    counts = new Map<string, number>();
  for (const entry of Object.entries(data)) {
    const category = perAsset ? entry[0].split(':')[0].replace('.', '-') : entry[0].split('.')[0];
    const row = await format(`const entry = ${JSON.stringify(entry[1])};`, { ...config, parser: 'typescript' });
    let group = groups.at(-1);
    if (!group || !group.name.startsWith(`${category}-`) || group.lines + row.split('\n').length > 900) {
      const index = (counts.get(category) ?? 0) + 1;
      counts.set(category, index);
      group = { name: `${category}-${index}`, entries: [], lines: 5 };
      groups.push(group);
    }
    group.entries.push(entry);
    group.lines += row.split('\n').length;
  }
  function emit(file: string, contents: string): void {
    if (!check) writeFileSync(file, contents);
    else if (readFileSync(file, 'utf8') !== contents) throw new Error('Generated data drift in ' + file);
  }
  if (!check) mkdirSync(folder, { recursive: true });
  const expected = new Set(groups.map(g => `${g.name}.json`));
  for (const file of readdirSync(folder))
    if ((file.endsWith('.ts') || file.endsWith('.json')) && !expected.has(file)) {
      if (check) throw new Error('Unexpected generated file ' + join(folder, file));
      unlinkSync(join(folder, file));
    }
  for (const group of groups) {
    const body = JSON.stringify(Object.fromEntries(group.entries));
    emit(join(folder, `${group.name}.json`), await format(body, { ...config, parser: 'json' }));
  }
  const rootImports = groups.map((g, i) => `import part${i} from './${basename(folder)}/${g.name}.json' with { type: 'json' };`).join('\n');
  const body = `${header}\n${imports}\n${rootImports}\n${declaration}${declaration === 'export default' ? '' : ' ='} {${groups.map((_, i) => `...part${i}`).join(',')}} as unknown as ${type};\n`;
  emit(path, await format(body, { ...config, parser: 'typescript' }));
}
