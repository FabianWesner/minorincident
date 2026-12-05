/** Resolve rules leaves by their TypeScript declarations rather than their spelling. This includes aliases such as
 * sys.rules, destructured rules groups, and imported helper arguments whose parameter is a LevelRules group. */
import ts from 'typescript';
import { resolve } from 'node:path';
import { architectureProgram, architectureAliasNames, architectureSymbol, architectureRootSymbol } from './architectureProgram';

// Resolve TypeScript's predicates once for the hot tree walks.
const {
  SyntaxKind,
  TypeFlags,
  forEachChild,
  isArrowFunction,
  isBinaryExpression,
  isBindingElement,
  isBlock,
  isCallExpression,
  isConditionalExpression,
  isDoStatement,
  isElementAccessExpression,
  isForStatement,
  isFunctionDeclaration,
  isIdentifier,
  isIfStatement,
  isInterfaceDeclaration,
  isMethodDeclaration,
  isNumericLiteral,
  isObjectBindingPattern,
  isParenthesizedExpression,
  isParameter,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isReturnStatement,
  isVariableDeclaration,
  isWhileStatement,
} = ts;

/** These expressions cannot contribute paths or parameter dependencies to the existing tracer. */
function untraceable(node: ts.Expression): boolean {
  if (
    node.kind === SyntaxKind.StringLiteral &&
    !isElementAccessExpression(node.parent) &&
    !(isCallExpression(node.parent) && node.parent.arguments[1] === node)
  )
    return true;
  // Keep property-name strings above because TypeScript can bind them as declarations.
  return (
    node.kind === SyntaxKind.NumericLiteral ||
    node.kind === SyntaxKind.TrueKeyword ||
    node.kind === SyntaxKind.FalseKeyword ||
    node.kind === SyntaxKind.NullKeyword ||
    node.kind === SyntaxKind.ObjectLiteralExpression ||
    node.kind === SyntaxKind.ArrayLiteralExpression ||
    node.kind === SyntaxKind.NewExpression ||
    node.kind === SyntaxKind.TemplateExpression ||
    node.kind === SyntaxKind.RegularExpressionLiteral ||
    node.kind === SyntaxKind.SpreadElement ||
    node.kind === SyntaxKind.NonNullExpression ||
    node.kind === SyntaxKind.AsExpression ||
    node.kind === SyntaxKind.AwaitExpression ||
    node.kind === SyntaxKind.SatisfiesExpression ||
    node.kind === SyntaxKind.FunctionExpression ||
    (isBinaryExpression(node) && node.operatorToken.kind !== SyntaxKind.QuestionQuestionToken)
  );
}

