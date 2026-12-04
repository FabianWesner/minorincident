import { readdirSync } from 'node:fs';

export function walkFiles(dir: string, extensions: readonly string[], excludeDeclarations = false): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return walkFiles(path, extensions, excludeDeclarations);
    return extensions.some(extension => entry.name.endsWith(extension)) && !(excludeDeclarations && entry.name.endsWith('.d.ts')) ? [path] : [];
  });
}
