/** Level policy architecture measurements. Count actual rule values so defaults and data factories are included;
 * resolve hook symbols through TypeScript so imports, aliases, spreads and wrappers cannot hide a supplied method. */
import ts from 'typescript';
import { resolve } from 'node:path';

/** Resolve nested rule interfaces and aliases as well as inline groups. */
export function booleanRulePaths(root = process.cwd(), source = 'src/sim/level/levelRules.ts', contract = 'LevelRules'): Set<string> {
  const file = resolve(root, source);
  const program = ts.createProgram([file], {
    target: ts.ScriptTarget.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    module: ts.ModuleKind.ESNext,
  });
  const checker = program.getTypeChecker();
  const declaration = program
    .getSourceFile(file)!
    .statements.find(node => ts.isInterfaceDeclaration(node) && node.name.text === contract)!;
  const paths = new Set<string>();
  function collect(type: ts.Type, prefix: string, seen = new Set<ts.Type>()): void {
    type = checker.getNonNullableType(type);
    if (type.flags & (ts.TypeFlags.Boolean | ts.TypeFlags.BooleanLiteral)) {
      paths.add(prefix);
      return;
    }
    if (seen.has(type) || checker.isArrayType(type) || !(type.flags & ts.TypeFlags.Object)) return;
    for (const property of type.getProperties()) {
      const node = property.valueDeclaration ?? property.declarations?.[0];
      if (node)
        collect(
          checker.getTypeOfSymbolAtLocation(property, node),
          prefix ? `${prefix}.${property.name}` : property.name,
          new Set(seen).add(type),
        );
    }
  }
  collect(checker.getTypeAtLocation(declaration), '');
  return paths;
}

/** Count actual rule values, including defaults and values computed by data factories. */
export function booleanImplementations(paths: ReadonlySet<string>, rules: readonly unknown[], enabled = true): Map<string, Set<string>> {
  const implementations = new Map<string, Set<string>>();
  for (const path of paths) {
    const levels = new Set<string>();
    for (const [i, rule] of rules.entries()) {
      let value: unknown = rule;
      for (const name of path.split('.')) value = value && typeof value === 'object' ? (value as Record<string, unknown>)[name] : undefined;
      if (value === enabled) levels.add(`L${i + 1}`);
    }
    implementations.set(path, levels);
  }
  return implementations;
}

export function levelHookImplementations(root = process.cwd()): Map<string, Set<string>> {
  const roots = Array.from({ length: 10 }, (_, i) => resolve(root, `src/levels/L${i + 1}/hooks.ts`));
  const program = ts.createProgram(roots, {
    target: ts.ScriptTarget.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    module: ts.ModuleKind.ESNext,
  });
  const checker = program.getTypeChecker();
  const implementations = new Map<string, Set<string>>();

  function declaration(expression: ts.Expression): ts.Expression | undefined {
    if (ts.isAsExpression(expression) || ts.isSatisfiesExpression(expression) || ts.isParenthesizedExpression(expression))
      return expression.expression;
    if (!ts.isIdentifier(expression) && !ts.isPropertyAccessExpression(expression)) return undefined;
    let symbol = checker.getSymbolAtLocation(ts.isPropertyAccessExpression(expression) ? expression.name : expression);
    if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
    const node = symbol?.valueDeclaration;
    if (node && (ts.isVariableDeclaration(node) || ts.isPropertyAssignment(node))) return node.initializer;
    if (node && ts.isShorthandPropertyAssignment(node)) {
      const value = checker.getShorthandAssignmentValueSymbol(node)?.valueDeclaration;
      return value && ts.isVariableDeclaration(value) ? value.initializer : undefined;
    }
    return undefined;
  }

  function object(expression: ts.Expression, seen = new Set<ts.Node>()): ts.ObjectLiteralExpression | undefined {
    if (seen.has(expression)) throw new Error(`Cyclic level policy expression: ${expression.getText()}`);
    if (ts.isObjectLiteralExpression(expression)) return expression;
    const value = declaration(expression);
    return value ? object(value, new Set(seen).add(expression)) : undefined;
  }

  function properties(expression: ts.Expression): Map<string, ts.Expression | ts.MethodDeclaration> {
    const result = new Map<string, ts.Expression | ts.MethodDeclaration>();
    const literal = object(expression);
    if (!literal) throw new Error(`Expected a resolvable level policy object: ${expression.getText()}`);
    for (const property of literal.properties) {
      if (ts.isSpreadAssignment(property)) {
        for (const [name, value] of properties(property.expression)) result.set(name, value);
      } else if (ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property) || ts.isMethodDeclaration(property)) {
        if (!ts.isIdentifier(property.name) && !ts.isStringLiteral(property.name) && !ts.isNumericLiteral(property.name))
          throw new Error('Computed policy names require scanner support');
        const value = ts.isPropertyAssignment(property)
          ? property.initializer
          : ts.isShorthandPropertyAssignment(property)
            ? property.name
            : property;
        result.set(property.name.text, value);
      } else throw new Error(`Unsupported policy property: ${property.getText()}`);
    }
    return result;
  }

  function collect(expression: ts.Expression, prefix: string, level: string, supplied = properties(expression)): void {
    for (const [name, value] of supplied) {
      const path = prefix ? `${prefix}.${name}` : name;
      const callable =
        ts.isMethodDeclaration(value) || checker.getNonNullableType(checker.getTypeAtLocation(value)).getCallSignatures().length > 0;
      if (callable) {
        const levels = implementations.get(path) ?? new Set<string>();
        levels.add(level);
        implementations.set(path, levels);
      }
      if (!ts.isMethodDeclaration(value) && object(value)) collect(value, path, level);
    }
  }

  for (const [i, file] of roots.entries()) {
    const source = program.getSourceFile(file)!;
    const name = `level${i + 1}Hooks`;
    const node = source.statements
      .flatMap(statement => (ts.isVariableStatement(statement) ? [...statement.declarationList.declarations] : []))
      .find(item => ts.isIdentifier(item.name) && item.name.text === name);
    if (!node?.initializer) throw new Error(`Missing ${name}`);
    collect(node.initializer, '', `L${i + 1}`);
  }
  return implementations;
}
