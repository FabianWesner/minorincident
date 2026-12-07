import { declaredLevel as readLevelNumber } from '../../../src/sim/level/levelRegistry';
import { levelAt } from '../../../src/sim/level/level';
import ts from 'typescript';
import { architectureRootSymbol, architectureSymbol } from './architectureProgram';

const {
  SyntaxKind,
  forEachChild,
  isBinaryExpression,
  isCallExpression,
  isDeleteExpression,
  isElementAccessExpression,
  isIdentifier,
  isInterfaceDeclaration,
  isObjectLiteralExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isStringLiteral,
} = ts;

/** Resolve collection aliases to the actor member whose contents are mutated. */
function collectionSymbol(checker: ts.TypeChecker, expression: ts.Expression, seen = new Set<ts.Symbol>()): ts.Symbol | undefined {
  if (ts.isNonNullExpression(expression) || ts.isAsExpression(expression) || ts.isParenthesizedExpression(expression))
    return collectionSymbol(checker, expression.expression, seen);
  if (isPropertyAccessExpression(expression)) return architectureSymbol(checker, expression.name);
  if (!isIdentifier(expression)) return undefined;
  const symbol = architectureSymbol(checker, expression);
  if (!symbol || seen.has(symbol)) return undefined;
  seen.add(symbol);
  const declaration = symbol.valueDeclaration;
  if (declaration && ts.isVariableDeclaration(declaration) && declaration.initializer)
    return collectionSymbol(checker, declaration.initializer, seen);
  return symbol;
}

