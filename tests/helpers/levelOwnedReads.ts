import ts from 'typescript';
import { architectureRootSymbol } from './architectureProgram';
import { entityFieldWriters, entityFieldSymbols } from './entityFieldWriters';

function scanCopiedProperties(checker: ts.TypeChecker, node: ts.Node, type: ts.Type, excluded: ReadonlySet<string>, check: (node: ts.Node, symbol: ts.Symbol) => void): void {
  const sourceType = checker.getNonNullableType(type);
  const seen = new Set<ts.Symbol>();
  for (const variant of sourceType.isUnion() ? sourceType.types : [sourceType]) {
    for (const symbol of checker.getPropertiesOfType(variant)) {
      const root = architectureRootSymbol(checker, symbol);
      if (!excluded.has(symbol.name) && !seen.has(root)) { seen.add(root); check(node, symbol); }
    }
  }
}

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
    function propertyName(name: ts.PropertyName | ts.BindingName): string | undefined {
      if (ts.isIdentifier(name) || ts.isStringLiteral(name)) return name.text;
      if (ts.isComputedPropertyName(name)) {
        const type = checker.getTypeAtLocation(name.expression); if (type.isStringLiteral()) return type.value;
      }
      return undefined;
    }
    function copiedProperties(node: ts.Node, type: ts.Type, excluded: ReadonlySet<string> = new Set()): void {
      scanCopiedProperties(checker, node, type, excluded, check);
    }
    function assignmentType(node: ts.Node): ts.Type | undefined {
      const path: (string | number)[] = [];
      for (let child: ts.Node = node, parent = node.parent; parent; child = parent, parent = parent.parent) {
        if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken && contains(parent.left, node)) {
          let type = checker.getTypeAtLocation(parent.right);
          for (const name of path.reverse()) {
            const symbol = checker.getPropertyOfType(checker.getNonNullableType(type), String(name));
            if (symbol) type = checker.getTypeOfSymbolAtLocation(symbol, parent.right);
            else if (typeof name === 'number') {
              const element = checker.getIndexTypeOfType(checker.getNonNullableType(type), ts.IndexKind.Number);
              if (!element) return undefined;
              type = element;
            } else return undefined;
          }
          return type;
        }
        if (ts.isPropertyAssignment(parent)) {
          const name = propertyName(parent.name);
          if (name === undefined) return undefined;
          path.push(name);
        }
        if (ts.isArrayLiteralExpression(parent)) path.push(parent.elements.indexOf(child as ts.Expression));
        if (!ts.isObjectLiteralExpression(parent) && !ts.isArrayLiteralExpression(parent) && !ts.isPropertyAssignment(parent) && !ts.isShorthandPropertyAssignment(parent)) break;
      }
      return undefined;
    }
    function contains(ancestor: ts.Node, node: ts.Node): boolean {
      for (let parent = node.parent; parent; parent = parent.parent) if (parent === ancestor) return true;
      return false;
    }
    function visit(node: ts.Node): void {
      if (ts.isPropertyAccessExpression(node)) check(node, checker.getSymbolAtLocation(node.name));
      if (ts.isElementAccessExpression(node)) {
        const key = checker.getTypeAtLocation(node.argumentExpression);
        if (key.isStringLiteral()) check(node, property(node.expression, key.value));
      }
      if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
        const key = node.propertyName ?? node.name;
        if (node.dotDotDotToken) copiedProperties(node, checker.getTypeAtLocation(node.name));
        else {
          const name = propertyName(key);
          if (name !== undefined) check(node, checker.getPropertyOfType(checker.getNonNullableType(checker.getTypeAtLocation(node.parent)), name));
        }
      }
      if (ts.isSpreadAssignment(node)) {
        const type = assignmentType(node);
        const excluded = new Set<string>();
        if (type && ts.isObjectLiteralExpression(node.parent)) for (const sibling of node.parent.properties) {
          if (ts.isPropertyAssignment(sibling) || ts.isShorthandPropertyAssignment(sibling)) {
            const name = propertyName(sibling.name);
            if (name !== undefined) excluded.add(name);
          }
        }
        copiedProperties(node, type ?? checker.getTypeAtLocation(node.expression), excluded);
      }
      if ((ts.isShorthandPropertyAssignment(node) || ts.isPropertyAssignment(node)) && node.parent && ts.isObjectLiteralExpression(node.parent)) {
        const type = assignmentType(node);
        if (type) {
          const name = propertyName(node.name);
          if (name) check(node, checker.getPropertyOfType(checker.getNonNullableType(type), name));
        }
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

