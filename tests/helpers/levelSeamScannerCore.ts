import { controllerSurfaces } from './controllerSurfaces';

/** Inventory shared world service members by checker symbol. Level receivers, aliases, helper parameters and
 * destructured method references bind to these declarations; identifier spelling is never an ownership signal. */
import ts from 'typescript';

import { architectureProgram, architectureSymbol, architectureAliasNames, architectureRootSymbol } from './architectureProgram';

export const {
  SymbolFlags,
  SyntaxKind,
  TypeFlags,
  canHaveModifiers,
  forEachChild,
  isAsExpression,
  isArrowFunction,
  isBinaryExpression,
  isBindingElement,
  isBreakStatement,
  isCallExpression,
  isClassDeclaration,
  isElementAccessExpression,
  isExportSpecifier,
  isForOfStatement,
  isFunctionDeclaration,
  isFunctionLike,
  isIdentifier,
  isImportClause,
  isImportDeclaration,
  isImportSpecifier,
  isInterfaceDeclaration,
  isNamedImports,
  isNamespaceImport,
  isNonNullExpression,
  isObjectBindingPattern,
  isObjectLiteralExpression,
  isParameter,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isPropertyAssignment,
  isShorthandPropertyAssignment,
  isMethodDeclaration,
  isReturnStatement,
  isStringLiteral,
  isTypeNode,
  isVariableDeclaration,
} = ts;

export type Inventory = { methods: Map<ts.Symbol, string>; fields: Map<ts.Symbol, string> };

export const inventories = new WeakMap<ts.Program, Inventory>();

export const methodCalls = new WeakMap<ts.Program, { all: Map<string, Set<string>>; commands: Map<string, Set<string>> }>();

export const preparationInventories = new WeakMap<ts.Program, { checker: ts.TypeChecker; writers: Map<string, Set<ts.Symbol>>; claimedEvents: Set<string> }>();

export function serviceMembers(program: ts.Program): Inventory {
  const cached = inventories.get(program);
  if (cached) return cached;
  const checker = program.getTypeChecker();
  const inventory: Inventory = { methods: new Map(), fields: new Map() };
  const world = program
    .getSourceFiles()
    .flatMap(source => source.statements)
    .find(statement => isClassDeclaration(statement) && statement.name?.text === 'SimWorld');
  if (!world) throw new Error('SimWorld declaration missing');
  const seen = new Set<ts.Type>();
  const pending: { type: ts.Type; path: string; depth: number }[] = [];
  function collect(type: ts.Type, path: string, depth: number): void {
    type = checker.getNonNullableType(type);
    if (seen.has(type) || !(type.flags & TypeFlags.Object)) return;
    seen.add(type);
    for (const property of checker.getPropertiesOfType(type)) {
      const declaration = property.valueDeclaration ?? property.declarations?.[0];
      if (!declaration || !declaration.getSourceFile().fileName.includes('/src/sim/')) continue;
      if (
        canHaveModifiers(declaration) &&
        ts
          .getModifiers(declaration)
          ?.some(modifier => modifier.kind === SyntaxKind.PrivateKeyword || modifier.kind === SyntaxKind.ProtectedKeyword)
      )
        continue;
      const name = `${path}.${property.name}`;
      const child = checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(property, declaration));
      const member = architectureRootSymbol(checker, property);
      if (child.getCallSignatures().length) inventory.methods.set(member, name);
      else {
        inventory.fields.set(member, path.startsWith('solids') ? name : `systems.${name}`);
        const symbol = child.getSymbol();
        if (symbol?.declarations?.some(node => isClassDeclaration(node)) && symbol.name !== 'SimWorld')
          pending.push({ type: child, path: name, depth: depth + 1 });
      }
    }
  }
  const type = checker.getTypeAtLocation(world);
  const systems = type.getProperty('systems');
  const solids = type.getProperty('solids');
  if (!systems || !solids) throw new Error('SimWorld systems/solids members missing');
  const systemsType = checker.getTypeOfSymbolAtLocation(systems, world);
  for (const system of checker.getPropertiesOfType(systemsType))
    pending.push({ type: checker.getTypeOfSymbolAtLocation(system, world), path: system.name, depth: 0 });
  pending.push({ type: checker.getTypeOfSymbolAtLocation(solids, world), path: 'solids', depth: 0 });
  for (let index = 0; index < pending.length; index++) {
    const { type, path, depth } = pending[index];
    collect(type, path, depth);
  }
  inventories.set(program, inventory);
  return inventory;
}

export const memberSymbols = new WeakMap<ts.TypeChecker, WeakMap<ts.Expression, ts.Symbol | undefined>>();

