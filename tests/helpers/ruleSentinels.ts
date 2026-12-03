/** Resolve rules leaves by their TypeScript declarations rather than their spelling. This includes aliases such as
 * sys.rules, destructured rules groups, and imported helper arguments whose parameter is a LevelRules group. */
import ts from 'typescript';
import { resolve } from 'node:path';

export function ruleSentinels(files: string[], root = process.cwd()): { file: string; line: number; path: string; code: string }[] {
  const contractFile = resolve(root, 'src/sim/level/levelRules.ts');
  const program = ts.createProgram([...files.map(file => resolve(root, file)), contractFile], {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strictNullChecks: true,
  });
  const checker = program.getTypeChecker();
  const contract = program.getSourceFile(contractFile)!;
  const rules = contract.statements.find(node => ts.isInterfaceDeclaration(node) && node.name.text === 'LevelRules')!;
  const paths = ruleLeafSymbols(checker, rules);
  const parameters = new Map<ts.Symbol, Set<string>>();
  function rulePath(node: ts.Expression, seen = new Set<ts.Node>()): string | undefined {
    if (seen.has(node)) return undefined;
    seen.add(node);
    if (ts.isParenthesizedExpression(node)) return rulePath(node.expression, seen);
    const symbol = checker.getSymbolAtLocation(ts.isPropertyAccessExpression(node) ? node.name : node);
    if (symbol && paths.has(symbol)) return paths.get(symbol);
    const declaration = symbol?.valueDeclaration;
    if (declaration && ts.isVariableDeclaration(declaration) && declaration.initializer) return rulePath(declaration.initializer, seen);
    if (declaration && ts.isBindingElement(declaration) && ts.isObjectBindingPattern(declaration.parent)) {
      const owner = declaration.parent.parent;
      if (ts.isVariableDeclaration(owner) && owner.initializer) {
        const base = rulePath(owner.initializer, seen);
        const key = declaration.propertyName ?? declaration.name;
        const property = ts.isIdentifier(key) ? checker.getTypeAtLocation(owner.initializer).getProperty(key.text) : undefined;
        if (property && paths.has(property)) return paths.get(property);
        if (base && ts.isIdentifier(key)) return `${base}.${key.text}`;
      }
    }
    return undefined;
  }
  function candidates(node: ts.Expression, seen = new Set<ts.Node>()): string[] {
    if (seen.has(node)) return [];
    seen.add(node);
    if (ts.isParenthesizedExpression(node)) return candidates(node.expression, seen);
    const direct = rulePath(node);
    if (direct) return [direct];
    const symbol = checker.getSymbolAtLocation(ts.isPropertyAccessExpression(node) ? node.name : node);
    if (symbol && parameters.has(symbol)) return [...parameters.get(symbol)!];
    const declaration = symbol?.valueDeclaration;
    return declaration && ts.isVariableDeclaration(declaration) && declaration.initializer ? candidates(declaration.initializer, seen) : [];
  }
  traceParameters(
    files.map(file => program.getSourceFile(resolve(root, file))!),
    checker,
    candidates,
    parameters,
  );
  const found: { file: string; line: number; path: string; code: string }[] = [];
  function sentinel(node: ts.Expression): boolean {
    if (ts.isParenthesizedExpression(node)) return sentinel(node.expression);
    return (
      (ts.isNumericLiteral(node) && node.text === '0') ||
      node.kind === ts.SyntaxKind.NullKeyword ||
      (ts.isIdentifier(node) && node.text === 'Infinity')
    );
  }
  function zero(node: ts.Expression): boolean {
    return ts.isParenthesizedExpression(node) ? zero(node.expression) : ts.isNumericLiteral(node) && Number(node.text) === 0;
  }
  for (const file of files) {
    const source = program.getSourceFile(resolve(root, file))!;
    function walk(node: ts.Node): void {
      if (ts.isBinaryExpression(node)) {
        const op = node.operatorToken.kind;
        const equality = op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsEqualsToken;
        const positive = op === ts.SyntaxKind.GreaterThanToken && zero(node.right);
        const reversedPositive = op === ts.SyntaxKind.LessThanToken && zero(node.left);
        const path =
          sentinel(node.right) && (equality || positive)
            ? candidates(node.left)
            : (equality && sentinel(node.left)) || reversedPositive
              ? candidates(node.right)
              : [];
        const operand = sentinel(node.right) ? node.left : node.right;
        const type = checker.getNonNullableType(checker.getTypeAtLocation(operand));
        // Optional tables/groups are data containers; their scalar leaves are inspected independently.
        if (!(type.flags & ts.TypeFlags.Object))
          for (const leaf of path)
            found.push({ file, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, path: leaf, code: node.getText() });
      }
      ts.forEachChild(node, walk);
    }
    walk(source);
  }
  return found;
}

function ruleLeafSymbols(checker: ts.TypeChecker, rules: ts.Node): Map<ts.Symbol, string> {
  const paths = new Map<ts.Symbol, string>();
  function collect(type: ts.Type, path: string, seen = new Set<ts.Type>()): void {
    type = checker.getNonNullableType(type);
    if (seen.has(type) || checker.isArrayType(type) || !(type.flags & ts.TypeFlags.Object)) return;
    for (const property of type.getProperties()) {
      const declaration = property.valueDeclaration ?? property.declarations?.[0];
      if (!declaration) continue;
      const next = path ? `${path}.${property.name}` : property.name;
      paths.set(property, next);
      collect(checker.getTypeOfSymbolAtLocation(property, declaration), next, new Set(seen).add(type));
    }
  }
  collect(checker.getTypeAtLocation(rules), '');
  return paths;
}

function traceParameters(
  sources: ts.SourceFile[],
  checker: ts.TypeChecker,
  candidates: (node: ts.Expression) => string[],
  parameters: Map<ts.Symbol, Set<string>>,
): void {
  let changed = true;
  while (changed) {
    changed = false;
    function walk(node: ts.Node): void {
      if (ts.isCallExpression(node)) {
        const signature = checker.getResolvedSignature(node);
        for (const [index, argument] of node.arguments.entries()) {
          const parameter = signature?.getParameters()[index];
          if (!parameter) continue;
          const paths = candidates(argument);
          if (!paths.length) continue;
          const values = parameters.get(parameter) ?? new Set<string>();
          for (const path of paths)
            if (!values.has(path)) {
              values.add(path);
              changed = true;
            }
          parameters.set(parameter, values);
        }
      }
      ts.forEachChild(node, walk);
    }
    for (const source of sources) walk(source);
  }
}
