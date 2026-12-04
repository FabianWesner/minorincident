import ts from 'typescript';
import { expect, test } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { architectureProgram } from '../../helpers/architectureProgram';

function sharedLevelReads(program: ts.Program, invocationFiles: ReadonlyMap<ts.Symbol, string> = new Map()): string[] {
  const checker = program.getTypeChecker(), failures: string[] = [];
  for (const source of program.getSourceFiles()) {
    const path = source.fileName.replaceAll('\\', '/');
    if (!path.includes('/src/') || path.includes('/src/levels/')) continue;
    const visit = (node: ts.Node) => {
      const property = ts.isPropertyAccessExpression(node) ? node.name
        : ts.isElementAccessExpression(node) ? node.argumentExpression : undefined;
      if (property) {
        const symbol = checker.getSymbolAtLocation(property);
        if (symbol && (symbol.declarations?.some(d => d.getSourceFile().fileName.replaceAll('\\', '/').includes('/src/levels/')) ||
          (invocationFiles.has(symbol) && !path.endsWith('/' + invocationFiles.get(symbol)))))
          failures.push(`${path}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${node.getText(source)} -> ${[...new Set(symbol.declarations!.map(d => d.getSourceFile().fileName).filter(p => p.includes('/src/levels/')))].join(',')}`);
      }
      if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
        const owner = node.parent.parent;
        const initializer = ts.isVariableDeclaration(owner) ? owner.initializer : ts.isParameter(owner) ? owner : undefined;
        const key = node.propertyName ?? node.name;
        if (initializer && ts.isIdentifier(key)) {
          const symbol = checker.getTypeAtLocation(initializer).getProperty(key.text);
          if (symbol && (symbol.declarations?.some(d => d.getSourceFile().fileName.replaceAll('\\', '/').includes('/src/levels/')) ||
          (invocationFiles.has(symbol) && !path.endsWith('/' + invocationFiles.get(symbol)))))
            failures.push(`${path}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${node.getText(source)} -> ${[...new Set(symbol.declarations!.map(d => d.getSourceFile().fileName).filter(p => p.includes('/src/levels/')))].join(',')}`);
        }
      }
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.InKeyword && ts.isStringLiteral(node.left)) {
        const symbol = checker.getTypeAtLocation(node.right).getProperty(node.left.text);
        if (symbol && (symbol.declarations?.some(d => d.getSourceFile().fileName.replaceAll('\\', '/').includes('/src/levels/')) ||
          (invocationFiles.has(symbol) && !path.endsWith('/' + invocationFiles.get(symbol)))))
          failures.push(`${path}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${node.getText(source)} -> ${[...new Set(symbol.declarations!.map(d => d.getSourceFile().fileName).filter(p => p.includes('/src/levels/')))].join(',')}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return failures;
}

test('shared simulation cannot read fields declared by a level package', () => {
  expect(sharedLevelReads(architectureProgram())).toEqual([]);
});

test('level-owned read guard catches augmented, optional, destructured and in-operator reads', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'level-read-'));
  try {
    mkdirSync(resolve(root, 'src/levels/L10'), { recursive: true }); mkdirSync(resolve(root, 'src/shared'), { recursive: true });
    writeFileSync(resolve(root, 'src/types.ts'), 'export interface Actor { ordinary?: boolean }');
    writeFileSync(resolve(root, 'src/levels/L10/augment.ts'), "import '../../types'; declare module '../../types' { interface Actor { mega?: boolean } }");
    writeFileSync(resolve(root, 'src/shared/read.ts'), "import '../levels/L10/augment'; import type { Actor } from '../types'; export const a=(x:Actor)=>x.mega; export const b=(x:Actor)=>x?.mega; export const c=({mega}:Actor)=>mega; export const d=(x:Actor)=>'mega' in x;");
    expect(sharedLevelReads(architectureProgram(root, ['src/types.ts','src/levels/L10/augment.ts','src/shared/read.ts']))).toHaveLength(4);
  } finally { rmSync(root, { recursive: true, force: true }); }
});


test('seven original shared Mega declarations reject reads outside the declared invocation file', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'mega-read-probe-'));
  const names = ['pursuit', 'proximityNotice', 'megaStaggerReady', 'pipeBombReady', 'megaRocketIds', 'megaPhase', 'megaWeakTicks'];
  try {
    mkdirSync(resolve(root, 'src/shared'), { recursive: true });
    writeFileSync(resolve(root, 'src/types.ts'), `export interface Actor { ${names.map(name => `${name}?: number`).join(';')} }`);
    const reads = "import type { Actor } from '../types'; export function read(x: Actor) { return [" + names.map(name => `x.${name}`).join(',') + ']; }';
    writeFileSync(resolve(root, 'src/shared/probe.ts'), reads);
    writeFileSync(resolve(root, 'src/shared/invoke.ts'), reads);
    const program = architectureProgram(root, ['src/types.ts', 'src/shared/probe.ts', 'src/shared/invoke.ts']);
    const source = program.getSourceFile(resolve(root, 'src/types.ts'))!;
    const actor = source.statements.find(ts.isInterfaceDeclaration)!;
    const fields = program.getTypeChecker().getTypeAtLocation(actor).getProperties();
    const invocations = new Map(fields.map(field => [field, 'src/shared/invoke.ts']));
    const violations = sharedLevelReads(program, invocations);
    expect(violations).toHaveLength(7);
    expect(violations.every(line => line.includes('/shared/probe.ts:'))).toBe(true);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