// Keep symbol resolution, wrapper tracing, and sentinel reporting together so they share the same TypeScript program.
// eslint-disable-next-line max-lines-per-function
export function ruleSentinels(
  files: string[],
  root = process.cwd(),
  oneLevelNullableObjects: ReadonlySet<string> = new Set(),
): { file: string; line: number; path: string; code: string }[] {
  const contractFile = resolve(root, 'src/sim/level/levelRules.ts');
  const program = architectureProgram(root, [...files, 'src/sim/level/levelRules.ts']);
  const checker = program.getTypeChecker();
  const contract = program.getSourceFile(contractFile)!;
  const rules = contract.statements.find(node => isInterfaceDeclaration(node) && node.name.text === 'LevelRules')!;
  const paths = ruleLeafSymbols(checker, rules);
  // A property can bind directly to a rule member or a namespace-exported variable alias.
  // Other properties derive their path from a tracked receiver parameter, without resolving its unrelated type.
  const propertyNames = new Set([...paths.keys()].map(symbol => symbol.name));
  for (const name of architectureAliasNames(program)) propertyNames.add(name);
  const symbols = new WeakMap<ts.Expression, ts.Symbol | undefined>();
  function candidateSymbol(node: ts.Expression): ts.Symbol | undefined {
    if (!isIdentifier(node) && !isPropertyAccessExpression(node) && !isElementAccessExpression(node)) return undefined;
    if (isPropertyAccessExpression(node) && !propertyNames.has(node.name.text)) return undefined;
    if (!symbols.has(node)) symbols.set(node, architectureSymbol(checker, isPropertyAccessExpression(node) ? node.name : node));
    return symbols.get(node);
  }
  const parameters = new Map<ts.Symbol, Set<string>>();
  const finiteTypes = new Map<ts.Type, boolean>();
  const callableSignatures = new Map<ts.Type, readonly ts.Signature[]>();
  function signaturesOf(expression: ts.Expression): readonly ts.Signature[] {
    const type = checker.getNonNullableType(checker.getTypeAtLocation(expression));
    let signatures = callableSignatures.get(type);
    if (!signatures) {
      signatures = type.getCallSignatures();
      callableSignatures.set(type, signatures);
    }
    return signatures;
  }
  function tracedReturn(node: ts.CallExpression): ts.Expression | undefined {
    const signatures = signaturesOf(node.expression);
    // With one signature the declaration is fixed; only overload selection needs argument inference.
    const decl = (signatures.length === 1 ? signatures[0] : checker.getResolvedSignature(node))?.declaration;
    if (!decl || !(isFunctionDeclaration(decl) || isMethodDeclaration(decl) || isArrowFunction(decl))) return undefined;
    const body = decl.body;
    return body && isBlock(body) ? body.statements.find(isReturnStatement)?.expression : body && isArrowFunction(decl) ? body : undefined;
  }
  const rulePaths = new WeakMap<ts.Expression, string | undefined>();
  function rulePath(node: ts.Expression, seen = new Set<ts.Node>()): string | undefined {
    if (seen.size) return resolveRulePath(node, seen);
    if (rulePaths.has(node)) return rulePaths.get(node);
    const path = resolveRulePath(node, seen);
    rulePaths.set(node, path);
    return path;
  }
  function resolveRulePath(node: ts.Expression, seen: Set<ts.Node>): string | undefined {
    if (seen.has(node)) return undefined;
    seen.add(node);
    if (isParenthesizedExpression(node)) return rulePath(node.expression, seen);
    const symbol = candidateSymbol(node);
    if (symbol && paths.has(symbol)) return paths.get(symbol);
    const declaration = symbol?.valueDeclaration;
    if (declaration && isVariableDeclaration(declaration) && declaration.initializer) return rulePath(declaration.initializer, seen);
    if (declaration && isBindingElement(declaration) && isObjectBindingPattern(declaration.parent)) {
      const owner = declaration.parent.parent;
      const source =
        isVariableDeclaration(owner) && owner.initializer
          ? owner.initializer
          : isParameter(owner) || isBindingElement(owner)
            ? owner
            : undefined;
      if (source) {
        const base = isVariableDeclaration(owner) && owner.initializer ? rulePath(owner.initializer, seen) : undefined;
        const key = declaration.propertyName ?? declaration.name;
        const property = isIdentifier(key)
          ? checker.getNonNullableType(checker.getTypeAtLocation(source)).getProperty(key.text)
          : undefined;
        const member = property && architectureRootSymbol(checker, property);
        if (member && paths.has(member)) return paths.get(member);
        if (base && isIdentifier(key)) return `${base}.${key.text}`;
      }
    }
    return undefined;
  }
  const settledArguments = new WeakMap<ts.Expression, string[]>();
  function candidates(node: ts.Expression, seen = new Set<ts.Node>(), dependencies?: Set<ts.Symbol>): string[] {
    if (!dependencies && !seen.size && settledArguments.has(node)) return settledArguments.get(node)!;
    if (seen.has(node)) return [];
    seen.add(node);
    if (isParenthesizedExpression(node)) return candidates(node.expression, seen, dependencies);
    // Arithmetic aliases still carry the rule value. Visit operands so the leaf is
    // reported at the eventual comparison, while literals naturally contribute nothing.
    if (isBinaryExpression(node) && [SyntaxKind.PlusToken, SyntaxKind.MinusToken, SyntaxKind.AsteriskToken, SyntaxKind.SlashToken].includes(node.operatorToken.kind))
      return [...new Set([...candidates(node.left, new Set(seen), dependencies), ...candidates(node.right, new Set(seen), dependencies)])];
    if (isPrefixUnaryExpression(node) && node.operator === SyntaxKind.ExclamationToken) return candidates(node.operand, seen, dependencies);
    if (isArrowFunction(node)) {
      if (isBlock(node.body)) {
        const ret = node.body.statements.find(isReturnStatement)?.expression;
        return ret ? candidates(ret, seen, dependencies) : [];
      }
      return candidates(node.body, seen, dependencies);
    }
    if (untraceable(node)) return [];
    const direct = rulePath(node);
    if (direct) return [direct];
    if (isBinaryExpression(node) && node.operatorToken.kind === SyntaxKind.QuestionQuestionToken)
      return [...new Set([...candidates(node.left, new Set(seen), dependencies), ...candidates(node.right, new Set(seen), dependencies)])];
    if (isConditionalExpression(node))
      return [
        ...new Set([...candidates(node.whenTrue, new Set(seen), dependencies), ...candidates(node.whenFalse, new Set(seen), dependencies)]),
      ];
    if (isCallExpression(node)) {
      if (isPropertyAccessExpression(node.expression) && node.expression.expression.getText() === 'Math' && ['round', 'min', 'max'].includes(node.expression.name.text))
        return [...new Set(node.arguments.flatMap(argument => candidates(argument, new Set(seen), dependencies)))];
      const ret = tracedReturn(node);
      if (ret) return candidates(ret, seen, dependencies);
    }
    const symbol = candidateSymbol(node);
    if (symbol) dependencies?.add(symbol);
    if (symbol && parameters.has(symbol)) return [...parameters.get(symbol)!];
    if (isPropertyAccessExpression(node)) {
      const base = candidates(node.expression, new Set(seen), dependencies);
      if (base.length) return base.map(path => `${path}.${node.name.text}`);
    }
    const declaration = symbol?.valueDeclaration;
    return declaration && isVariableDeclaration(declaration) && declaration.initializer
      ? candidates(declaration.initializer, seen, dependencies)
      : [];
  }
  traceParameters(
    files.map(file => program.getSourceFile(resolve(root, file))!),
    checker,
    (node, dependencies) => candidates(node, new Set(), dependencies),
    parameters,
    settledArguments,
  );
  const found: { file: string; line: number; path: string; code: string }[] = [];
  const nullableObject = (path: string): boolean => {
    return oneLevelNullableObjects.has(path);
  };
  /** A literal that switches a leaf off instead of measuring it: 0, 1, null, undefined or Infinity. */
  function sentinel(node: ts.Expression): boolean {
    if (isParenthesizedExpression(node)) return sentinel(node.expression);
    return (
      (isNumericLiteral(node) && (node.text === '0' || node.text === '1')) ||
      node.kind === SyntaxKind.NullKeyword ||
      (isIdentifier(node) && (node.text === 'Infinity' || node.text === 'undefined'))
    );
  }
  function finiteSentinel(node: ts.CallExpression, file: string, source: ts.SourceFile): void {
    if (node.arguments.length === 1 && !untraceable(node.arguments[0])) {
      const leaves = candidates(node.arguments[0]);
      if (leaves.length) {
        const type = checker.getNonNullableType(checker.getTypeAtLocation(node.expression));
        let finite = finiteTypes.get(type);
        if (finite === undefined) {
          finite = type.getCallSignatures().some(signature => {
            const declaration = signature.declaration;
            return (
              !!declaration &&
              'name' in declaration &&
              declaration.name?.getText() === 'isFinite' &&
              program.isSourceFileDefaultLibrary(declaration.getSourceFile())
            );
          });
          finiteTypes.set(type, finite);
        }
        if (finite)
          for (const leaf of leaves)
            found.push({ file, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, path: leaf, code: node.getText() });
      }
    }
  }
  for (const file of files) {
    const source = program.getSourceFile(resolve(root, file))!;
    function walk(node: ts.Node): void {
      if (isBinaryExpression(node)) {
        const op = node.operatorToken.kind;
        if (op === SyntaxKind.QuestionQuestionToken)
          for (const leaf of candidates(node.left))
            if (nullableObject(leaf))
              found.push({ file, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, path: leaf, code: node.getText() });
        const comparison =
          op === SyntaxKind.EqualsEqualsEqualsToken ||
          op === SyntaxKind.ExclamationEqualsEqualsToken ||
          op === SyntaxKind.EqualsEqualsToken ||
          op === SyntaxKind.ExclamationEqualsToken ||
          op === SyntaxKind.GreaterThanToken ||
          op === SyntaxKind.GreaterThanEqualsToken ||
          op === SyntaxKind.LessThanToken ||
          op === SyntaxKind.LessThanEqualsToken;
        // Both operand orders matter: a leaf may be tested positively (`radius > 0`) or negatively (`radius <= 0`).
        const neutralRight = sentinel(node.right);
        const path = comparison
          ? neutralRight
            ? candidates(node.left)
            : sentinel(node.left)
              ? candidates(node.right)
              : []
          : [];
        const relevantPath = path;
        if (relevantPath.length) {
          const operand = neutralRight ? node.left : node.right;
          const type = checker.getNonNullableType(checker.getTypeAtLocation(operand));
          // Nullable object leaves are switches when their presence is tested; data tables remain data.
          if (!(type.flags & TypeFlags.Object) || relevantPath.some(nullableObject))
            for (const leaf of relevantPath)
              found.push({ file, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, path: leaf, code: node.getText() });
        }
      }
      if (isPrefixUnaryExpression(node) && node.operator === SyntaxKind.ExclamationToken) {
        for (const leaf of candidates(node.operand)) {
          const type = checker.getNonNullableType(checker.getTypeAtLocation(node.operand));
          const raw = checker.getTypeAtLocation(node.operand);
          const nullable =
            raw.isUnion() &&
            raw.types.some(part => part.flags & TypeFlags.Null) &&
            raw.types.some(part => part.flags & TypeFlags.NumberLike);
          // `!leaf` on a number is a zero test, exactly like `leaf === 0`.
          if ((type.flags & TypeFlags.Object && nullableObject(leaf)) || nullable || type.flags & TypeFlags.NumberLike)
            found.push({ file, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, path: leaf, code: node.getText() });
        }
      }
      if (
        isIfStatement(node) ||
        isConditionalExpression(node) ||
        isWhileStatement(node) ||
        isDoStatement(node) ||
        isForStatement(node) ||
        (isBinaryExpression(node) &&
          (node.operatorToken.kind === SyntaxKind.AmpersandAmpersandToken || node.operatorToken.kind === SyntaxKind.BarBarToken))
      ) {
        const conditions = (expression: ts.Expression): ts.Expression[] =>
          isBinaryExpression(expression) &&
          (expression.operatorToken.kind === SyntaxKind.AmpersandAmpersandToken || expression.operatorToken.kind === SyntaxKind.BarBarToken)
            ? [...conditions(expression.left), ...conditions(expression.right)]
            : [expression];
        const expression = isBinaryExpression(node)
          ? node.left
          : isForStatement(node) || isConditionalExpression(node)
            ? node.condition
            : node.expression;
        for (const condition of expression ? conditions(expression) : [])
          for (const leaf of candidates(condition)) {
            const type = checker.getNonNullableType(checker.getTypeAtLocation(condition));
            const raw = checker.getTypeAtLocation(condition);
            const nullable =
              raw.isUnion() &&
              raw.types.some(part => part.flags & TypeFlags.Null) &&
              raw.types.some(part => part.flags & TypeFlags.NumberLike);
            if ((type.flags & TypeFlags.Object && nullableObject(leaf)) || nullable)
              found.push({
                file,
                line: source.getLineAndCharacterOfPosition(condition.getStart()).line + 1,
                path: leaf,
                code: condition.getText(),
              });
          }
      }
      if (isCallExpression(node)) finiteSentinel(node, file, source);
      forEachChild(node, walk);
    }
    walk(source);
  }
  return found;
}

