/** Level policy architecture measurements. Count actual rule values so defaults and data factories are included;
 * resolve hook symbols through TypeScript so imports, aliases, spreads and wrappers cannot hide a supplied method. */
import ts from 'typescript';
import { resolve } from 'node:path';
import { declaredLevel as readLevelNumber } from '../../../src/sim/level/levelRegistry';
import { levelAt } from '../../../src/sim/level/level';
import { suppliesBehavior } from './hookBranches';
import { architectureProgram } from './architectureProgram';
import { levelIds } from '../../../src/sim/level/level';
import { importClosure, scopedIndexedLiterals } from './scopedLiteralTypes';

/** Resolve nested rule interfaces and aliases as well as inline groups. */
export function booleanRulePaths(
  root = process.cwd(),
  source = 'src/sim/level/levelRules.ts',
  contract = 'LevelRules',
  sharedProgram?: ts.Program,
): Set<string> {
  const file = resolve(root, source);
  const program = sharedProgram ?? architectureProgram(root, [source]);
  const checker = program.getTypeChecker();
  let scope: Set<string> | undefined;
  const declaration = program.getSourceFile(file)!.statements.find(node => ts.isInterfaceDeclaration(node) && node.name.text === contract)!;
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
      if (!node) continue;
      const path = prefix ? `${prefix}.${property.name}` : property.name;
      const objects = new Set<ts.Type>();
      const scoped = scopedIndexedLiterals(checker, node, () => (scope ??= importClosure(program, file)), true, objects);
      if (scoped) {
        const values = [...scoped].filter(value => value !== 'null' && value !== 'undefined');
        if (!objects.size && values.length && values.every(value => value.startsWith('boolean:'))) paths.add(path);
        else if (objects.size === 1 && !values.length) collect([...objects][0], path, new Set(seen).add(type));
      } else collect(checker.getTypeOfSymbolAtLocation(property, node), path, new Set(seen).add(type));
    }
  }
  collect(checker.getTypeAtLocation(declaration), '');
  return paths;
}

/** Rules leaves whose declared values are a finite union of literals (including null). */
export function literalRulePaths(root = process.cwd(), sharedProgram?: ts.Program): Map<string, Set<string>> {
  const file = resolve(root, 'src/sim/level/levelRules.ts');
  const program = sharedProgram ?? architectureProgram(root, [file]);
  const checker = program.getTypeChecker();
  let scope: Set<string> | undefined;
  const declaration = program
    .getSourceFile(file)!
    .statements.find(node => ts.isInterfaceDeclaration(node) && node.name.text === 'LevelRules')!;
  const leaves = new Map<string, Set<string>>();
  function collect(type: ts.Type, prefix: string, seen = new Set<ts.Type>()): void {
    type = checker.getNonNullableType(type);
    if (seen.has(type) || checker.isArrayType(type) || !(type.flags & ts.TypeFlags.Object)) return;
    for (const property of type.getProperties()) {
      const node = property.valueDeclaration ?? property.declarations?.[0];
      if (!node) continue;
      const child = checker.getTypeOfSymbolAtLocation(property, node);
      const path = prefix ? `${prefix}.${property.name}` : property.name;
      const objects = new Set<ts.Type>();
      const scoped = scopedIndexedLiterals(checker, node, () => (scope ??= importClosure(program, file)), false, objects);
      if (scoped) {
        if (!objects.size && scoped.size > 1) leaves.set(path, scoped);
        else if (objects.size === 1 && [...scoped].every(value => value === 'null' || value === 'undefined'))
          collect([...objects][0], path, new Set(seen).add(type));
        continue;
      }
      const variants = child.isUnion() ? child.types : [child];
      const literals = new Set<string>();
      const finite =
        variants.length > 1 &&
        variants.every(item => {
          if (item.flags & ts.TypeFlags.StringLiteral) literals.add(`string:${(item as ts.StringLiteralType).value}`);
          else if (item.flags & ts.TypeFlags.NumberLiteral) literals.add(`number:${(item as ts.NumberLiteralType).value}`);
          else if (item.flags & ts.TypeFlags.Null) literals.add('null');
          else if (item.flags & ts.TypeFlags.Undefined) literals.add('undefined');
          else return false;
          return true;
        });
      if (finite) leaves.set(path, literals);
      else collect(child, path, new Set(seen).add(type));
    }
  }
  collect(checker.getTypeAtLocation(declaration), '');
  return leaves;
}

