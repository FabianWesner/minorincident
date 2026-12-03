/** Conservative control-flow evaluation for hook discriminators. Known literal arguments select branches; runtime
 * state remains unknown, so every reachable meaningful return counts. False/null/undefined no-ops do not count. */
import ts from 'typescript';

const unknown = Symbol('runtime state');
type Value = string | number | boolean | null | undefined | typeof unknown;

export function suppliesBehavior(
  fn: ts.FunctionLikeDeclaration,
  parameter?: string,
  value?: Value,
  checker?: ts.TypeChecker,
  seen = new Set<ts.Node>(),
): boolean {
  if (seen.has(fn)) return true;
  seen = new Set(seen).add(fn);
  const evaluate = expressionEvaluator(parameter, value, checker, seen);
  const meaningful = (result: Value): boolean => result !== false && result !== null && result !== undefined;
  function statement(node: ts.Statement): { supplies: boolean; continues: boolean } {
    if (ts.isReturnStatement(node)) return { supplies: !!node.expression && meaningful(evaluate(node.expression)), continues: false };
    if (ts.isBlock(node)) return statements(node.statements);
    if (ts.isIfStatement(node)) {
      const condition = evaluate(node.expression);
      const yes = condition !== unknown && !condition ? undefined : statement(node.thenStatement);
      const no =
        condition !== unknown && condition
          ? undefined
          : node.elseStatement
            ? statement(node.elseStatement)
            : { supplies: false, continues: true };
      return { supplies: !!yes?.supplies || !!no?.supplies, continues: !!yes?.continues || !!no?.continues };
    }
    if (ts.isSwitchStatement(node)) {
      const discriminant = evaluate(node.expression);
      const clauses = node.caseBlock.clauses;
      if (discriminant === unknown) return { supplies: clauses.some(clause => statements(clause.statements).supplies), continues: true };
      let start = clauses.findIndex(clause => ts.isCaseClause(clause) && evaluate(clause.expression) === discriminant);
      if (start < 0) start = clauses.findIndex(ts.isDefaultClause);
      if (start < 0) return { supplies: false, continues: true };
      return statements(clauses.slice(start).flatMap(clause => [...clause.statements]));
    }
    if (ts.isExpressionStatement(node)) return { supplies: meaningful(evaluate(node.expression)), continues: true };
    if (ts.isForStatement(node) || ts.isForOfStatement(node) || ts.isForInStatement(node) || ts.isWhileStatement(node))
      return { supplies: statement(node.statement).supplies, continues: true };
    return { supplies: false, continues: true };
  }
  function statements(nodes: readonly ts.Statement[]): { supplies: boolean; continues: boolean } {
    let supplies = false,
      continues = true;
    for (const node of nodes) {
      if (!continues) break;
      const result = statement(node);
      supplies ||= result.supplies;
      continues = result.continues;
    }
    return { supplies, continues };
  }
  return !!fn.body && (ts.isBlock(fn.body) ? statements(fn.body.statements).supplies : meaningful(evaluate(fn.body)));
}

function expressionEvaluator(
  parameter: string | undefined,
  value: Value,
  checker: ts.TypeChecker | undefined,
  seen: Set<ts.Node>,
): (node: ts.Expression) => Value {
  function evaluate(node: ts.Expression): Value {
    if (ts.isParenthesizedExpression(node)) return evaluate(node.expression);
    if (ts.isStringLiteral(node)) return node.text;
    if (ts.isNumericLiteral(node)) return Number(node.text);
    if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
    if (node.kind === ts.SyntaxKind.NullKeyword) return null;
    if (ts.isIdentifier(node)) return node.text === parameter ? value : node.text === 'undefined' ? undefined : unknown;
    if (ts.isCallExpression(node) && checker) {
      const signature = checker.getResolvedSignature(node);
      const target = signature?.declaration;
      if (target && (ts.isFunctionDeclaration(target) || ts.isArrowFunction(target) || ts.isMethodDeclaration(target)) && target.body) {
        const index = node.arguments.findIndex(argument => evaluateArgument(argument) !== unknown);
        const name = target.parameters[index]?.name;
        const supplies =
          index >= 0 && name && ts.isIdentifier(name)
            ? suppliesBehavior(target, name.text, evaluateArgument(node.arguments[index]), checker, seen)
            : suppliesBehavior(target, undefined, undefined, checker, seen);
        return supplies ? unknown : undefined;
      }
    }
    if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken) {
      const operand = evaluate(node.operand);
      return operand === unknown ? unknown : !operand;
    }
    if (ts.isConditionalExpression(node)) {
      const condition = evaluate(node.condition);
      if (condition !== unknown) return evaluate(condition ? node.whenTrue : node.whenFalse);
      const a = evaluate(node.whenTrue),
        b = evaluate(node.whenFalse);
      return a === b ? a : unknown;
    }
    if (ts.isBinaryExpression(node)) {
      const a = evaluate(node.left),
        b = evaluate(node.right),
        op = node.operatorToken.kind;
      if (op === ts.SyntaxKind.AmpersandAmpersandToken) {
        if (a !== unknown) return a ? b : a;
        return b !== unknown && !b ? b : unknown;
      }
      if (op === ts.SyntaxKind.BarBarToken) {
        if (a !== unknown) return a ? a : b;
        return b !== unknown && b ? b : unknown;
      }
      if (a === unknown || b === unknown) return unknown;
      if (op === ts.SyntaxKind.EqualsEqualsEqualsToken) return a === b;
      if (op === ts.SyntaxKind.ExclamationEqualsEqualsToken) return a !== b;
    }
    return unknown;
  }
  function evaluateArgument(node: ts.Expression): Value {
    if (ts.isIdentifier(node) && node.text === parameter) return value;
    if (ts.isIdentifier(node) && node.text === 'undefined') return undefined;
    if (ts.isParenthesizedExpression(node)) return evaluateArgument(node.expression);
    if (ts.isStringLiteral(node)) return node.text;
    if (ts.isNumericLiteral(node)) return Number(node.text);
    if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
    if (node.kind === ts.SyntaxKind.NullKeyword) return null;
    return unknown;
  }
  return evaluate;
}
