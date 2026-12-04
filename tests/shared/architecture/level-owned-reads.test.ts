import { entityFieldWriters, entityFieldSymbols } from '../../helpers/entityFieldWriters';
import { levelSeams } from '../../../src/sim/level/seams';
import ts from 'typescript';
import { expect, test } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { architectureProgram, architectureRootSymbol } from '../../helpers/architectureProgram';

function sharedLevelReads(program: ts.Program, invocationFiles: ReadonlyMap<ts.Symbol, string> = new Map()): string[] {
  const checker = program.getTypeChecker(), failures: string[] = [];
  for (const source of program.getSourceFiles()) {
    const path = source.fileName.replaceAll('\\', '/');
    if (!path.includes('/src/') || path.includes('/src/levels/')) continue;
    function check(node: ts.Node, candidate: ts.Symbol | undefined): void {
      if (!candidate) return;
      const symbol = architectureRootSymbol(checker, candidate);
      const declarations = symbol.declarations ?? [];
      const levelFiles = [...new Set(declarations.map(d => d.getSourceFile().fileName.replaceAll('\\', '/'))
        .filter(file => file.includes('/src/levels/')))];
      const invocation = invocationFiles.get(symbol);
      if (levelFiles.length || (invocation !== undefined && !(ts.isBinaryExpression(node.parent) && node.parent.left === node && node.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken) && !ts.isDeleteExpression(node.parent) && !path.endsWith('/' + invocation)))
        failures.push(`${path}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${node.getText(source)} -> ${levelFiles.join(',') || invocation}`);
    }
    function property(receiver: ts.Node, name: string): ts.Symbol | undefined {
      return checker.getNonNullableType(checker.getTypeAtLocation(receiver)).getProperty(name);
    }
    function visit(node: ts.Node): void {
      if (ts.isPropertyAccessExpression(node)) check(node, checker.getSymbolAtLocation(node.name));
      if (ts.isElementAccessExpression(node)) {
        const key = checker.getTypeAtLocation(node.argumentExpression);
        if (key.isStringLiteral()) check(node, property(node.expression, key.value));
      }
      if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
        const owner = node.parent.parent;
        const receiver = ts.isVariableDeclaration(owner) ? owner.initializer : ts.isParameter(owner) ? owner : undefined;
        const key = node.propertyName ?? node.name;
        if (receiver && (ts.isIdentifier(key) || ts.isStringLiteral(key))) check(node, property(receiver, key.text));
      }
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.InKeyword) {
        const key = checker.getTypeAtLocation(node.left);
        if (key.isStringLiteral()) check(node, property(node.right, key.value));
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  return failures;
}

function singleOwnerInvocations(program: ts.Program, seams: Readonly<Record<string, { invocationFile?: string; reason?: string }>>): Map<ts.Symbol, string> {
  const owners = entityFieldWriters(program, true);
  return new Map([...entityFieldSymbols(program)].flatMap(([symbol, name]) => {
    const levels = owners.get(name);
    if (!levels || levels.has('shared')) return [];
    return [[symbol, seams[name]?.invocationFile ?? `UNDECLARED:${name}`] as const];
  }));
}

test('single-owner shared entity fields are read only at their declared invocation file', () => {
  const program = architectureProgram();
  expect(sharedLevelReads(program, singleOwnerInvocations(program, levelSeams.entityFields))).toEqual([]);
});

test('shared simulation cannot read fields declared by a level package', () => {
  expect(sharedLevelReads(architectureProgram())).toEqual([]);
});

test('level-owned read guard catches augmented, optional, destructured, mapped and indexed reads', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'level-read-'));
  try {
    mkdirSync(resolve(root, 'src/levels/L10'), { recursive: true }); mkdirSync(resolve(root, 'src/shared'), { recursive: true });
    writeFileSync(resolve(root, 'src/types.ts'), 'export interface Actor { ordinary?: boolean }');
    writeFileSync(resolve(root, 'src/levels/L10/augment.ts'), "import '../../types'; declare module '../../types' { interface Actor { mega?: boolean } }");
    writeFileSync(resolve(root, 'src/shared/read.ts'), "import '../levels/L10/augment'; import type { Actor } from '../types'; export const a=(x:Actor)=>x.mega; export const b=(x:Actor)=>x?.mega; export const c=({mega}:Actor)=>mega; export const d=(x:Actor)=>'mega' in x; export const e=(x:Readonly<Actor>)=>x.mega; export const f=(x:Actor)=>{const {'mega':renamed}=x; return renamed}; export const g=(x:Actor)=>{const key='mega' as const; return x[key]};");
    expect(sharedLevelReads(architectureProgram(root, ['src/types.ts','src/levels/L10/augment.ts','src/shared/read.ts']))).toHaveLength(7);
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


test('live ownership discovery rejects undeclared reads while recognizing ordinary shared writers', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'entity-read-owner-'));
  const names = ['pursuit', 'proximityNotice', 'megaStaggerReady', 'pipeBombReady', 'megaRocketIds', 'megaPhase', 'megaWeakTicks'];
  try {
    for (const dir of ['src/sim/world', 'src/levels/L10', 'src/shared']) mkdirSync(resolve(root, dir), { recursive: true });
    writeFileSync(resolve(root, 'src/sim/world/types.ts'), `export interface Brain { ordinary: number; ${names.map(name => `${name}?: number`).join(';')} } export interface EntitySnapshot { infected: Brain }`);
    writeFileSync(resolve(root, 'src/levels/L10/write.ts'), `import type { EntitySnapshot } from '../../sim/world/types'; export function write(e:EntitySnapshot) { e.infected.ordinary=1; ${names.map(name => `e.infected.${name}=1;`).join('')} }`);
    const reads = `import type { EntitySnapshot } from '../sim/world/types'; export function read(e:EntitySnapshot) { e.infected.ordinary=2; return [e.infected.ordinary,${names.map(name => `e.infected.${name}`).join(',')}]; }`;
    writeFileSync(resolve(root, 'src/shared/probe.ts'), reads);
    writeFileSync(resolve(root, 'src/shared/invoke.ts'), reads);
    writeFileSync(resolve(root, 'src/shared/initialize.ts'), `import type { Brain } from '../sim/world/types'; export const initial: Brain = { ordinary: 0, ${names.map(name => `${name}:0`).join(',')} };`);
    const program = architectureProgram(root, ['src/sim/world/types.ts', 'src/levels/L10/write.ts', 'src/shared/probe.ts', 'src/shared/invoke.ts', 'src/shared/initialize.ts']);
    expect(sharedLevelReads(program, singleOwnerInvocations(program, {}))).toHaveLength(14);
    const seams = Object.fromEntries(names.map(name => [`infected.${name}`, { invocationFile: 'src/shared/invoke.ts' }]));
    const failures = sharedLevelReads(program, singleOwnerInvocations(program, seams));
    expect(failures).toHaveLength(7);
    expect(failures.every(line => line.includes('/shared/probe.ts:'))).toBe(true);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
