import { isLevelId } from '../../../src/sim/level/level';
import ts from 'typescript';
import { architectureRootSymbol } from './architectureProgram';
import { entityFieldIdentity, entityFieldOwnerLevels, entityFieldWriters, entityFieldSymbols } from './entityFieldWriters';
import { levelFoldersInPath } from './levelFolder';

// A Program's source graph is immutable. Cache only type/declaration facts, never verdicts or seam permissions.
const ownershipMetadata = new WeakMap<ts.Program, {
  augmentedNames: Set<string>;
  levelTypeCache: Map<ts.Type, boolean>;
  fieldOwners: Map<ts.Symbol, boolean>;
  directLevelTypes: Map<ts.Type, boolean>;
}>();

// eslint-disable-next-line max-lines-per-function -- one AST pass keeps flow context and ownership resolution together.
export function sharedLevelReads(
  program: ts.Program,
  invocationFiles: ReadonlyMap<ts.Symbol, string> = new Map(),
  sourceFiles = program.getSourceFiles(),
  crossLevelFields: Readonly<Record<string, { declaringLevel: string; readingLevels: readonly string[]; writingLevels: readonly string[] }>> = {},
  usedCrossLevelFields = new Set<string>(),
): string[] {
  const checker = program.getTypeChecker(), failures: string[] = [];
  const directReads = new Set<string>();
  let metadata = ownershipMetadata.get(program);
  const collectMetadata = !metadata;
  if (!metadata) {
    metadata = { augmentedNames: new Set(), levelTypeCache: new Map(), fieldOwners: new Map(), directLevelTypes: new Map() };
    ownershipMetadata.set(program, metadata);
  }
  const { augmentedNames, levelTypeCache, fieldOwners, directLevelTypes } = metadata;
  if (collectMetadata) for (const source of program.getSourceFiles()) {
    if (!source.fileName.replaceAll('\\', '/').includes('/src/levels/')) continue;
    function collect(node: ts.Node): void {
      if (ts.isModuleDeclaration(node) && ts.isStringLiteral(node.name) && node.body) {
        function members(child: ts.Node): void {
          if ((ts.isPropertySignature(child) || ts.isMethodSignature(child)) && ts.isInterfaceDeclaration(child.parent) && ts.isIdentifier(child.name)) augmentedNames.add(child.name.text);
          ts.forEachChild(child, members);
        }
        members(node.body);
      }
      ts.forEachChild(node, collect);
    }
    collect(source);
  }
  const typeIds = new Map<ts.Type, number>();
  function levelOwned(candidate: ts.Symbol): boolean {
    const root = architectureRootSymbol(checker, candidate);
    let owned = fieldOwners.get(root);
    if (owned === undefined) {
      owned = (root.declarations ?? []).some(declaration => declaration.getSourceFile().fileName.replaceAll('\\', '/').includes('/src/levels/'));
      fieldOwners.set(root, owned);
    }
    return owned;
  }
  function typeId(type: ts.Type): number {
    let id = typeIds.get(type);
    if (id === undefined) { id = typeIds.size; typeIds.set(type, id); }
    return id;
  }
  function containsLevelProperty(type: ts.Type, seen = new Set<ts.Type>(), depth = 0): boolean {
    type = checker.getNonNullableType(type);
    if (depth > 4 || seen.has(type)) return false;
    if (levelTypeCache.has(type)) return levelTypeCache.get(type)!;
    seen.add(type);
    for (const candidate of checker.getPropertiesOfType(type)) {
      if (levelOwned(candidate) || containsLevelProperty(checker.getTypeOfSymbolAtLocation(candidate, candidate.valueDeclaration ?? candidate.declarations?.[0] ?? program.getSourceFiles()[0]!), seen, depth + 1)) {
        levelTypeCache.set(type, true); return true;
      }
    }
    const args = type.flags & ts.TypeFlags.Object && (type as ts.ObjectType).objectFlags & ts.ObjectFlags.Reference ? checker.getTypeArguments(type as ts.TypeReference) : [];
    if (args.some(argument => containsLevelProperty(argument, seen, depth + 1))) { levelTypeCache.set(type, true); return true; }
    if (depth === 0) levelTypeCache.set(type, false);
    return false;
  }
  for (const source of sourceFiles) {
    const path = source.fileName.replaceAll('\\', '/');
    const sourceLevel = levelFoldersInPath(path, '/src/levels/');
    const debugBotLevel = levelFoldersInPath(path, '/src/debug/bot/levels/');
    if (program.isSourceFileFromExternalLibrary(source) || !path.includes('/src/') || debugBotLevel.length > 0 ||
      (path.includes('/src/levels/') && sourceLevel.length === 0)) continue;
    function check(node: ts.Node, candidate: ts.Symbol | undefined): void {
      if (!candidate) return;
      const symbol = architectureRootSymbol(checker, candidate);
      if ((!levelOwned(symbol) || !augmentedNames.has(symbol.name)) && !invocationFiles.has(symbol)) return;
      const declarations = symbol.declarations ?? [];
      const levelFiles = [...new Set(declarations.map(d => d.getSourceFile().fileName.replaceAll('\\', '/'))
        .filter(file => file.includes('/src/levels/')))];
      const invocation = invocationFiles.get(symbol);
      if (!levelFiles.length && invocation === undefined) return;
      const currentLevelId = sourceLevel[0];
      const currentLevel = isLevelId(currentLevelId) ? currentLevelId : undefined;
      const declaredLevels = entityFieldOwnerLevels(checker, symbol);
      let access: ts.Node = node;
      while (ts.isNonNullExpression(access.parent) || ts.isAsExpression(access.parent) || ts.isParenthesizedExpression(access.parent)) access = access.parent;
      const parent = access.parent;
      const write = ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node) || (ts.isBinaryExpression(parent) && parent.left === access && parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment) || ts.isDeleteExpression(parent) ||
        ((ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent)) && (parent.operator === ts.SyntaxKind.PlusPlusToken || parent.operator === ts.SyntaxKind.MinusMinusToken));
      const ownerLevel = declaredLevels[0];
      const crossLevel = currentLevel !== undefined && ownerLevel !== undefined && currentLevel !== ownerLevel;
      const fieldIdentity = entityFieldIdentity(checker, symbol);
      const seam = ownerLevel === undefined ? undefined : crossLevelFields[fieldIdentity];
      const handoverDeclared = seam && seam.declaringLevel === ownerLevel && (write ? seam.writingLevels : seam.readingLevels).includes(currentLevel!);
      if (handoverDeclared) usedCrossLevelFields.add(fieldIdentity);
      if (crossLevel && !handoverDeclared) {
        directReads.add(`${path}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}:${symbol.name}`);
        failures.push(`${path}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${node.getText(source)} -> cross-level ${write ? 'write' : 'read'} ${fieldIdentity} declared by ${declaredLevels.join(',')}`);
      } else if (currentLevel === undefined && (levelFiles.length || (invocation !== undefined && !(ts.isBinaryExpression(node.parent) && node.parent.left === node && node.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken) && !ts.isDeleteExpression(node.parent) && !path.endsWith('/' + invocation)))) {
        directReads.add(`${path}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}:${symbol.name}`);
        failures.push(`${path}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${node.getText(source)} -> ${levelFiles.join(',') || invocation}`);
      }
    }
    function property(receiver: ts.Node, name: string): ts.Symbol | undefined {
      return checker.getNonNullableType(checker.getTypeAtLocation(receiver)).getProperty(name);
    }
    function hasLevelField(type: ts.Type): boolean {
      type = checker.getNonNullableType(type);
      let found = directLevelTypes.get(type);
      if (found === undefined) {
        found = checker.getPropertiesOfType(type).some(levelOwned);
        directLevelTypes.set(type, found);
      }
      return found;
    }
    function reportDropped(node: ts.Node): void {
      failures.push(`${path}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${node.getText(source)} -> type-dropping level flow`);
    }
    function isUsedAsProperty(node: ts.Node): boolean {
      let parent = node.parent;
      while (ts.isParenthesizedExpression(parent)) parent = parent.parent;
      return ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent);
    }
    function checkFlow(node: ts.Node, sourceType: ts.Type, target: ts.Type, seen = new Set<string>(), depth = 0): void {
      sourceType = checker.getNonNullableType(sourceType);
      target = checker.getNonNullableType(target.flags & ts.TypeFlags.TypeParameter ? checker.getBaseConstraintOfType(target) ?? target : target);
      if (sourceType === target || target.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Never) || !containsLevelProperty(sourceType)) return;
      const key = `${typeId(sourceType)}:${typeId(target)}`;
      if (seen.has(key) || depth > 4) return;
      seen.add(key);
      for (const sourceProperty of checker.getPropertiesOfType(sourceType)) {
        if (!levelOwned(sourceProperty)) continue;
        const namedTargetProperty = checker.getPropertyOfType(target, sourceProperty.name);
        const indexType = checker.getIndexTypeOfType(target, ts.IndexKind.String);
        const targetProperty = namedTargetProperty ?? (indexType && !(indexType.flags & (ts.TypeFlags.Unknown | ts.TypeFlags.Any)) ? indexType : undefined);
        const targetIsLevelOwned = namedTargetProperty && levelOwned(namedTargetProperty);
        if (targetProperty && !targetIsLevelOwned)
          failures.push(`${path}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${node.getText(source)} -> shadowed ${sourceProperty.name}`);
      }
      const sourceProperties = checker.getPropertiesOfType(sourceType);
      for (const sourceProperty of sourceProperties) {
        const targetProperty = checker.getPropertyOfType(target, sourceProperty.name);
        if (!targetProperty) continue;
        checkFlow(node, checker.getTypeOfSymbolAtLocation(sourceProperty, node), checker.getTypeOfSymbolAtLocation(targetProperty, node), seen, depth + 1);
      }
      const sourceArgs = sourceType.flags & ts.TypeFlags.Object && (sourceType as ts.ObjectType).objectFlags & ts.ObjectFlags.Reference ? checker.getTypeArguments(sourceType as ts.TypeReference) : [];
      const targetArgs = target.flags & ts.TypeFlags.Object && (target as ts.ObjectType).objectFlags & ts.ObjectFlags.Reference ? checker.getTypeArguments(target as ts.TypeReference) : [];
      if (sourceArgs.length && targetArgs.length) sourceArgs.forEach((type, i) => { if (targetArgs[i]) checkFlow(node, type, targetArgs[i]!, seen, depth + 1); });
      const sourceElement = checker.getIndexTypeOfType(sourceType, ts.IndexKind.Number);
      const targetElement = checker.getIndexTypeOfType(target, ts.IndexKind.Number);
      if (sourceElement && targetElement) checkFlow(node, sourceElement, targetElement, seen, depth + 1);
    }
    function propertyName(name: ts.PropertyName | ts.BindingName): string | undefined {
      if (ts.isIdentifier(name) || ts.isStringLiteral(name)) return name.text;
      if (ts.isComputedPropertyName(name)) {
        const type = checker.getTypeAtLocation(name.expression); if (type.isStringLiteral()) return type.value;
      }
      return undefined;
    }
    function assignmentType(node: ts.Node): ts.Type | undefined {
      const path: (string | number)[] = [];
      for (let child: ts.Node = node, parent = node.parent; parent; child = parent, parent = parent.parent) {
        if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken && contains(parent.left, node)) {
          let type = checker.getTypeAtLocation(parent.right);
          for (const name of path.reverse()) {
            const symbol = checker.getPropertyOfType(checker.getNonNullableType(type), String(name));
            if (symbol) type = checker.getTypeOfSymbolAtLocation(symbol, parent.right);
            else if (typeof name === 'number') {
              const element = checker.getIndexTypeOfType(checker.getNonNullableType(type), ts.IndexKind.Number);
              if (!element) return undefined;
              type = element;
            } else return undefined;
          }
          return type;
        }
        if (ts.isPropertyAssignment(parent)) {
          const name = propertyName(parent.name);
          if (name === undefined) return undefined;
          path.push(name);
        }
        if (ts.isArrayLiteralExpression(parent)) path.push(parent.elements.indexOf(child as ts.Expression));
        if (!ts.isObjectLiteralExpression(parent) && !ts.isArrayLiteralExpression(parent) && !ts.isPropertyAssignment(parent) && !ts.isShorthandPropertyAssignment(parent)) break;
      }
      return undefined;
    }
    function contains(ancestor: ts.Node, node: ts.Node): boolean {
      for (let parent = node.parent; parent; parent = parent.parent) if (parent === ancestor) return true;
      return false;
    }
    function checkGenericReceiver(node: ts.PropertyAccessExpression): void {
      if (!augmentedNames.has(node.name.text)) return;
      const receiver = checker.getTypeAtLocation(node.expression);
      if (receiver.flags & ts.TypeFlags.TypeParameter && augmentedNames.has(node.name.text) && receiver.getSymbol()?.declarations?.some(declaration => ts.isTypeParameterDeclaration(declaration) && declaration.constraint && ts.isTypeLiteralNode(declaration.constraint))) {
        const candidate = checker.getSymbolAtLocation(node.name);
        if (candidate && !(architectureRootSymbol(checker, candidate).declarations ?? []).some(item => item.getSourceFile().fileName.replaceAll('\\', '/').includes('/src/levels/'))) reportDropped(node);
      }
    }
    // eslint-disable-next-line max-lines-per-function -- one AST visit keeps relation checks and ownership reads in a single checker pass.
    function visit(node: ts.Node): void {
      if (ts.isTypeNode(node)) return;
      if (levelFoldersInPath(path, '/src/levels/').length > 0) {
        if (ts.isPropertyAccessExpression(node)) check(node, checker.getSymbolAtLocation(node.name));
        if ((ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)) && ts.isObjectLiteralExpression(node.parent)) {
          const contextual = checker.getContextualType(node.parent);
          const name = propertyName(node.name);
          if (contextual && name) check(node, checker.getPropertyOfType(checker.getNonNullableType(contextual), name));
        }
        if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText(source) === 'Object' && node.expression.name.text === 'assign' && node.arguments[0]) {
          const target = checker.getNonNullableType(checker.getTypeAtLocation(node.arguments[0]));
          for (const argument of node.arguments.slice(1)) if (ts.isObjectLiteralExpression(argument))
            for (const member of argument.properties) if (ts.isPropertyAssignment(member) || ts.isShorthandPropertyAssignment(member)) {
              const name = propertyName(member.name);
              if (name) check(member, checker.getPropertyOfType(target, name));
            }
        }
        if (ts.isElementAccessExpression(node)) {
          const key = checker.getTypeAtLocation(node.argumentExpression);
          const constraint = key.flags & ts.TypeFlags.TypeParameter ? checker.getBaseConstraintOfType(key) ?? key : key;
          if (constraint.isStringLiteral()) check(node, property(node.expression, constraint.value));
          else if (constraint.isUnion() && constraint.types.every(part => part.isStringLiteral()))
            for (const part of constraint.types as ts.StringLiteralType[]) check(node, property(node.expression, part.value));
        }
        if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent) && !node.dotDotDotToken) {
          const name = propertyName(node.propertyName ?? node.name);
          const declaration = node.parent.parent;
          const receiver = ts.isVariableDeclaration(declaration) ? declaration.initializer : undefined;
          const receiverType = receiver ? checker.getNonNullableType(checker.getTypeAtLocation(receiver)) : checker.getNonNullableType(checker.getTypeAtLocation(node.parent));
          if (name !== undefined) check(node, checker.getPropertyOfType(receiverType, name));
        }
        ts.forEachChild(node, visit);
        return;
      }
      const contextual = ts.isExpression(node) ? checker.getContextualType(node) : undefined;
      if (contextual) checkFlow(node, checker.getTypeAtLocation(node), contextual);
      if (ts.isFunctionLike(node) && contextual) {
        const expected = checker.getSignaturesOfType(contextual, ts.SignatureKind.Call)[0];
        if (expected) node.parameters.forEach((parameter, index) => {
          const parameterType = parameter.type ? checker.getTypeFromTypeNode(parameter.type) : undefined;
          const expectedType = expected.parameters[index] && checker.getTypeOfSymbolAtLocation(expected.parameters[index]!, node);
          if (parameterType && expectedType) checkFlow(parameter, expectedType, parameterType);
        });
      }
      if (ts.isSatisfiesExpression(node)) checkFlow(node.expression, checker.getTypeAtLocation(node.expression), checker.getTypeFromTypeNode(node.type));
      if (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) {
        let value: ts.Expression = node.expression;
        while (ts.isAsExpression(value) || ts.isTypeAssertionExpression(value)) value = value.expression;
        checkFlow(node, checker.getTypeAtLocation(value), checker.getTypeFromTypeNode(node.type));
      }
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken)
        checkFlow(node.right, checker.getTypeAtLocation(node.right), checker.getTypeAtLocation(node.left));
      if (ts.isPropertyDeclaration(node) && node.initializer)
        checkFlow(node.initializer, checker.getTypeAtLocation(node.initializer), checker.getTypeAtLocation(node.name));
      if (ts.isPropertyAccessExpression(node)) {
        check(node, checker.getSymbolAtLocation(node.name));
        checkGenericReceiver(node);
      }
      if (ts.isCallExpression(node)) {
        const levelArguments = node.arguments.filter(argument => hasLevelField(checker.getTypeAtLocation(argument)));
        const genericSignatures = levelArguments.length ? checker.getTypeAtLocation(node.expression).getCallSignatures() : [];
        for (const genericSignature of genericSignatures.filter(candidate => candidate.typeParameters?.length)) {
          for (const typeParameter of genericSignature.typeParameters ?? []) {
            const constraint = checker.getBaseConstraintOfType(typeParameter);
            if (!constraint) continue;
            for (const argument of levelArguments) {
              const argumentType = checker.getTypeAtLocation(argument);
              const levelProperties = checker.getPropertiesOfType(checker.getNonNullableType(argumentType)).filter(candidate =>
                (architectureRootSymbol(checker, candidate).declarations ?? []).some(item => item.getSourceFile().fileName.replaceAll('\\', '/').includes('/src/levels/')),
              );
              if (levelProperties.some(candidate => checker.getPropertyOfType(constraint, candidate.name))) reportDropped(argument);
            }
          }
        }
        const calleeSymbol = levelArguments.length ? checker.getSymbolAtLocation(node.expression) : undefined;
        const genericFunctions = (calleeSymbol?.declarations ?? []).flatMap(candidate => {
          if (ts.isVariableDeclaration(candidate) && candidate.initializer && ts.isFunctionLike(candidate.initializer)) return [candidate.initializer];
          return ts.isFunctionLike(candidate) ? [candidate] : [];
        });
        for (const genericFunction of genericFunctions) for (const parameter of genericFunction.typeParameters ?? []) {
          if (!parameter.constraint || !ts.isTypeLiteralNode(parameter.constraint)) continue;
          const names = new Set(parameter.constraint.members.flatMap(member => member.name ? [propertyName(member.name) ?? ''] : []));
          for (const argument of levelArguments) {
            const levelProperty = checker.getPropertiesOfType(checker.getNonNullableType(checker.getTypeAtLocation(argument))).some(candidate =>
              names.has(candidate.name) && (architectureRootSymbol(checker, candidate).declarations ?? []).some(item => item.getSourceFile().fileName.replaceAll('\\', '/').includes('/src/levels/')),
            );
            if (levelProperty) reportDropped(argument);
          }
        }
        if (ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText(source) === 'Object' && node.expression.name.text === 'assign' && node.arguments[0]) {
          const targetType = checker.getTypeAtLocation(node.arguments[0]);
          for (const sourceArg of node.arguments.slice(1)) if (ts.isObjectLiteralExpression(sourceArg))
            for (const member of sourceArg.properties) if ((ts.isPropertyAssignment(member) || ts.isShorthandPropertyAssignment(member)) && propertyName(member.name))
              check(node, checker.getPropertyOfType(checker.getNonNullableType(targetType), propertyName(member.name)!));
        }
        if (ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText(source) === 'Object' && node.expression.name.text === 'entries' && node.arguments[0] && hasLevelField(checker.getTypeAtLocation(node.arguments[0]))) reportDropped(node);
        if (ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText(source) === 'Reflect' && node.expression.name.text === 'get' && node.arguments[0] && node.arguments[1]) {
          const keyType = checker.getTypeAtLocation(node.arguments[1]);
          if (keyType.isStringLiteral()) check(node, property(node.arguments[0], keyType.value));
        }
        if (node.expression.getText(source) === 'JSON.parse' && node.arguments[0] && ts.isPropertyAccessExpression(node.parent) && ts.isCallExpression(node.arguments[0]) && node.arguments[0].expression.getText(source) === 'JSON.stringify' && node.arguments[0].arguments[0] && hasLevelField(checker.getTypeAtLocation(node.arguments[0].arguments[0]))) reportDropped(node);
      }
      if (ts.isElementAccessExpression(node)) {
        const key = checker.getTypeAtLocation(node.argumentExpression);
        const keyConstraint = key.flags & ts.TypeFlags.TypeParameter ? checker.getBaseConstraintOfType(key) ?? key : key;
        if (keyConstraint.isStringLiteral()) {
          const named = property(node.expression, keyConstraint.value);
          if (named) check(node, named);
          else {
            const receiver = checker.getTypeAtLocation(node.expression), index = checker.getIndexTypeOfType(checker.getNonNullableType(receiver), ts.IndexKind.String);
            let original: ts.Expression = node.expression;
            while (ts.isAsExpression(original) || ts.isTypeAssertionExpression(original) || ts.isParenthesizedExpression(original)) original = original.expression;
            const originalProperty = checker.getPropertyOfType(checker.getNonNullableType(checker.getTypeAtLocation(original)), keyConstraint.value);
            if (index && originalProperty && (architectureRootSymbol(checker, originalProperty).declarations ?? []).some(declaration => declaration.getSourceFile().fileName.replaceAll('\\', '/').includes('/src/levels/')))
              failures.push(`${path}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${node.getText(source)} -> shadowed ${keyConstraint.value}`);
            else if (index && containsLevelProperty(receiver)) checkFlow(node, receiver, index);
          }
        }
        else if (keyConstraint.isUnion() && keyConstraint.types.every(part => part.isStringLiteral())) {
          for (const part of keyConstraint.types as ts.StringLiteralType[]) check(node, property(node.expression, part.value));
        } else if (key.flags & ts.TypeFlags.Any || key.flags & ts.TypeFlags.StringLike) {
          const receiverType = checker.getTypeAtLocation(node.expression);
          if (hasLevelField(receiverType)) reportDropped(node);
        }
      }
      if (ts.isForInStatement(node) && hasLevelField(checker.getTypeAtLocation(node.expression))) reportDropped(node);
      if (ts.isAsExpression(node) && node.type.kind === ts.SyntaxKind.AnyKeyword && hasLevelField(checker.getTypeAtLocation(node.expression)) && isUsedAsProperty(node)) reportDropped(node);
      if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
        const key = node.propertyName ?? node.name;
        if (!node.dotDotDotToken) {
          const name = propertyName(key);
          if (name !== undefined) check(node, checker.getPropertyOfType(checker.getNonNullableType(checker.getTypeAtLocation(node.parent)), name));
        }
      }
      if (ts.isSpreadAssignment(node)) {
        if (ts.isObjectLiteralExpression(node.parent)) for (const member of node.parent.properties) {
          if (ts.isPropertyAssignment(member) || ts.isShorthandPropertyAssignment(member)) {
            const name = propertyName(member.name);
            if (name) check(member, property(node.expression, name));
          }
        }
      }
      if ((ts.isShorthandPropertyAssignment(node) || ts.isPropertyAssignment(node)) && node.parent && ts.isObjectLiteralExpression(node.parent)) {
        const type = assignmentType(node);
        if (type) {
          const name = propertyName(node.name);
          if (name) check(node, checker.getPropertyOfType(checker.getNonNullableType(type), name));
        }
      }
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.InKeyword) {
        const key = checker.getTypeAtLocation(node.left);
        if (key.isStringLiteral()) check(node, property(node.right, key.value));
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  return failures.filter(failure => {
    const shadow = /^(.*?:\d+) [\s\S]* -> shadowed (\S+)$/.exec(failure);
    return !shadow || !directReads.has(`${shadow[1]}:${shadow[2]}`);
  });
}
export function singleOwnerInvocations(program: ts.Program, seams: Readonly<Record<string, { invocationFile?: string; reason?: string }>>): Map<ts.Symbol, string> {
  const owners = entityFieldWriters(program, true);
  return new Map([...entityFieldSymbols(program)].flatMap(([symbol, name]) => {
    const levels = owners.get(name);
    if (!levels || levels.has('shared')) return [];
    return [[symbol, seams[name]?.invocationFile ?? `UNDECLARED:${name}`] as const];
  }));
}