function ruleLeafSymbols(checker: ts.TypeChecker, rules: ts.Node): Map<ts.Symbol, string> {
  const paths = new Map<ts.Symbol, string>();
  function collect(type: ts.Type, path: string, seen = new Set<ts.Type>()): void {
    type = checker.getNonNullableType(type);
    if (seen.has(type) || checker.isArrayType(type) || !(type.flags & TypeFlags.Object)) return;
    for (const property of type.getProperties()) {
      const declaration = property.valueDeclaration ?? property.declarations?.[0];
      if (!declaration) continue;
      const next = path ? `${path}.${property.name}` : property.name;
      paths.set(architectureRootSymbol(checker, property), next);
      collect(checker.getTypeOfSymbolAtLocation(property, declaration), next, new Set(seen).add(type));
    }
  }
  collect(checker.getTypeAtLocation(rules), '');
  return paths;
}

function traceParameters(
  sources: ts.SourceFile[],
  checker: ts.TypeChecker,
  candidates: (node: ts.Expression, dependencies: Set<ts.Symbol>) => string[],
  parameters: Map<ts.Symbol, Set<string>>,
  settledArguments: WeakMap<ts.Expression, string[]>,
): void {
  // Process arguments in the same source order as the original fixed-point walk.
  // A changed parameter only invalidates arguments that read that symbol; earlier
  // readers run in the next pass, while later readers can run in this pass.
  const tasks: { call: ts.CallExpression; argument: ts.Expression; index: number; dependencies: Set<ts.Symbol> }[] = [];
  function collect(node: ts.Node): void {
    if (isCallExpression(node))
      for (const [index, argument] of node.arguments.entries())
        if (!untraceable(argument)) tasks.push({ call: node, argument, index, dependencies: new Set() });
    forEachChild(node, collect);
  }
  for (const source of sources) collect(source);
  const readers = new Map<ts.Symbol, Set<number>>();
  let pending = new Uint8Array(tasks.length).fill(1);
  while (pending.some(Boolean)) {
    const next = new Uint8Array(tasks.length);
    for (let i = 0; i < tasks.length; i++) {
      if (!pending[i]) continue;
      const task = tasks[i];
      for (const symbol of task.dependencies) readers.get(symbol)?.delete(i);
      const dependencies = (task.dependencies = new Set());
      const paths = candidates(task.argument, dependencies);
      // At the fixed point every argument summary is current; the reporting walk can reuse even empty summaries.
      settledArguments.set(task.argument, paths);
      for (const symbol of dependencies) {
        const indexes = readers.get(symbol) ?? new Set<number>();
        indexes.add(i);
        readers.set(symbol, indexes);
      }
      if (!paths.length) continue;
      const resolved = checker.getResolvedSignature(task.call)?.getParameters()[task.index];
      if (!resolved) continue;
      const parameter = architectureRootSymbol(checker, resolved);
      const values = parameters.get(parameter) ?? new Set<string>();
      let changed = false;
      for (const path of paths)
        if (!values.has(path)) {
          values.add(path);
          changed = true;
        }
      if (!changed) continue;
      parameters.set(parameter, values);
      for (const reader of readers.get(parameter) ?? []) {
        if (reader > i) pending[reader] = 1;
        else next[reader] = 1;
      }
    }
    pending = next;
  }
}
