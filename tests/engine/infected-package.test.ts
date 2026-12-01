/**
 * Structure guards for src/sim/ai/infected (review M8): no value-import cycles between the package's modules, and no
 * level-named members on the InfectedSystem facade (level state lives in the level packages).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const dir = join(__dirname, '../../src/sim/ai/infected');
const files = readdirSync(dir).filter(f => f.endsWith('.ts'));
const source = (file: string) => ts.createSourceFile(file, readFileSync(join(dir, file), 'utf8'), ts.ScriptTarget.Latest, true);

/** Sibling modules a file needs at runtime (type-only imports and re-exports are erased and cannot form a cycle). */
function valueImports(file: string): string[] {
  const out = new Set<string>();
  for (const node of source(file).statements) {
    let spec: string | undefined,
      typeOnly = false;
    if (ts.isImportDeclaration(node)) {
      spec = (node.moduleSpecifier as ts.StringLiteral).text;
      const clause = node.importClause;
      typeOnly =
        !!clause &&
        (clause.isTypeOnly ||
          (!clause.name &&
            !!clause.namedBindings &&
            ts.isNamedImports(clause.namedBindings) &&
            clause.namedBindings.elements.every(e => e.isTypeOnly)));
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      spec = (node.moduleSpecifier as ts.StringLiteral).text;
      typeOnly =
        node.isTypeOnly ||
        (!!node.exportClause && ts.isNamedExports(node.exportClause) && node.exportClause.elements.every(e => e.isTypeOnly));
    }
    if (spec?.startsWith('./') && !typeOnly) out.add(`${spec.slice(2)}.ts`);
  }
  return [...out];
}

describe('src/sim/ai/infected structure', () => {
  it('has no value-import cycles inside the package', () => {
    const graph = new Map(files.map(f => [f, valueImports(f)]));
    const cycles: string[] = [];
    const state = new Map<string, 'open' | 'done'>();
    const visit = (file: string, stack: string[]) => {
      if (state.get(file) === 'done') return;
      if (state.get(file) === 'open') {
        cycles.push([...stack.slice(stack.indexOf(file)), file].join(' -> '));
        return;
      }
      state.set(file, 'open');
      for (const next of graph.get(file) ?? []) visit(next, [...stack, file]);
      state.set(file, 'done');
    };
    for (const file of files) visit(file, []);
    expect(cycles).toEqual([]);
  });

  it('keeps level-named members off the InfectedSystem facade', () => {
    const facade = source('InfectedSystem.ts')
      .statements.filter(ts.isClassDeclaration)
      .find(c => c.name?.text === 'InfectedSystem')!;
    const members = facade.members.map(m => (m.name && ts.isIdentifier(m.name) ? m.name.text : '')).filter(Boolean);
    expect(members.filter(name => /^l\d+[A-Z]|forecourt|hangar/i.test(name))).toEqual([]);
  });
});
