/** Resolve rules leaves by their TypeScript declarations rather than their spelling. This includes aliases such as
 * sys.rules, destructured rules groups, and imported helper arguments whose parameter is a LevelRules group. */
import ts from 'typescript';
import { resolve } from 'node:path';

// Keep symbol resolution, wrapper tracing, and sentinel reporting together so they share the same TypeScript program.
// eslint-disable-next-line max-lines-per-function
export function ruleSentinels(
  files: string[],
  root = process.cwd(),
  oneLevelNullableObjects: ReadonlySet<string> = new Set(),
): { file: string; line: number; path: string; code: string }[] {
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
    if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken)
      return candidates(node.operand, seen);
    if (ts.isArrowFunction(node)) {
      if (ts.isBlock(node.body)) {
        const ret = node.body.statements.find(ts.isReturnStatement)?.expression;
        return ret ? candidates(ret, seen) : [];
      }
      return candidates(node.body, seen);
    }
    const direct = rulePath(node);
    if (direct) return [direct];
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)
      return [...new Set([...candidates(node.left, new Set(seen)), ...candidates(node.right, new Set(seen))])];
    if (ts.isConditionalExpression(node))
      return [...new Set([...candidates(node.whenTrue, new Set(seen)), ...candidates(node.whenFalse, new Set(seen))])];
    if (ts.isCallExpression(node)) {
      const decl = checker.getResolvedSignature(node)?.declaration;
      if (decl && (ts.isFunctionDeclaration(decl) || ts.isMethodDeclaration(decl) || ts.isArrowFunction(decl))) {
        const body = decl.body;
        if (body && ts.isBlock(body)) {
          const ret = body.statements.find(ts.isReturnStatement)?.expression;
          if (ret) return candidates(ret, seen);
        } else if (body && ts.isArrowFunction(decl)) return candidates(body, seen);
      }
    }
    const symbol = checker.getSymbolAtLocation(ts.isPropertyAccessExpression(node) ? node.name : node);
    if (symbol && parameters.has(symbol)) return [...parameters.get(symbol)!];
    if (ts.isPropertyAccessExpression(node)) {
      const base = candidates(node.expression, new Set(seen));
      if (base.length) return base.map(path => `${path}.${node.name.text}`);
    }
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
  const nullableObject = (path: string): boolean => {
    return oneLevelNullableObjects.has(path);
  };
  function sentinel(node: ts.Expression): boolean {
    if (ts.isParenthesizedExpression(node)) return sentinel(node.expression);
    return (
      (ts.isNumericLiteral(node) && node.text === '0') ||
      node.kind === ts.SyntaxKind.NullKeyword ||
      (ts.isIdentifier(node) && (node.text === 'Infinity' || node.text === 'undefined'))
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
        if (op === ts.SyntaxKind.QuestionQuestionToken)
          for (const leaf of candidates(node.left))
            if (nullableObject(leaf)) found.push({ file, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, path: leaf, code: node.getText() });
        const equality = op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsEqualsToken;
        const positive = op === ts.SyntaxKind.GreaterThanToken && zero(node.right);
        const reversedPositive = op === ts.SyntaxKind.LessThanToken && zero(node.left);
        const path =
          sentinel(node.right) && (equality || positive)
            ? candidates(node.left)
            : (equality && sentinel(node.left)) || reversedPositive
              ? candidates(node.right)
              : [];
        const relevantPath = path;
        const operand = sentinel(node.right) ? node.left : node.right;
        const type = checker.getNonNullableType(checker.getTypeAtLocation(operand));
        // Nullable object leaves are switches when their presence is tested; data tables remain data.
        if (!(type.flags & ts.TypeFlags.Object) || relevantPath.some(nullableObject))
          for (const leaf of relevantPath)
            found.push({ file, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, path: leaf, code: node.getText() });
      }
      if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken) {
        for (const leaf of candidates(node.operand)) {
          const type = checker.getNonNullableType(checker.getTypeAtLocation(node.operand));
          if ((type.flags & ts.TypeFlags.Object) && nullableObject(leaf))
            found.push({ file, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, path: leaf, code: node.getText() });
        }
      }
      if (ts.isIfStatement(node) || ts.isConditionalExpression(node) || ts.isWhileStatement(node) || ts.isDoStatement(node) || ts.isForStatement(node) ||
        (ts.isBinaryExpression(node) && (node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken || node.operatorToken.kind === ts.SyntaxKind.BarBarToken))) {
        const conditions = (expression: ts.Expression): ts.Expression[] =>
          ts.isBinaryExpression(expression) && (expression.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken || expression.operatorToken.kind === ts.SyntaxKind.BarBarToken)
            ? [...conditions(expression.left), ...conditions(expression.right)]
            : [expression];
        const expression = ts.isBinaryExpression(node) ? node.left : ts.isForStatement(node) || ts.isConditionalExpression(node) ? node.condition : node.expression;
        for (const condition of expression ? conditions(expression) : []) for (const leaf of candidates(condition)) {
          const type = checker.getNonNullableType(checker.getTypeAtLocation(condition));
          if ((type.flags & ts.TypeFlags.Object) && nullableObject(leaf))
            found.push({ file, line: source.getLineAndCharacterOfPosition(condition.getStart()).line + 1, path: leaf, code: condition.getText() });
        }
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
