import { expect, test } from 'vitest';
import ts from 'typescript';
import { controllerSurfaces } from '../helpers/architecture/controllerSurfaces';

test('a new controller hook interface is discovered without registering its type name', () => {
  const file = '/controller-fixture.ts';
  const source = ts.createSourceFile(file, `
    interface FreshPolicy { nested: { unguarded?(): boolean } }
    interface LevelController { prepare?(): void; fresh?: FreshPolicy }
  `, ts.ScriptTarget.Latest, true);
  const host = ts.createCompilerHost({});
  host.getSourceFile = name => name === file ? source : undefined;
  const program = ts.createProgram([file], { noLib: true, strict: true }, host);
  const checker = program.getTypeChecker();
  const declaration = source.statements[1] as ts.InterfaceDeclaration;
  const discovered = controllerSurfaces(checker, checker.getTypeAtLocation(declaration));
  expect(discovered).toEqual(['fresh.nested.unguarded', 'prepare']);
  const declared = new Set(['prepare']);
  expect(discovered.filter(path => !declared.has(path))).toEqual(['fresh.nested.unguarded']);
});
