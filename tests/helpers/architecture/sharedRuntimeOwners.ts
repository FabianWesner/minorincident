import { declaredLevel as readLevelNumber } from '../../../src/sim/level/levelRegistry';
import { levelAt } from '../../../src/sim/level/level';
import ts from 'typescript';
import { architectureProgram, architectureRootSymbol, architectureSymbol } from './architectureProgram';
import { literalValues as typeLiteralValues } from './typescriptLiteralValues';

function fieldName(declaration: ts.Declaration, name: string, fallback: string): string {
  const parts = [name];
  let owner: ts.Node | undefined = declaration.parent;
  while (owner) {
    if (
      (ts.isInterfaceDeclaration(owner) ||
        ts.isTypeAliasDeclaration(owner) ||
        ts.isClassDeclaration(owner) ||
        ts.isFunctionDeclaration(owner)) &&
      owner.name
    ) {
      parts.unshift(owner.name.text);
      break;
    }
    if ((ts.isPropertySignature(owner) || ts.isPropertyDeclaration(owner)) && owner.name) parts.unshift(owner.name.getText());
    if (ts.isParameter(owner) && ts.isIdentifier(owner.name)) parts.unshift(owner.name.text);
    if ((ts.isMethodSignature(owner) || ts.isMethodDeclaration(owner)) && owner.name) parts.unshift(owner.name.getText());
    owner = owner.parent;
  }
  const file = declaration.getSourceFile().fileName.replaceAll('\\', '/').split('/src/')[1];
  return owner ? `src/${file}:${parts.join('.')}` : fallback;
}

/** All declared shared record members written by packages and read by shared code.
 * Receiver types resolve accessor results, collection lookups and aliases without an accessor-name allowlist.
 */