/** Count actual rule values, including defaults and values computed by data factories. */
export function booleanImplementations(paths: ReadonlySet<string>, rules: readonly unknown[], enabled = true): Map<string, Set<string>> {
  const implementations = new Map<string, Set<string>>();
  for (const path of paths) {
    const levels = new Set<string>();
    for (const [i, rule] of rules.entries()) {
      let value: unknown = rule;
      for (const name of path.split('.')) value = value && typeof value === 'object' ? (value as Record<string, unknown>)[name] : undefined;
      if (value === enabled) levels.add(levelAt(readLevelNumber(i + 1)!)!);
    }
    implementations.set(path, levels);
  }
  return implementations;
}

/** Count both polarities so an inverted one-level switch is still detected. */
export function singleLevelBooleans(paths: ReadonlySet<string>, rules: readonly unknown[]): string[] {
  const enabled = booleanImplementations(paths, rules);
  const disabled = booleanImplementations(paths, rules, false);
  return [...paths].filter(path => enabled.get(path)?.size === 1 || disabled.get(path)?.size === 1).sort();
}

/** Count literal values supplied by exactly one level, including default values. */
export function singleLevelLiterals(
  paths: ReadonlyMap<string, ReadonlySet<string>>,
  rules: readonly unknown[],
  allowlist: Readonly<Record<string, string>> = {},
): string[] {
  const findings: string[] = [];
  for (const [path, values] of paths) {
    for (const literal of values) {
      const [, raw] = literal.split(':', 2);
      const expected: unknown =
        literal === 'null' ? null : literal === 'undefined' ? undefined : literal.startsWith('string:') ? raw : Number(raw);
      const ownerCandidates = rules.flatMap((rule, index) => {
        const value = path
          .split('.')
          .reduce<unknown>(
            (current, key) => (current && typeof current === 'object' ? (current as Record<string, unknown>)[key] : undefined),
            rule,
          );
        return Object.is(value, expected) ? [levelAt(readLevelNumber(index + 1)!)!] : [];
      });
      const candidates = ownerCandidates.values(), owner = candidates.next().value;
      if (owner && candidates.next().done && !allowlist[`rules.${path}=${String(expected)}`] && !allowlist[`rules.${path}`])
        findings.push(`${path}=${String(expected)} (${owner})`);
    }
  }
  return findings;
}

