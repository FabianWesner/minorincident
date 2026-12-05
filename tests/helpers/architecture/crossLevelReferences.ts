import ts from 'typescript';
import { resolve, dirname } from 'node:path';

/** Inspect level-package references independently of eslint configuration. */
export function crossLevelReferences(sources: readonly ts.SourceFile[]): string[] {
  const failures: string[] = [];
  for (const source of sources) {
    const path = source.fileName.replaceAll('\\', '/');
    const owner = path.match(/\/src\/levels\/(L(?:10|[1-9]))\//)?.[1];
    if (!owner) continue;
    function visit(node: ts.Node): void {
      if (ts.isStringLiteralLike(node)) {
        const value = node.text;
        const target = value.startsWith('.') ? resolve(dirname(path), value).replaceAll('\\', '/') : value;
        const importedLevel = target.match(/(?:^|\/)levels\/(L(?:10|[1-9]))(?:\/|$)/)?.[1];
        const identities = [...value.matchAll(/(?:^|[^a-zA-Z0-9])([lL](?:10|[1-9]))(?=[.\-\/]|$)/g)].map(match => match[1]!.toUpperCase());
        if ((importedLevel && importedLevel !== owner) || identities.some(level => level !== owner))
          failures.push(`${path}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1} ${value}`);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  return failures;
}