export function sharedRuntimeOwners(program = architectureProgram()): RuntimeOwnership {
  const checker = program.getTypeChecker();
  const fields = sharedRecordFields(program, checker);
  const writers = new Map<ts.Symbol, Set<string>>();
  const readers = new Set<ts.Symbol>();
  const values = new Map<ts.Symbol, Map<string, Set<string>>>();
  const defaults = new Map<ts.Symbol, Set<string>>();
  const unattributable = new Set<string>();
  const inventory: WriteInventory = { checker, fields, writers, values, suppliedTypes: new Map() };
  const defaultObjects = new Set<ts.Symbol>();
  for (const source of program.getSourceFiles()) {
    if (!source.fileName.includes('/src/') || source.fileName.includes('/node_modules/')) continue;
    // Shared JSON contains no executable reads or default property declarations.
    if (source.fileName.endsWith('.json') && !source.fileName.includes('/src/levels/')) continue;
    const level = source.fileName.match(/\/src\/levels\/(L\d+)\//)?.[1];
    function visit(node: ts.Node): void {
      if (!level && ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
        const owner = node.parent.parent;
        const value = ts.isVariableDeclaration(owner) ? owner.initializer : undefined;
        const name = node.propertyName ?? node.name;
        if (value && ts.isIdentifier(name)) {
          const property = checker.getNonNullableType(checker.getTypeAtLocation(value)).getProperty(name.text);
          const symbol = property && architectureRootSymbol(checker, property);
          if (symbol && fields.has(symbol)) readers.add(symbol);
        }
      }
      if (level && ts.isClassDeclaration(node)) {
        for (const clause of node.heritageClauses ?? [])
          if (clause.token === ts.SyntaxKind.ImplementsKeyword) {
            for (const contract of clause.types)
              suppliedValue(inventory, checker.getTypeAtLocation(contract), checker.getTypeAtLocation(node), level);
          }
      }
      if (ts.isObjectLiteralExpression(node)) {
        if (level) recordLiteral(inventory, node, level);
      }
      if (!level) {
        const candidate = ts.isSpreadAssignment(node) ? node.expression :
          ts.isBinaryExpression(node) && (node.operatorToken.kind === ts.SyntaxKind.BarBarToken || node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) ? node.right :
          ts.isPropertyDeclaration(node) ? node.initializer : undefined;
        if (candidate && ts.isIdentifier(candidate)) {
          const symbol = architectureSymbol(checker, candidate);
          if (symbol && !defaultObjects.has(symbol)) {
            defaultObjects.add(symbol);
            const declaration = symbol.valueDeclaration;
            if (declaration && ts.isVariableDeclaration(declaration) && declaration.initializer && ts.isObjectLiteralExpression(declaration.initializer))
              recordDefaultLiteral(inventory, declaration.initializer, defaults);
          }
        }
      }
      if (!level && ts.isPropertyDeclaration(node) && node.initializer) {
        const symbol = architectureSymbol(checker, node.name);
        if (symbol && fields.has(symbol)) recordDefault(inventory, defaults, symbol, node.initializer);
      }
      if (level && ts.isCallExpression(node)) recordUnattributableWrites(node, source, checker, fields, unattributable);
      if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
        const key = ts.isPropertyAccessExpression(node) ? node.name : node.argumentExpression;
        let symbol = architectureSymbol(checker, key);
        if (ts.isElementAccessExpression(node)) {
          const type = checker.getTypeAtLocation(key);
          if (type.isStringLiteral()) {
            const member = checker.getNonNullableType(checker.getTypeAtLocation(node.expression)).getProperty(type.value);
            if (member) symbol = architectureRootSymbol(checker, member);
          }
        }
        if (!level && ts.isElementAccessExpression(node) && (!symbol || !fields.has(symbol))) {
          const receiver = checker.getNonNullableType(checker.getTypeAtLocation(node.expression));
          for (const property of checker.getPropertiesOfType(receiver)) {
            const member = architectureRootSymbol(checker, property);
            if (fields.has(member)) readers.add(member);
          }
        }
        if (symbol && fields.has(symbol)) {
          const parent = node.parent;
          const assignment =
            ts.isBinaryExpression(parent) &&
            parent.left === node &&
            parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
            parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment;
          const update =
            (ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent)) &&
            [ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken].includes(parent.operator);
          if (level && (assignment || update || ts.isDeleteExpression(parent))) {
            const value =
              assignment && ts.isBinaryExpression(parent) ? parent.right : ts.isDeleteExpression(parent) ? 'undefined' : undefined;
            recordMemberWrite(inventory, symbol, level, value);
          } else if (!level) readers.add(symbol);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  const ownership = resolveOwners(checker, fields, writers, readers, values, defaults);
  ownership.unattributableWrites = unattributable;
  return ownership;
}

function recordUnattributableWrites(
  node: ts.Node,
  source: ts.SourceFile,
  checker: ts.TypeChecker,
  fields: ReadonlyMap<ts.Symbol, string>,
  output: Set<string>,
): void {
  if (!ts.isCallExpression(node)) return;
  if (ts.isPropertyAccessExpression(node.expression) && ts.isIdentifier(node.expression.expression) && node.expression.expression.text === 'Reflect' &&
    /^(set|deleteProperty|defineProperty|defineProperties|setPrototypeOf|preventExtensions)$/.test(node.expression.name.text)) {
    const receiver = node.arguments[0];
    if (receiver) for (const property of checker.getPropertiesOfType(checker.getNonNullableType(checker.getTypeAtLocation(receiver)))) {
      const symbol = architectureRootSymbol(checker, property);
      if (fields.has(symbol)) output.add(`${source.fileName}: Reflect.${node.expression.name.text} on shared ${fields.get(symbol)}`);
    }
  }
  recordPositionalFactory(node, checker, fields, output);
  recordUntypedArrayAlias(node, source, checker, fields, output);
}

function recordPositionalFactory(
  node: ts.CallExpression,
  checker: ts.TypeChecker,
  fields: ReadonlyMap<ts.Symbol, string>,
  output: Set<string>,
): void {
  const parent = node.parent;
  if (!ts.isCallExpression(parent) || !parent.arguments.includes(node) ||
    !ts.isPropertyAccessExpression(parent.expression) || !['push', 'set'].includes(parent.expression.name.text) || !node.arguments.length)
    return;
  const signature = checker.getResolvedSignature(node), factory = signature?.declaration;
  if (!signature || !factory) return;
  const file = factory.getSourceFile().fileName;
  if (!file.includes('/src/') || file.includes('/src/levels/')) return;
  const collection = checker.getNonNullableType(checker.getTypeAtLocation(parent.expression.expression));
  const args = checker.getTypeArguments(collection as ts.TypeReference);
  const value = collection.getSymbol()?.name === 'Map' ? args[1] : args[0];
  if (!value || !isSharedArrayReceiver(parent.expression.expression, checker, fields) || !hasSharedRecord(value, checker, fields)) return;
  if (hasSharedRecord(checker.getReturnTypeOfSignature(signature), checker, fields))
    output.add(`${node.getSourceFile().fileName}: positional arguments to shared factory ${node.expression.getText()}`);
}

function recordUntypedArrayAlias(
  node: ts.CallExpression,
  source: ts.SourceFile,
  checker: ts.TypeChecker,
  fields: ReadonlyMap<ts.Symbol, string>,
  output: Set<string>,
): void {
  if (!ts.isPropertyAccessExpression(node.expression) || node.expression.name.text !== 'push') return;
  const aliases = node.arguments.filter(ts.isIdentifier).filter(argument => {
    const declaration = checker.getSymbolAtLocation(argument)?.valueDeclaration;
    return !!declaration && ts.isVariableDeclaration(declaration) && !!declaration.initializer &&
      ts.isObjectLiteralExpression(declaration.initializer) && !checker.getContextualType(declaration.initializer);
  });
  if (!aliases.length) return;
  const receiverNode = node.expression.expression,
    receiver = checker.getTypeAtLocation(receiverNode),
    element = checker.isArrayType(receiver) ? checker.getTypeArguments(receiver as ts.TypeReference)[0] : undefined;
  if (!element || !hasSharedRecord(element, checker, fields) || !isSharedArrayReceiver(receiverNode, checker, fields)) return;
  for (const argument of aliases) {
    const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    output.add(`${source.fileName}:${line}: untyped alias pushed into shared array ${argument.text}`);
  }
}

function hasSharedRecord(type: ts.Type, checker: ts.TypeChecker, fields: ReadonlyMap<ts.Symbol, string>): boolean {
  const resolved = checker.getNonNullableType(type);
  const declarations = resolved.getSymbol()?.declarations ?? [];
  if (!declarations.some(declaration => {
    const file = declaration.getSourceFile().fileName.replaceAll('\\', '/');
    return file.includes('/src/') && !file.includes('/src/levels/');
  })) return false;
  return checker.getPropertiesOfType(resolved).some(property => fields.has(architectureRootSymbol(checker, property)));
}

function isSharedArrayReceiver(node: ts.Expression, checker: ts.TypeChecker, fields: ReadonlyMap<ts.Symbol, string>): boolean {
  if (ts.isIdentifier(node)) {
    const symbol = architectureSymbol(checker, node);
    return !!symbol?.declarations?.some(declaration => {
      const file = declaration.getSourceFile().fileName.replaceAll('\\', '/');
      return file.includes('/src/') && !file.includes('/src/levels/');
    });
  }
  if (!ts.isPropertyAccessExpression(node) && !ts.isElementAccessExpression(node)) return false;
  const symbol = architectureSymbol(checker, ts.isPropertyAccessExpression(node) ? node.name : node.argumentExpression!);
  return !!symbol && fields.has(symbol);
}

function resolveOwners(
  checker: ts.TypeChecker,
  fields: ReadonlyMap<ts.Symbol, string>,
  writers: ReadonlyMap<ts.Symbol, Set<string>>,
  readers: ReadonlySet<ts.Symbol>,
  values: ReadonlyMap<ts.Symbol, Map<string, Set<string>>>,
  defaults: ReadonlyMap<ts.Symbol, Set<string>>,
): RuntimeOwnership {
  const result = new Map<string, Set<string>>();
  const singleValueFields = new Set<string>();
  for (const [symbol, owners] of writers) {
    if (!readers.has(symbol)) continue;
    const field = fields.get(symbol)!;
    const choices = values.get(symbol);
    const initial = defaults.get(symbol);
    const declaration = symbol.valueDeclaration ?? symbol.declarations?.[0];
    const declaredType = declaration ? checker.getTypeOfSymbolAtLocation(symbol, declaration) : undefined;
    const track = !!initial?.size || !!declaredType && !!(declaredType.flags & ts.TypeFlags.BooleanLike);
    const nullDefault = initial?.size === 1 && (initial.has('null') || initial.has('undefined'));
    const nonDefault = track && choices?.size && initial?.size === 1
      ? [...choices].filter(([value]) => !initial.has(value) && !(nullDefault && (value === 'null' || value === 'undefined')))
      : undefined;
    const singletonNonDefault = nonDefault?.some(([, levels]) => levels.size === 1);
    const singletonBoolean = !initial?.size && !!declaredType && !!(declaredType.flags & ts.TypeFlags.BooleanLike) &&
      [...(choices?.values() ?? [])].some(levels => levels.size === 1);
    if (track && (singletonNonDefault || singletonBoolean)) singleValueFields.add(field);
    const actual = nonDefault?.length ? new Set(nonDefault.flatMap(([, levels]) => [...levels])) : owners;
    if (!actual.size) continue;
    const aggregate = result.get(field) ?? new Set<string>();
    for (const level of actual) aggregate.add(level);
    result.set(field, aggregate);
  }
  return Object.assign(result, { singleValueFields, unattributableWrites: new Set<string>() });
}

const sharedFieldCache = new WeakMap<ts.Program, Map<ts.Symbol, string>>();

export function sharedRecordFields(program: ts.Program, checker: ts.TypeChecker): Map<ts.Symbol, string> {
  const cached = sharedFieldCache.get(program);
  if (cached) return cached;
  const fields = new Map<ts.Symbol, string>();
  const visited = new Set<ts.Type>();
  function collect(raw: ts.Type, path: string): void {
    const type = checker.getNonNullableType(raw);
    if (visited.has(type)) return;
    visited.add(type);
    if (type.isUnionOrIntersection()) {
      for (const variant of type.types) collect(variant, path);
      return;
    }
    if (!(type.flags & ts.TypeFlags.Object)) return;
    for (const signature of type.getCallSignatures()) {
      if (signature.declaration?.getSourceFile().fileName.includes('/src/')) collect(checker.getReturnTypeOfSignature(signature), path);
    }
    for (const member of checker.getPropertiesOfType(type)) {
      const declaration = member.valueDeclaration ?? member.declarations?.[0];
      if (
        declaration && ts.isPropertySignature(declaration) && ts.isInterfaceDeclaration(declaration.parent) &&
        ts.getJSDocTags(declaration.parent).some(tag => tag.tagName.text === 'levelStrategy') &&
        declaration.type && ts.isFunctionTypeNode(declaration.type)
      ) continue;
      if (
        !declaration ||
        declaration.getSourceFile().fileName.includes('/node_modules/') ||
        !declaration.getSourceFile().fileName.includes('/src/')
      )
        continue;
      const child = checker.getTypeOfSymbolAtLocation(member, declaration);
      const symbol = architectureRootSymbol(checker, member);
      if (!fields.has(symbol)) {
        fields.set(symbol, fieldName(declaration, member.name, `${path}.${member.name}`));
      }
      collect(child, `${path}.${member.name}`);
    }
    for (const index of checker.getIndexInfosOfType(type)) collect(index.type, `${path}[]`);
    if (checker.isArrayType(type) || checker.isTupleType(type)) {
      for (const argument of checker.getTypeArguments(type as ts.TypeReference)) collect(argument, `${path}[]`);
    }
  }
  for (const source of program.getSourceFiles()) {
    if (source.fileName.includes('/node_modules/') || !source.fileName.includes('/src/') || source.fileName.includes('/src/levels/'))
      continue;
    function declarations(node: ts.Node): void {
      if ((ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isClassDeclaration(node)) && node.name) {
        const path = source.fileName.replaceAll('\\', '/').split('/src/')[1];
        collect(checker.getTypeAtLocation(node), `src/${path}:${node.name.text}`);
      }
      ts.forEachChild(node, declarations);
    }
    declarations(source);
  }
  sharedFieldCache.set(program, fields);
  return fields;
}

/** Reject uncatalogued singleton fields and false owner declarations on any catalogued field. */
export function undeclaredSharedRuntimeFields(
  owners: ReadonlyMap<string, ReadonlySet<string>>,
  declarations: Readonly<Record<string, { readonly levels: readonly number[] }>>,
  singleValueFields: ReadonlySet<string> = new Set(),
): string[] {
  const failures = new Set<string>();
  for (const [field, levels] of owners) {
    const declared = declarations[field]?.levels.map(level => levelAt(readLevelNumber(level)!)).sort();
    if ((levels.size === 1 || singleValueFields.has(field) || declared) && declared?.join(',') !== [...levels].sort().join(','))
      failures.add(field);
  }
  for (const field of Object.keys(declarations)) if (!owners.has(field)) failures.add(field);
  return [...failures].sort();
}

/** A declared state record covers its nested data, with each member's owners checked independently. */
export function stateRecordDeclarations(
  owners: ReadonlyMap<string, ReadonlySet<string>>,
  declarations: Readonly<Record<string, { readonly levels: readonly number[] }>>,
): Record<string, { readonly levels: readonly number[] }> {
  const result = { ...declarations };
  const records = Object.entries(declarations).sort(([a], [b]) => b.length - a.length);
  for (const [field] of owners) {
    if (result[field]) continue;
    const parent = records.find(([record]) => field.startsWith(`${record}.`));
    if (parent) result[field] = parent[1];
  }
  return result;
}

type WriteInventory = {
  checker: ts.TypeChecker;
  fields: ReadonlyMap<ts.Symbol, string>;
  writers: Map<ts.Symbol, Set<string>>;
  values: Map<ts.Symbol, Map<string, Set<string>>>;
  suppliedTypes: Map<string, Map<ts.Type, Set<ts.Type>>>;
};

function suppliedValue(
  inventory: WriteInventory,
  expectedRaw: ts.Type,
  actualRaw: ts.Type,
  level: string,
  seen = inventory.suppliedTypes.get(level) ?? new Map<ts.Type, Set<ts.Type>>(),
): void {
  inventory.suppliedTypes.set(level, seen);
  const { checker, fields } = inventory;
  const expected = checker.getNonNullableType(expectedRaw),
    actual = checker.getNonNullableType(actualRaw);
  if (expected === actual || seen.get(expected)?.has(actual)) return;
  const seenActual = seen.get(expected) ?? new Set<ts.Type>();
  seenActual.add(actual);
  seen.set(expected, seenActual);
  if (expected.isUnion()) {
    for (const variant of expected.types)
      if (checker.isTypeAssignableTo(actual, variant)) suppliedValue(inventory, variant, actual, level, seen);
    return;
  }
  if (expected.isIntersection()) {
    for (const part of expected.types) suppliedValue(inventory, part, actual, level, seen);
    return;
  }
  if (!(expected.flags & ts.TypeFlags.Object) || !(actual.flags & ts.TypeFlags.Object)) return;
  for (const signature of expected.getCallSignatures())
    for (const implementation of actual.getCallSignatures()) {
      if (!signature.declaration?.getSourceFile().fileName.includes('/src/')) continue;
      suppliedValue(inventory, checker.getReturnTypeOfSignature(signature), checker.getReturnTypeOfSignature(implementation), level, seen);
    }
  for (const member of checker.getPropertiesOfType(expected)) {
    const target = architectureRootSymbol(checker, member);
    if (!fields.has(target)) continue;
    const value = actual.getProperty(member.name);
    const declaration = value?.valueDeclaration ?? value?.declarations?.[0];
    const expectedDeclaration = member.valueDeclaration ?? member.declarations?.[0];
    if (!value || !declaration || !expectedDeclaration) continue;
    if (fields.has(target) && /\/src\/levels\/L\d+\//.test(declaration.getSourceFile().fileName)) {
      const valueExpression =
        ts.isPropertyAssignment(declaration) || ts.isPropertyDeclaration(declaration) ? declaration.initializer : undefined;
      recordMemberWrite(inventory, target, level, valueExpression ?? checker.getTypeOfSymbolAtLocation(value, declaration));
    }
    suppliedValue(
      inventory,
      checker.getTypeOfSymbolAtLocation(member, expectedDeclaration),
      checker.getTypeOfSymbolAtLocation(value, declaration),
      level,
      seen,
    );
  }
}

export type RuntimeOwnership = Map<string, Set<string>> & {
  singleValueFields: ReadonlySet<string>;
  unattributableWrites: ReadonlySet<string>;
};

function recordMemberWrite(
  inventory: WriteInventory,
  symbol: ts.Symbol,
  level: string,
  value?: ts.Expression | ts.Type | 'undefined',
): void {
  const owners = inventory.writers.get(symbol) ?? new Set<string>();
  owners.add(level);
  inventory.writers.set(symbol, owners);
  const declaration = symbol.valueDeclaration ?? symbol.declarations?.[0];
  if (!declaration) return;
  const choices = inventory.values.get(symbol) ?? new Map<string, Set<string>>();
  inventory.values.set(symbol, choices);
  const actual =
    value === 'undefined' ? undefined : value && 'kind' in value ? inventory.checker.getTypeAtLocation(value) : value;
  const variants = actual?.isUnion() ? actual.types : actual ? [actual] : [];
  let nullable: boolean | undefined;
  const literals = value === 'undefined' ? ['undefined'] : variants.flatMap(type => {
    const literal = fieldLiteralValues(inventory.checker, type);
    if (literal.length) return literal;
    if (nullable === undefined) {
      const expected = inventory.checker.getTypeOfSymbolAtLocation(symbol, declaration);
      nullable = expected.isUnion() && expected.types.some(part => !!(part.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)));
    }
    return literal.length || !nullable ? literal : ['non-null'];
  });
  for (const literal of literals) {
    const levels = choices.get(literal) ?? new Set<string>();
    levels.add(level);
    choices.set(literal, levels);
  }
}

function fieldLiteralValues(checker: ts.TypeChecker, type: ts.Type): string[] {
  return [...(typeLiteralValues(type, checker, 'plain') ?? [])];
}

/** Record defaults declared in shared initializers, including nested registry objects. */
function recordDefault(inventory: WriteInventory, defaults: Map<ts.Symbol, Set<string>>, symbol: ts.Symbol, expression: ts.Expression): void {
  const literals = fieldLiteralValues(inventory.checker, inventory.checker.getTypeAtLocation(expression));
  if (!literals.length) return;
  const values = defaults.get(symbol) ?? new Set<string>();
  for (const literal of literals) values.add(literal);
  defaults.set(symbol, values);
}

function recordDefaultLiteral(inventory: WriteInventory, node: ts.ObjectLiteralExpression, defaults: Map<ts.Symbol, Set<string>>): void {
  const contextual = inventory.checker.getContextualType(node);
  if (!contextual) return;
  for (const property of node.properties) {
    if (!ts.isPropertyAssignment(property) || !property.name || !(ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))) continue;
    const member = inventory.checker.getPropertyOfType(contextual, property.name.text);
    const symbol = member && architectureRootSymbol(inventory.checker, member);
    if (symbol && inventory.fields.has(symbol)) recordDefault(inventory, defaults, symbol, property.initializer);
    if (ts.isObjectLiteralExpression(property.initializer)) recordDefaultLiteral(inventory, property.initializer, defaults);
  }
}

function recordLiteral(inventory: WriteInventory, node: ts.ObjectLiteralExpression, level: string): void {
  const { checker, fields } = inventory;
  const parent = node.parent;
  const assignTarget =
    ts.isCallExpression(parent) &&
    parent.arguments.indexOf(node) > 0 &&
    ts.isPropertyAccessExpression(parent.expression) &&
    parent.expression.expression.getText() === 'Object' &&
    parent.expression.name.text === 'assign'
      ? parent.arguments[0]
      : undefined;
  const type = assignTarget ? checker.getNonNullableType(checker.getTypeAtLocation(assignTarget)) : checker.getContextualType(node);
  if (type)
    for (const property of node.properties) {
      if (!property.name || !(ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))) continue;
      const member = checker.getPropertyOfType(checker.getNonNullableType(type), property.name.text);
      if (ts.isPropertyAssignment(property)) {
        const declaration = member?.valueDeclaration ?? member?.declarations?.[0];
        const expected =
          member && declaration
            ? checker.getTypeOfSymbolAtLocation(member, declaration)
            : checker.getIndexTypeOfType(type, ts.IndexKind.String);
        if (expected) suppliedValue(inventory, expected, checker.getTypeAtLocation(property.initializer), level);
      }

      const symbol = member && architectureRootSymbol(checker, member);
      if (symbol && fields.has(symbol)) {
        const value = ts.isPropertyAssignment(property) ? property.initializer : property.name;
        recordMemberWrite(inventory, symbol, level, value);
      }
    }
}