export function levelHookImplementations(
  root = process.cwd(),
  literalValues = new Map<string, Set<string>>(),
  identities = new Map<string, Set<string>>(),
): Map<string, Set<string>> {
  const registryFile = resolve(root, 'src/levels/registry.ts');
  const roots = levelIds.map(id => ({ id, file: registryFile }));
  const program = architectureProgram(root, [registryFile, 'src/sim/level/level.ts']);
  const checker = program.getTypeChecker();
  const implementations = new Map<string, Set<string>>();
  const contracts = hookContracts(checker, program.getSourceFile(resolve(root, 'src/sim/level/level.ts')));

  function functionNode(
    expression: ts.Expression | ts.MethodDeclaration,
    seen = new Set<ts.Node>(),
  ): ts.FunctionLikeDeclaration | undefined {
    if (seen.has(expression)) return undefined;
    seen.add(expression);
    if (ts.isMethodDeclaration(expression) || ts.isArrowFunction(expression) || ts.isFunctionExpression(expression)) return expression;
    const symbol = checker.getSymbolAtLocation(ts.isPropertyAccessExpression(expression) ? expression.name : expression);
    const target = symbol && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    if (target?.valueDeclaration && ts.isFunctionDeclaration(target.valueDeclaration)) return target.valueDeclaration;
    const next = declaration(expression);
    return next ? functionNode(next, seen) : undefined;
  }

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
        const fn = functionNode(value);
        if (!fn) throw new Error(`Unresolved callable hook: ${path} in ${level}`);
        const distinct = identities.get(path) ?? new Set<string>();
        distinct.add(`${fn.getSourceFile().fileName}:${fn.pos}`);
        identities.set(path, distinct);
        recordHookLiterals(checker, contracts.get(path), path, level, fn, literalValues);
        const levels = implementations.get(path) ?? new Set<string>();
        levels.add(level);
        implementations.set(path, levels);
      }
      if (!ts.isMethodDeclaration(value) && object(value)) collect(value, path, level);
    }
  }

  const registry = program.getSourceFile(registryFile)!;
  const packageDeclaration = registry.statements
    .flatMap(statement => ts.isVariableStatement(statement) ? [...statement.declarationList.declarations] : [])
    .find(item => ts.isIdentifier(item.name) && item.name.text === 'levelPackages');
  if (!packageDeclaration?.initializer) throw new Error('Missing registered level package object');
  for (const { id } of roots) {
    const packageExpression = properties(packageDeclaration.initializer).get(id);
    if (!packageExpression || !ts.isExpression(packageExpression)) throw new Error(`Missing registered package for ${id}`);
    const hookExpression = properties(packageExpression).get('hooks');
    if (!hookExpression || !ts.isExpression(hookExpression)) throw new Error(`Missing package hooks for ${id}`);
    collect(hookExpression, '', id);
  }
  return implementations;
}

function hookContracts(checker: ts.TypeChecker, source: ts.SourceFile | undefined): Map<string, ts.Signature> {
  const contracts = new Map<string, ts.Signature>();
  const contractFile = source;
  const contract = contractFile?.statements.find(node => ts.isInterfaceDeclaration(node) && node.name.text === 'LevelSimHooks');
  function collectContracts(type: ts.Type, path: string, seen = new Set<ts.Type>()): void {
    type = checker.getNonNullableType(type);
    if (seen.has(type)) return;
    for (const property of type.getProperties()) {
      const declaration = property.valueDeclaration ?? property.declarations?.[0];
      if (!declaration) continue;
      const next = path ? `${path}.${property.name}` : property.name;
      const child = checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(property, declaration));
      const signature = child.getCallSignatures()[0];
      if (signature) contracts.set(next, signature);
      else collectContracts(child, next, new Set(seen).add(type));
    }
  }
  if (contract) collectContracts(checker.getTypeAtLocation(contract), '');

  return contracts;
}

function recordHookLiterals(
  checker: ts.TypeChecker,
  signature: ts.Signature | undefined,
  path: string,
  level: string,
  fn: ts.FunctionLikeDeclaration,
  literalValues: Map<string, Set<string>>,
): void {
  for (const [index, parameter] of (signature?.parameters ?? []).entries()) {
    const type = checker.getTypeOfSymbolAtLocation(parameter, parameter.valueDeclaration!);
    if (!type.isUnion()) continue;
    const variants = type.types.filter(
      item =>
        item.flags &
        (ts.TypeFlags.StringLiteral |
          ts.TypeFlags.NumberLiteral |
          ts.TypeFlags.BooleanLiteral |
          ts.TypeFlags.Null |
          ts.TypeFlags.Undefined),
    );
    if (variants.length < 2) continue;
    for (const variant of variants) {
      const value =
        variant.flags & ts.TypeFlags.Undefined
          ? undefined
          : variant.flags & ts.TypeFlags.Null
            ? null
            : variant.flags & ts.TypeFlags.BooleanLiteral
              ? checker.typeToString(variant) === 'true'
              : (variant as ts.StringLiteralType | ts.NumberLiteralType).value;
      const key = `${path}(${parameter.name})=${JSON.stringify(value)}`;
      const owners = literalValues.get(key) ?? new Set<string>();
      const supplied = fn.parameters[index];
      const name = supplied && ts.isIdentifier(supplied.name) ? supplied.name.text : undefined;
      if (suppliesBehavior(fn, name, value, checker)) owners.add(level);
      literalValues.set(key, owners);
    }
  }
}
