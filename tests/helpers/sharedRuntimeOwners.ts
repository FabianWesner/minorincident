import ts from 'typescript';
import { architectureProgram, architectureRootSymbol, architectureSymbol } from './architectureProgram';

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
  const booleans = new Map<ts.Symbol, Map<string, Set<string>>>();
  const defaults = new Map<ts.Symbol, Set<string>>();
  const inventory = { checker, fields, writers, booleans };
  for (const source of program.getSourceFiles()) {
    if (!source.fileName.includes('/src/')) continue;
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
      if (level && ts.isObjectLiteralExpression(node)) recordLiteral(inventory, node, level);
      if (!level && ts.isPropertyDeclaration(node) && node.initializer) {
        const symbol = architectureSymbol(checker, node.name);
        if (symbol && fields.has(symbol)) recordDefault(checker, defaults, symbol, node.initializer);
      }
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
  return resolveOwners(fields, writers, readers, booleans, defaults);
}

function resolveOwners(
  fields: ReadonlyMap<ts.Symbol, string>,
  writers: ReadonlyMap<ts.Symbol, Set<string>>,
  readers: ReadonlySet<ts.Symbol>,
  booleans: ReadonlyMap<ts.Symbol, Map<string, Set<string>>>,
  defaults: ReadonlyMap<ts.Symbol, Set<string>>,
): RuntimeOwnership {
  const result = new Map<string, Set<string>>();
  const singleValueFields = new Set<string>();
  for (const [symbol, owners] of writers) {
    if (!readers.has(symbol)) continue;
    const field = fields.get(symbol)!;
    const values = booleans.get(symbol);
    const initial = defaults.get(symbol);
    const nonDefault = values && initial?.size === 1 ? [...values].filter(([value]) => !initial.has(value)) : undefined;
    if ([...(values?.values() ?? [])].some(levels => levels.size === 1)) singleValueFields.add(field);
    const actual = nonDefault ? new Set(nonDefault.flatMap(([, levels]) => [...levels])) : owners;
    if (!actual.size) continue;
    const aggregate = result.get(field) ?? new Set<string>();
    for (const level of actual) aggregate.add(level);
    result.set(field, aggregate);
  }
  return Object.assign(result, { singleValueFields });
}

export function sharedRecordFields(program: ts.Program, checker: ts.TypeChecker): Map<ts.Symbol, string> {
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
    const declared = declarations[field]?.levels.map(level => `L${level}`).sort();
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
  booleans: Map<ts.Symbol, Map<string, Set<string>>>;
};

function suppliedValue(
  inventory: WriteInventory,
  expectedRaw: ts.Type,
  actualRaw: ts.Type,
  level: string,
  seen = new Map<ts.Type, Set<ts.Type>>(),
): void {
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

export type RuntimeOwnership = Map<string, Set<string>> & { singleValueFields: ReadonlySet<string> };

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
  const expected = inventory.checker.getNonNullableType(inventory.checker.getTypeOfSymbolAtLocation(symbol, declaration));
  if (!(expected.flags & ts.TypeFlags.BooleanLike)) return;
  const choices = inventory.booleans.get(symbol) ?? new Map<string, Set<string>>();
  inventory.booleans.set(symbol, choices);
  const actual =
    value === 'undefined' ? undefined : value && 'kind' in value ? inventory.checker.getTypeAtLocation(value) : (value ?? expected);
  const variants = actual?.isUnion() ? actual.types : actual ? [actual] : [];
  const literals =
    value === 'undefined'
      ? ['undefined']
      : variants.flatMap(type => {
          if (type.flags & ts.TypeFlags.BooleanLiteral) return [inventory.checker.typeToString(type)];
          if (type.flags & ts.TypeFlags.Null) return ['null'];
          if (type.flags & ts.TypeFlags.Undefined) return ['undefined'];
          return ['true', 'false'];
        });
  for (const literal of literals) {
    const levels = choices.get(literal) ?? new Set<string>();
    levels.add(level);
    choices.set(literal, levels);
  }
}

/** Only an unambiguous shared literal initializer establishes a boolean default. */
function recordDefault(checker: ts.TypeChecker, defaults: Map<ts.Symbol, Set<string>>, symbol: ts.Symbol, expression: ts.Expression): void {
  const type = checker.getTypeAtLocation(expression);
  if (!(type.flags & ts.TypeFlags.BooleanLiteral)) return;
  const values = defaults.get(symbol) ?? new Set<string>();
  values.add(checker.typeToString(type));
  defaults.set(symbol, values);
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
