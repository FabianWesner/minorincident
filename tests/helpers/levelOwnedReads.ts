import ts from 'typescript';
import { architectureRootSymbol } from './architectureProgram';
import { entityFieldWriters, entityFieldSymbols } from './entityFieldWriters';

export function sharedLevelReads(program: ts.Program, invocationFiles: ReadonlyMap<ts.Symbol, string> = new Map()): string[] {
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

export function singleOwnerInvocations(program: ts.Program, seams: Readonly<Record<string, { invocationFile?: string; reason?: string }>>): Map<ts.Symbol, string> {
  const owners = entityFieldWriters(program, true);
  return new Map([...entityFieldSymbols(program)].flatMap(([symbol, name]) => {
    const levels = owners.get(name);
    if (!levels || levels.has('shared')) return [];
    return [[symbol, seams[name]?.invocationFile ?? `UNDECLARED:${name}`] as const];
  }));
}