export function memberSymbol(checker: ts.TypeChecker, expression: ts.Expression): ts.Symbol | undefined {
  let cache = memberSymbols.get(checker);
  if (!cache) {
    cache = new WeakMap();
    memberSymbols.set(checker, cache);
  }
  if (cache.has(expression)) return cache.get(expression);
  cache.set(expression, undefined);
  const symbol = resolveMemberSymbol(checker, expression);
  cache.set(expression, symbol);
  return symbol;
}

export function resolveMemberSymbol(checker: ts.TypeChecker, expression: ts.Expression): ts.Symbol | undefined {
  if (isParenthesizedExpression(expression) || isNonNullExpression(expression) || isAsExpression(expression))
    return memberSymbol(checker, expression.expression);
  let symbol: ts.Symbol | undefined;
  if (isElementAccessExpression(expression)) {
    const key = checker.getTypeAtLocation(expression.argumentExpression);
    if (key.isStringLiteral()) symbol = checker.getNonNullableType(checker.getTypeAtLocation(expression.expression)).getProperty(key.value);
    if (symbol) symbol = architectureRootSymbol(checker, symbol);
  } else {
    if (!isIdentifier(expression) && !isPropertyAccessExpression(expression)) return undefined;
    symbol = architectureSymbol(checker, isPropertyAccessExpression(expression) ? expression.name : expression);
  }
  const declaration = symbol?.valueDeclaration;
  if (declaration && isVariableDeclaration(declaration) && declaration.initializer)
    return memberSymbol(checker, declaration.initializer) ?? symbol;
  if (declaration && isBindingElement(declaration) && isObjectBindingPattern(declaration.parent)) {
    const owner = declaration.parent.parent;
    const name = declaration.propertyName ?? declaration.name;
    const source =
      isVariableDeclaration(owner) && owner.initializer
        ? owner.initializer
        : isParameter(owner) || isBindingElement(owner)
          ? owner
          : undefined;
    if (source && (isIdentifier(name) || isStringLiteral(name))) {
      const member = checker.getNonNullableType(checker.getTypeAtLocation(source)).getProperty(name.text);
      return member && architectureRootSymbol(checker, member);
    }
  }
  return symbol;
}

/** Reject impossible property keys using names derived from the member declarations, retaining namespace aliases.
 * This is only an index: the checker symbol still decides whether a candidate belongs to the contract. */
export function possibleMember(program: ts.Program, expression: ts.Expression, names: ReadonlySet<string>): boolean {
  return (
    !isPropertyAccessExpression(expression) || names.has(expression.name.text) || architectureAliasNames(program).has(expression.name.text)
  );
}

/** Resolve EventBus operations through their declaration, including destructured and referenced methods. */
export function eventBusCall(program: ts.Program, node: ts.CallExpression, operation: 'on' | 'emit' | 'observe'): boolean {
  const expression = node.expression;
  if (
    isPropertyAccessExpression(expression) &&
    expression.name.text !== operation &&
    !architectureAliasNames(program).has(expression.name.text)
  )
    return false;
  const checker = program.getTypeChecker();
  const symbol = memberSymbol(checker, node.expression);
  return (
    symbol?.name === operation && !!symbol.declarations?.some(declaration => declaration.getSourceFile().fileName.endsWith('/EventBus.ts'))
  );
}

export function add(map: Map<string, Set<string>>, name: string, level: string): void {
  const owners = map.get(name) ?? new Set<string>();
  owners.add(level);
  map.set(name, owners);
}

/** A single non-generic signature has a fixed return type and declaration; overloads and generic returns need inference. */
export function callSignature(checker: ts.TypeChecker, call: ts.CallExpression): ts.Signature | undefined {
  const signatures = checker.getNonNullableType(checker.getTypeAtLocation(call.expression)).getCallSignatures();
  const single = signatures.length === 1 ? signatures[0] : undefined;
  return single && !single.typeParameters?.length ? single : checker.getResolvedSignature(call);
}

/** Optional and asynchronous void commands have the same ownership as direct void commands. */
export function commandSignature(checker: ts.TypeChecker, signature: ts.Signature | undefined): boolean {
  const returns = signature && checker.getAwaitedType(checker.getReturnTypeOfSignature(signature));
  const parts = returns?.isUnion() ? returns.types : returns ? [returns] : [];
  return parts.length > 0 && parts.every(part => Boolean(part.flags & (TypeFlags.Void | TypeFlags.Undefined)));
}
export { controllerSurfaces, architectureProgram, architectureSymbol, architectureAliasNames, architectureRootSymbol };

export function eventBusEmission(program: ts.Program, node: ts.CallExpression): boolean {
  return eventBusCall(program, node, 'emit') || eventBusCall(program, node, 'observe');
}