/** Find shared entity component fields written by exactly one level. */
export function entityFieldWriters(program: ts.Program, includeShared = false): Map<string, Set<string>> {
  const checker = program.getTypeChecker();
  const fields = entityFieldSymbols(program);
  const fieldNames = new Set([...fields.keys()].map(symbol => symbol.name));
  const writers = new Map<string, Set<string>>();
  for (const file of program.getSourceFiles()) {
    const path = file.fileName.replaceAll('\\', '/');
    const packageLevel = path.match(/(?:^|\/)src\/levels\/(L\d+)\//)?.[1];
    if (!path.includes('/src/') || (!packageLevel && !includeShared)) continue;
    const level = packageLevel ?? 'shared';
    function recordWrite(key: string, value?: ts.Node): void {
      if (!level) return;
      // A shared neutral initializer does not make a level-only field shared-owned.
      if (includeShared && level === 'shared' && value && (
        ts.isLiteralExpression(value) || value.kind === SyntaxKind.TrueKeyword || value.kind === SyntaxKind.FalseKeyword ||
        value.kind === SyntaxKind.NullKeyword || (isIdentifier(value) && value.text === 'undefined') ||
        (isPrefixUnaryExpression(value) && ts.isNumericLiteral(value.operand)) ||
        (ts.isArrayLiteralExpression(value) && !value.elements.length) ||
        (isObjectLiteralExpression(value) && !value.properties.length)
      )) return;
      const owners = writers.get(key) ?? new Set<string>();
      owners.add(level);
      writers.set(key, owners);
    }
    function visit(node: ts.Node): void {
      if (
        isObjectLiteralExpression(node) &&
        node.properties.some(
          property =>
            property.name && (isIdentifier(property.name) || isStringLiteral(property.name)) && fieldNames.has(property.name.text),
        )
      ) {
        const parent = node.parent;
        const assignTarget =
          isCallExpression(parent) &&
          parent.arguments.indexOf(node) > 0 &&
          isPropertyAccessExpression(parent.expression) &&
          parent.expression.expression.getText(file) === 'Object' &&
          parent.expression.name.text === 'assign'
            ? parent.arguments[0]
            : undefined;
        const type = assignTarget ? checker.getNonNullableType(checker.getTypeAtLocation(assignTarget)) : checker.getContextualType(node);
        if (type)
          for (const property of node.properties) {
            if (!property.name || !(isIdentifier(property.name) || isStringLiteral(property.name))) continue;
            const symbol = checker.getPropertyOfType(checker.getNonNullableType(type), property.name.text);
            const root = symbol && architectureRootSymbol(checker, symbol);
            const key = root && fields.get(root);
            const declaration = root?.valueDeclaration ?? root?.declarations?.[0];
            // Mapped tick/schema descriptors reuse field symbols but do not write actor state.
            if (declaration && ts.isPropertyAssignment(property) &&
              !checker.isTypeAssignableTo(checker.getTypeAtLocation(property.initializer), checker.getTypeOfSymbolAtLocation(root!, declaration))) continue;
            if (key) recordWrite(key, ts.isPropertyAssignment(property) ? property.initializer : undefined);
          }
      }
      if (isPropertyAccessExpression(node) || isElementAccessExpression(node)) {
        const parent = node.parent;
        const assignment =
          isBinaryExpression(parent) &&
          parent.left === node &&
          parent.operatorToken.kind >= SyntaxKind.FirstAssignment &&
          parent.operatorToken.kind <= SyntaxKind.LastAssignment;
        const update =
          (isPrefixUnaryExpression(parent) || isPostfixUnaryExpression(parent)) &&
          (parent.operator === SyntaxKind.PlusPlusToken || parent.operator === SyntaxKind.MinusMinusToken);
        if ((assignment || isDeleteExpression(parent) || update) && (!isPropertyAccessExpression(node) || fieldNames.has(node.name.text))) {
          const name = isPropertyAccessExpression(node) ? node.name : node.argumentExpression;
          const symbol = name && architectureSymbol(checker, name);
          const key = symbol && fields.get(symbol);
          if (key && !(includeShared && level === 'shared' && isDeleteExpression(parent)))
            recordWrite(key);
        }
      }
      if (includeShared && level === 'shared' && isCallExpression(node) && isPropertyAccessExpression(node.expression) &&
        ['push', 'pop', 'shift', 'unshift', 'splice', 'set', 'add', 'clear', 'delete'].includes(node.expression.name.text)) {
        const receiver = node.expression.expression;
        const symbol = collectionSymbol(checker, receiver), key = symbol && fields.get(symbol);
        if (key) recordWrite(key);
      }
      forEachChild(node, visit);
    }
    visit(file);
  }
  return new Map([...writers].filter(([, owners]) => owners.size === 1));
}

/** Return the undeclared single-level fields, including owner mismatches. */
export function undeclaredEntityFields(
  writers: ReadonlyMap<string, Set<string>>,
  seams: Readonly<Record<string, { readonly levels: readonly number[] }>>,
): string[] {
  return [...writers]
    .flatMap(([field, owners]) => {
      const declared = seams[field]?.levels.map(level => levelAt(readLevelNumber(level)!)).sort();
      return declared?.join(',') === [...owners].sort().join(',') ? [] : [field];
    })
    .sort();
}

/** Canonical symbols for the existing entity-component seam names. */
export function entityFieldSymbols(program: ts.Program): Map<ts.Symbol, string> {
  const checker = program.getTypeChecker();
  const source = program.getSourceFiles().find(file => file.fileName.replaceAll('\\', '/').endsWith('src/sim/world/types.ts'));
  const entity = source?.statements.find(node => isInterfaceDeclaration(node) && node.name.text === 'EntitySnapshot');
  if (!entity) throw new Error('EntitySnapshot is missing');
  const fields = new Map<ts.Symbol, string>();
  for (const component of checker.getPropertiesOfType(checker.getTypeAtLocation(entity))) {
    const componentDeclaration = component.valueDeclaration ?? component.declarations?.[0];
    if (componentDeclaration?.getSourceFile() === source)
      fields.set(architectureRootSymbol(checker, component), `entity.${component.name}`);
    const type = checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(component, entity));
    for (const field of checker.getPropertiesOfType(type)) {
      const decl = field.valueDeclaration ?? field.declarations?.[0];
      if (decl && /(?:^|\/)src\/(?:sim|core|data|content|physics)\//.test(decl.getSourceFile().fileName.replaceAll('\\', '/')))
        fields.set(architectureRootSymbol(checker, field), `${component.name}.${field.name}`);
    }
  }
  return fields;
}

/** Levels that declare a field symbol after TypeScript resolves augmentation and mapped-type roots. */
export function entityFieldOwnerLevels(checker: ts.TypeChecker, candidate: ts.Symbol): number[] {
  const root = architectureRootSymbol(checker, candidate);
  return [...new Set((root.declarations ?? []).flatMap(declaration => {
    const level = declaration.getSourceFile().fileName.replaceAll('\\', '/').match(/\/src\/levels\/L(\d+)\//)?.[1];
    return level ? [Number(level)] : [];
  }))].sort((a, b) => a - b);
}

/** Level-owned augmented members must have one declaring package. */
export function duplicateLevelMembers(program: ts.Program): string[] {
  const owners = new Map<string, Set<number>>();
  for (const source of program.getSourceFiles()) {
    const level = Number(source.fileName.replaceAll('\\', '/').match(/\/src\/levels\/L(\d+)\//)?.[1]);
    if (!Number.isFinite(level)) continue;
    const visit = (node: ts.Node): void => {
      if (ts.isModuleDeclaration(node) && node.body) {
        const scan = (child: ts.Node): void => {
          if (ts.isInterfaceDeclaration(child)) for (const member of child.members) {
            if (!member.name) continue;
            const name = ts.isIdentifier(member.name) || ts.isStringLiteral(member.name) ? member.name.text : undefined;
            if (name) {
              const identity = `${child.name.text}.${name}`;
              const levels = owners.get(identity) ?? new Set<number>(); levels.add(level); owners.set(identity, levels);
            }
          }
          ts.forEachChild(child, scan);
        };
        scan(node.body);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return [...owners].filter(([, levels]) => levels.size > 1).map(([name, levels]) => `${name}: ${[...levels].sort().map(level => levelAt(readLevelNumber(level)!)).join(', ')}`).sort();
}

/** Stable interface path for an augmented member, including nested fields and without embedding level ids. */
export function entityFieldIdentity(checker: ts.TypeChecker, candidate: ts.Symbol): string {
  const root = architectureRootSymbol(checker, candidate);
  const declaration = root.declarations?.find(ts.isPropertySignature) ?? root.valueDeclaration;
  if (!declaration) return root.name;
  const nested = [root.name];
  for (let parent = declaration.parent; parent; parent = parent.parent) {
    if (ts.isPropertySignature(parent) && parent !== declaration && parent.name && ts.isIdentifier(parent.name)) nested.push(parent.name.text);
    if (ts.isInterfaceDeclaration(parent) || ts.isTypeAliasDeclaration(parent)) {
      const owner = ts.isInterfaceDeclaration(parent) ? parent.name.text : parent.name.text;
      const field = nested.reverse().join('.');
      return `${owner}.${field}`;
    }
  }
  return root.name;
}
