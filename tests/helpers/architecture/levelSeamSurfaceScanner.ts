import { levelSeams } from '../../../src/sim/level/seams';
import ts from 'typescript';
import { resolve } from 'node:path';
import * as core from './levelSeamScannerCore';
import { isLevelIdType } from '../../../tools/lint/level/levelTypes.js';
const { SymbolFlags, SyntaxKind, TypeFlags, add, architectureAliasNames, architectureProgram, architectureRootSymbol, callSignature, commandSignature, eventBusCall, forEachChild, isBinaryExpression, isBindingElement, isCallExpression, isElementAccessExpression, isExportSpecifier, isForOfStatement, isFunctionDeclaration, isFunctionLike, isIdentifier, isImportClause, isImportSpecifier, isInterfaceDeclaration, isPostfixUnaryExpression, isPrefixUnaryExpression, isPropertyAccessExpression, isTypeNode, isVariableDeclaration, memberSymbol, methodCalls, possibleMember, serviceMembers } = core;

export function typedLevelMethodCalls(
  root = process.cwd(),
  program = architectureProgram(root),
  commandsOnly = true,
): Map<string, Set<string>> {
  const cached = methodCalls.get(program);
  if (cached) return commandsOnly ? cached.commands : cached.all;
  const checker = program.getTypeChecker();
  const inventory = serviceMembers(program);
  const names = new Set([...inventory.methods.keys()].map(symbol => symbol.name));
  const all = new Map<string, Set<string>>();
  const commands = new Map<string, Set<string>>();
  for (const source of program.getSourceFiles()) {
    const level = source.fileName.match(/\/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const owner = level;
    function visit(node: ts.Node): void {
      if (isCallExpression(node) && possibleMember(program, node.expression, names)) {
        const symbol = memberSymbol(checker, node.expression);
        const name = symbol && inventory.methods.get(symbol);
        if (name) {
          add(all, name, owner);
          const signature = callSignature(checker, node);
          const registration = signature && checker.getReturnTypeOfSignature(signature).getCallSignatures().length > 0 &&
            node.arguments.some(argument => checker.getTypeAtLocation(argument).getCallSignatures().length > 0);
          if (commandSignature(checker, signature) || registration) add(commands, name, owner);
        }
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  methodCalls.set(program, { all, commands });
  return commandsOnly ? commands : all;
}

export function typedLevelFieldWriters(root = process.cwd(), program = architectureProgram(root)): Map<string, Set<string>> {
  const checker = program.getTypeChecker();
  const inventory = serviceMembers(program);
  const names = new Set([...inventory.fields.keys()].map(symbol => symbol.name));
  const result = new Map<string, Set<string>>();
  for (const source of program.getSourceFiles()) {
    const level = source.fileName.match(/\/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const owner = level;
    function record(expression: ts.Expression, throughReference = false): void {
      if (isIdentifier(expression) && !throughReference) return;
      const symbol = possibleMember(program, expression, names) ? memberSymbol(checker, expression) : undefined;
      const path = symbol && inventory.fields.get(symbol);
      if (path) add(result, path, owner);
      if (isPropertyAccessExpression(expression) || isElementAccessExpression(expression)) record(expression.expression, true);
    }
    function visit(node: ts.Node): void {
      if (
        isBinaryExpression(node) &&
        node.operatorToken.kind >= SyntaxKind.FirstAssignment &&
        node.operatorToken.kind <= SyntaxKind.LastAssignment
      )
        record(node.left);
      if (
        (isPostfixUnaryExpression(node) || isPrefixUnaryExpression(node)) &&
        (node.operator === SyntaxKind.PlusPlusToken || node.operator === SyntaxKind.MinusMinusToken)
      )
        record(node.operand);
      if (
        isCallExpression(node) &&
        isPropertyAccessExpression(node.expression) &&
        ['set', 'add', 'delete', 'clear', 'push', 'splice'].includes(node.expression.name.text)
      )
        record(node.expression.expression, true);
      forEachChild(node, visit);
    }
    visit(source);
  }
  return result;
}

/** Host members are identified by their interface symbols, including references and destructuring. */
export function typedHostMembers(
  contractName: string,
  root = process.cwd(),
  program = architectureProgram(root),
  callableOnly = false,
): Map<string, Set<string>> {
  const checker = program.getTypeChecker();
  const contract = program
    .getSourceFiles()
    .flatMap(source => source.statements)
    .find(node => isInterfaceDeclaration(node) && node.name.text === contractName);
  if (!contract) throw new Error(`Missing ${contractName}`);
  const members = new Map(
    checker
      .getPropertiesOfType(checker.getTypeAtLocation(contract))
      .filter(symbol => !callableOnly || checker.getTypeOfSymbolAtLocation(symbol, contract).getCallSignatures().length > 0)
      .map(symbol => [architectureRootSymbol(checker, symbol), symbol.name]),
  );
  const names = new Set([...members.keys()].map(symbol => symbol.name));
  const result = new Map<string, Set<string>>();
  for (const source of program.getSourceFiles()) {
    const level = source.fileName.match(/\/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const owner = level;
    function visit(node: ts.Node): void {
      if (isTypeNode(node)) return;
      if (
        isPropertyAccessExpression(node) ||
        isElementAccessExpression(node) ||
        // Local reference aliases were already visited at their initializer; bindings and imports can originate elsewhere.
        (isIdentifier(node) &&
          (isBindingElement(node.parent) ||
            isImportSpecifier(node.parent) ||
            isImportClause(node.parent) ||
            isExportSpecifier(node.parent)))
      ) {
        const symbol = possibleMember(program, node, names) ? memberSymbol(checker, node) : undefined;
        const name = symbol && members.get(symbol);
        if (name) add(result, `${contractName}.${name}`, owner);
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return result;
}

/** Literal types include const aliases and enum values; a widened event name is an explicit violation. */
export function typedLevelEvents(
  root = process.cwd(),
  program = architectureProgram(root),
): {
  events: Map<string, Set<string>>;
  unresolved: string[];
} {
  const checker = program.getTypeChecker();
  const events = new Map<string, Set<string>>();
  const unresolved: string[] = [];
  for (const source of program.getSourceFiles()) {
    const level = source.fileName.match(/\/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const owner = level;
    function visit(node: ts.Node): void {
      if (isCallExpression(node) && eventBusCall(program, node, 'on')) {
        const argument = node.arguments[0];
        const type = argument && checker.getTypeAtLocation(argument);
        const alternatives = type?.isUnion() ? type.types : type ? [type] : [];
        if (!alternatives.length || alternatives.some(type => !(type.flags & TypeFlags.StringLiteral)))
          unresolved.push(`${source.fileName}:${node.getStart()}`);
        else for (const type of alternatives) add(events, (type as ts.StringLiteralType).value, owner);
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return { events, unresolved };
}

let registryProgram: ts.Program | undefined;
function registryConsumerProgram(root: string): ts.Program {
  if (root !== process.cwd()) throw new Error('Registry fixtures must supply their in-memory program');
  return (registryProgram ??= architectureProgram(root));
}

function singletonReadViolations(program: ts.Program): string[] {
  const checker = program.getTypeChecker();
  const violations: string[] = [];
  const declared = new Set(Object.entries(levelSeams.packageMembers).filter(([, seam]) => 'readingLevels' in seam).map(([name]) => name));
  const declaredCampaignReads = new Set<string>();
  for (const source of program.getSourceFiles()) {
    function findDeclaredReads(node: ts.Node): void {
      const called = isCallExpression(node) ? memberSymbol(checker, node.expression) : undefined;
      if (isCallExpression(node) && called?.name === 'declaredSupplier' && called.valueDeclaration?.getSourceFile().fileName.endsWith('/sim/level/levelRegistry.ts') && ts.isStringLiteral(node.arguments[0]))
        declaredCampaignReads.add(node.arguments[0].text);
      ts.forEachChild(node, findDeclaredReads);
    }
    findDeclaredReads(source);
  }
  for (const name of declaredCampaignReads) {
    const seam = levelSeams.controllerContracts.LevelCampaign.memberOwners[name as keyof typeof levelSeams.controllerContracts.LevelCampaign.memberOwners];
    if (seam && 'readingLevels' in seam) declared.add(name);
  }
  const contracts = program.getSourceFiles().flatMap(source => source.statements).filter(node => ts.isInterfaceDeclaration(node) && ['LevelPackage', 'LevelCampaign'].includes(node.name.text));
  const members = new Set(contracts.flatMap(contract => checker.getPropertiesOfType(checker.getTypeAtLocation(contract)).filter(symbol => declared.has(symbol.name))));
  for (const source of program.getSourceFiles()) {
    if (source.isDeclarationFile || source.fileName.includes('/node_modules/') || source.fileName.includes('/src/levels/')) continue;
    function reads(node: ts.Node): void {
      if (ts.isFunctionDeclaration(node) && node.name?.text === 'declaredSupplier' && source.fileName.endsWith('/sim/level/levelRegistry.ts')) return;
      const indexedKey = ts.isElementAccessExpression(node) ? checker.getTypeAtLocation(node.argumentExpression) : undefined;
      const possibleIndex = indexedKey && [...declared].some(name => checker.isTypeAssignableTo(checker.getStringLiteralType(name), indexedKey));
      if (ts.isPropertyAccessExpression(node) && declared.has(node.name.text) || ts.isElementAccessExpression(node) && possibleIndex) {
        const symbol = memberSymbol(checker, node);
        const indexed = ts.isElementAccessExpression(node) && checker.getPropertiesOfType(checker.getNonNullableType(checker.getTypeAtLocation(node.expression))).some(property => members.has(architectureRootSymbol(checker, property)) && checker.isTypeAssignableTo(checker.getStringLiteralType(property.name), checker.getTypeAtLocation(node.argumentExpression)));
        if (symbol && members.has(symbol) || indexed) violations.push(`${source.fileName}:${node.getStart()}`);
      }
      if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
        const name = node.propertyName ?? node.name;
        if ((ts.isIdentifier(name) || ts.isStringLiteral(name)) && declared.has(name.text)) {
          const property = checker.getTypeAtLocation(node.parent).getProperty(name.text);
          if (property && members.has(architectureRootSymbol(checker, property))) violations.push(`${source.fileName}:${node.getStart()}`);
        }
      }
      ts.forEachChild(node, reads);
    }
    reads(source);
  }
  return violations;
}

function registryIterationAllowed(node: ts.Expression, checker: ts.TypeChecker): boolean {
  const parent = node.parent;
  const methodName = isPropertyAccessExpression(parent) ? parent.name.text : '';
  const callbacks = isPropertyAccessExpression(parent) && isCallExpression(parent.parent) &&
    ['map', 'flatMap', 'forEach', 'reduce', 'some', 'every', 'filter'].includes(methodName)
    ? parent.parent.arguments.slice(0, 1) : [];
  let allowed = false;
  if (callbacks.length) {
    allowed = true;
    let chain: ts.Node = node;
    while (chain.parent && !ts.isExpressionStatement(chain.parent) && !ts.isVariableDeclaration(chain.parent) && !ts.isReturnStatement(chain.parent)) {
      chain = chain.parent;
      if (ts.isElementAccessExpression(chain) || ts.isCallExpression(chain) && ts.isPropertyAccessExpression(chain.expression) && ['at', 'find', 'findIndex'].includes(chain.expression.name.text)) allowed = false;
    }
    for (const callback of callbacks) if (capturesOuterState(callback, checker)) allowed = false;
  }
  if (isForOfStatement(parent)) {
    allowed = true;
    const initializer = ts.isVariableDeclarationList(parent.initializer)
      ? parent.initializer.declarations[0]?.name
      : ts.isVariableDeclaration(parent.initializer) ? parent.initializer.name : parent.initializer;
    const binding = checker.getSymbolAtLocation(initializer);
    function captures(child: ts.Node): void {
      if (isFunctionLike(child)) return;
      if (ts.isReturnStatement(child) || ts.isBreakStatement(child) || ts.isYieldExpression(child)) allowed = false;
      forEachChild(child, captures);
    }
    captures(parent.statement);
    if (capturesOuterState(parent.statement, checker, binding, true)) allowed = false;
  }
  return allowed;
}

function registryDerived(expression: ts.Expression, context: RegistryScanContext): boolean {
  let found = false;
  function visit(node: ts.Node): void {
    if (found) return;
    if (isCallExpression(node) && registryCall(context, node.expression)) {
      found = true;
      return;
    }
    forEachChild(node, visit);
  }
  visit(expression);
  return found;
}

function anchoredPackageLookup(node: ts.CallExpression, context: RegistryScanContext): boolean {
  if (!levelPackageCall(context, node.expression)) return false;
  const argument = node.arguments[0];
  if (!argument || !isCallExpression(argument)) return false;
  const location = isPropertyAccessExpression(argument.expression) ? argument.expression.name : argument.expression;
  const symbol = context.checker.getSymbolAtLocation(location);
  const resolved = symbol && symbol.flags & SymbolFlags.Alias ? context.checker.getAliasedSymbol(symbol) : symbol;
  return ['firstLevel', 'lastLevel', 'nextLevel'].includes(resolved?.name ?? '') &&
    resolved?.declarations?.some(declaration => declaration.getSourceFile().fileName.endsWith('/sim/level/level.ts')) === true;
}

function collectionConsumerAllowed(expression: ts.Expression, context: RegistryScanContext): boolean {
  const parent = expression.parent;
  if (ts.isReturnStatement(parent) && parent.expression === expression) return true;
  if (isForOfStatement(parent) && parent.expression === expression) return true;
  if (isPropertyAccessExpression(parent) && parent.expression === expression) {
    if (parent.name.text === 'length') return true;
    if (isCallExpression(parent.parent) && parent.parent.expression === parent &&
      ['map', 'filter', 'flatMap', 'forEach', 'reduce', 'some', 'every'].includes(parent.name.text)) return true;
  }
  // An expression can be an intermediate in a fluent collection chain; validate the outermost chain too.
  if ((isCallExpression(parent) && isPropertyAccessExpression(parent.expression) && parent.expression.expression === expression) ||
      (isPropertyAccessExpression(parent) && isCallExpression(parent.parent) && parent.parent.expression === parent)) {
    let outer: ts.Node = expression;
    while (outer.parent && (isPropertyAccessExpression(outer.parent) && outer.parent.expression === outer ||
      isCallExpression(outer.parent) && isPropertyAccessExpression(outer.parent.expression) && outer.parent.expression.expression === outer)) outer = outer.parent;
    if (outer !== expression && ts.isExpression(outer)) return collectionConsumerAllowed(outer, context);
  }
  return false;
}

function capturesOuterState(node: ts.Node, checker: ts.TypeChecker, iterationBinding?: ts.Symbol, skipNestedFunctions = false): boolean {
  const outer = (symbol: ts.Symbol | undefined): boolean => !!symbol &&
    (!iterationBinding || symbol !== iterationBinding) &&
    symbol.declarations?.every(declaration => declaration.pos < node.pos || declaration.end > node.end) !== false;
  let captured = false;
  function visit(child: ts.Node): void {
    if (captured) return;
    if (skipNestedFunctions && child !== node && isFunctionLike(child)) return;
    if (ts.isBinaryExpression(child) && child.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && child.operatorToken.kind <= ts.SyntaxKind.LastAssignment) {
      let target: ts.Node = child.left;
      while (ts.isPropertyAccessExpression(target) || ts.isElementAccessExpression(target)) target = target.expression;
      if (outer(checker.getSymbolAtLocation(target))) { captured = true; return; }
    }
    if (ts.isPrefixUnaryExpression(child) || ts.isPostfixUnaryExpression(child)) {
      const operand = child.operand;
      let target = operand;
      while (ts.isPropertyAccessExpression(target) || ts.isElementAccessExpression(target)) target = target.expression;
      if (outer(checker.getSymbolAtLocation(target))) { captured = true; return; }
    }
    if (ts.isCallExpression(child) && ts.isPropertyAccessExpression(child.expression) && ['push', 'unshift', 'set', 'add', 'splice'].includes(child.expression.name.text)) {
      let target: ts.Node = child.expression.expression;
      while (ts.isPropertyAccessExpression(target) || ts.isElementAccessExpression(target)) target = target.expression;
      if (outer(checker.getSymbolAtLocation(target))) { captured = true; return; }
    }
    if (ts.isCallExpression(child) && ts.isPropertyAccessExpression(child.expression) && child.expression.expression.getText() === 'Object' && child.expression.name.text === 'assign') {
      const target = child.arguments[0];
      if (target && outer(checker.getSymbolAtLocation(target))) { captured = true; return; }
    }
    forEachChild(child, visit);
  }
  visit(node);
  return captured;
}

type RegistryScanContext = {
  program: ts.Program;
  checker: ts.TypeChecker;
  registryFunction: ts.FunctionDeclaration;
  registrySymbol: ts.Symbol;
  names: Set<string>;
  imports: Map<ts.Symbol, boolean>;
};

function registryCall(context: RegistryScanContext, expression: ts.Expression): boolean {
  const { checker, registryFunction, registrySymbol } = context;
  if (ts.isElementAccessExpression(expression) && memberSymbol(checker, expression) === registrySymbol) return true;
  const location = isPropertyAccessExpression(expression) ? expression.name : expression;
  const symbol = checker.getSymbolAtLocation(location);
  const resolved = symbol && symbol.flags & SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
  if (resolved === registrySymbol || resolved?.declarations?.includes(registryFunction)) return true;
  const declaration = resolved?.valueDeclaration;
  return !!declaration && isVariableDeclaration(declaration) && !!declaration.initializer && memberSymbol(checker, declaration.initializer) === registrySymbol;
}

function levelPackageCall(context: RegistryScanContext, expression: ts.Expression): boolean {
  const location = isPropertyAccessExpression(expression) ? expression.name : expression;
  const symbol = context.checker.getSymbolAtLocation(location);
  const resolved = symbol && symbol.flags & SymbolFlags.Alias ? context.checker.getAliasedSymbol(symbol) : symbol;
  return !!resolved && ['levelPackage', 'levelPackageOf'].includes(resolved.name) &&
    resolved.declarations?.some(declaration => declaration.getSourceFile().fileName.endsWith('/sim/level/levelRegistry.ts')) === true;
}

function declaredFoldCall(context: RegistryScanContext, node: ts.CallExpression): boolean {
  let owner: ts.Node | undefined = node.parent;
  while (owner) {
    if (isFunctionDeclaration(owner) && owner.name || ts.isArrowFunction(owner) || ts.isFunctionExpression(owner) || ts.isMethodDeclaration(owner)) {
      const file = owner.getSourceFile().fileName;
      const declaration = owner.parent;
      const name = isFunctionDeclaration(owner) || ts.isMethodDeclaration(owner) ? owner.name?.getText() :
        ts.isVariableDeclaration(declaration) && ts.isIdentifier(declaration.name) ? declaration.name.text : undefined;
      if (!name) { owner = owner.parent; continue; }
      const declared = Object.entries(levelSeams.campaignFolds).some(([foldName, seam]) =>
        file === resolve('file' in seam ? seam.file : 'src/sim/progression/Campaign.ts') &&
        name === ('function' in seam ? seam.function : foldName));
      if (declared) {
        let selected: ts.CallExpression | undefined;
        let multiple = false;
        function visit(current: ts.Node): void {
          if (current !== owner && isFunctionLike(current)) return;
          if (isCallExpression(current) && registryCall(context, current.expression)) {
            if (selected) multiple = true;
            else selected = current;
          }
          forEachChild(current, visit);
        }
        visit(owner);
        return !multiple && selected === node;
      }
    }
    owner = owner.parent;
  }
  return false;
}

function insideDeclaredFold(context: RegistryScanContext, node: ts.Node): boolean {
  let owner: ts.Node | undefined = node;
  while (owner) {
    if (isFunctionDeclaration(owner) || ts.isArrowFunction(owner) || ts.isFunctionExpression(owner) || ts.isMethodDeclaration(owner)) {
      const declaration = owner.parent;
      const name = isFunctionDeclaration(owner) || ts.isMethodDeclaration(owner) ? owner.name?.getText() :
        ts.isVariableDeclaration(declaration) && ts.isIdentifier(declaration.name) ? declaration.name.text : undefined;
      const declared = name && Object.entries(levelSeams.campaignFolds).some(([foldName, seam]) =>
        owner!.getSourceFile().fileName === resolve('file' in seam ? seam.file : 'src/sim/progression/Campaign.ts') &&
        name === ('function' in seam ? seam.function : foldName));
      if (!declared) { owner = owner.parent; continue; }
      let registryCalls = 0;
      function find(current: ts.Node): void {
        if (current !== owner && isFunctionLike(current)) return;
        if (isCallExpression(current) && registryCall(context, current.expression)) registryCalls++;
        forEachChild(current, find);
      }
      find(owner);
      if (registryCalls === 1) return true;
    }
    owner = owner.parent;
  }
  return false;
}

function registryLevelIdIteration(node: ts.Node, checker: ts.TypeChecker): { body: ts.Node; binding: ts.Symbol } | undefined {
  const isLevelIdList = (type: ts.Type | undefined): boolean => {
    if (!type) return false;
    return isLevelIdType(type);
  };
  let current: ts.Node | undefined = node.parent;
  while (current) {
    if (ts.isForOfStatement(current)) {
      const element = checker.getIndexTypeOfType(checker.getTypeAtLocation(current.expression), ts.IndexKind.Number);
      const initializer = ts.isVariableDeclarationList(current.initializer) ? current.initializer.declarations[0]?.name : current.initializer;
      const binding = checker.getSymbolAtLocation(initializer);
      if (isLevelIdList(element) && binding) return { body: current.statement, binding };
    }
    if (isCallExpression(current) && isPropertyAccessExpression(current.expression) && ['map', 'flatMap', 'forEach', 'reduce', 'some', 'every', 'filter', 'find'].includes(current.expression.name.text)) {
      const element = checker.getIndexTypeOfType(checker.getTypeAtLocation(current.expression.expression), ts.IndexKind.Number);
      const callback = current.arguments[0];
      if (isLevelIdList(element) && callback && (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback))) {
        const parameter = callback.parameters[0];
        const binding = parameter && checker.getSymbolAtLocation(parameter.name);
        if (binding) return { body: callback.body, binding };
      }
    }
    current = current.parent;
  }
  return undefined;
}

function exitsIteration(body: ts.Node): boolean {
  let exits = false;
  function visit(node: ts.Node): void {
    if (isFunctionLike(node)) return;
    if (ts.isReturnStatement(node) || ts.isBreakStatement(node) || ts.isYieldExpression(node)) exits = true;
    if (!exits) forEachChild(node, visit);
  }
  visit(body);
  return exits;
}

function readsBinding(node: ts.Node, binding: ts.Symbol, checker: ts.TypeChecker): boolean {
  let found = false;
  function visit(current: ts.Node): void {
    if (checker.getSymbolAtLocation(current) === binding) found = true;
    if (!found) forEachChild(current, visit);
  }
  visit(node);
  return found;
}

function hasRegistrySelection(node: ts.Node): boolean {
  let current: ts.Node | undefined = node.parent;
  while (current && !ts.isSourceFile(current)) {
    if (ts.isElementAccessExpression(current)) return true;
    if (isCallExpression(current) && isPropertyAccessExpression(current.expression) && ['at', 'find', 'findIndex'].includes(current.expression.name.text)) return true;
    current = current.parent;
  }
  return false;
}

function packageCollection(node: ts.Node, checker: ts.TypeChecker): node is ts.Expression {
  if (!ts.isExpression(node)) return false;
  const element = checker.getIndexTypeOfType(checker.getTypeAtLocation(node), ts.IndexKind.Number);
  if (!element) return false;
  const type = checker.getNonNullableType(element);
  return type.aliasSymbol?.name === 'LevelPackage' || type.getSymbol()?.name === 'LevelPackage' ||
    type.aliasTypeArguments?.some(argument => argument.getSymbol()?.name === 'LevelPackage' || argument.aliasSymbol?.name === 'LevelPackage') === true;
}

function registrySourceViolations(source: ts.SourceFile, context: RegistryScanContext): string[] {
  const { checker } = context;
  if (source.isDeclarationFile || source.fileName.includes('/node_modules/') || !source.fileName.includes('/src/') || source.fileName.includes('/src/levels/') ||
    source.fileName.endsWith('/sim/level/levelRegistry.ts')) return [];
  const violations: string[] = [];
  const heldResults = new Set<ts.Symbol>();
  function findHeld(node: ts.Node): void {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      let registry = false;
      let transformed = false;
      function inspect(current: ts.Node): void {
        if (isCallExpression(current) && (registryCall(context, current.expression) || levelPackageCall(context, current.expression) || isPropertyAccessExpression(current.expression) && packageCollection(current.expression.expression, checker))) registry = true;
        if (isCallExpression(current) && isPropertyAccessExpression(current.expression) && ['map', 'filter'].includes(current.expression.name.text)) transformed = true;
        forEachChild(current, inspect);
      }
      inspect(node.initializer);
      const symbol = checker.getSymbolAtLocation(node.name);
      if (registry && transformed && symbol) heldResults.add(symbol);
      if (node.initializer && ts.isArrayBindingPattern(node.name) && registryDerived(node.initializer, context))
        violations.push(`${source.fileName}:${node.getStart()}`);
    }
    forEachChild(node, findHeld);
  }
  findHeld(source);
  function visit(node: ts.Node): void {
    const receiver = ts.isElementAccessExpression(node) ? node.expression :
      ts.isCallExpression(node) && isPropertyAccessExpression(node.expression) && ['at', 'find'].includes(node.expression.name.text)
        ? node.expression.expression : undefined;
    if (receiver && ts.isIdentifier(receiver) && heldResults.has(checker.getSymbolAtLocation(receiver)!)) violations.push(`${source.fileName}:${node.getStart()}`);
    if (node.parent && (isForOfStatement(node.parent) && node.parent.expression === node ||
      isPropertyAccessExpression(node.parent) && node.parent.expression === node && isCallExpression(node.parent.parent)) && packageCollection(node, checker)) {
      if (!(isCallExpression(node) && declaredFoldCall(context, node)) && !registryIterationAllowed(node, checker))
        violations.push(`${source.fileName}:${node.getStart()}`);
    }
    if (isCallExpression(node)) {
      const folded = declaredFoldCall(context, node);
      const inFold = folded || insideDeclaredFold(context, node);
      if (registryCall(context, node.expression) && !folded && (!inFold || !registryIterationAllowed(node, checker)))
        violations.push(`${source.fileName}:${node.getStart()}`);
      if (registryDerived(node, context) && !inFold && !collectionConsumerAllowed(node, context))
        violations.push(`${source.fileName}:${node.getStart()}`);
      if (levelPackageCall(context, node.expression)) {
        const iteration = registryLevelIdIteration(node, checker);
        if (iteration && readsBinding(node.arguments[0] ?? node, iteration.binding, checker)) {
          if (!inFold || exitsIteration(iteration.body) || capturesOuterState(iteration.body, checker, iteration.binding)) violations.push(`${source.fileName}:${node.getStart()}`);
          else if (hasRegistrySelection(node)) violations.push(`${source.fileName}:${node.getStart()}`);
        }
        // A shared anchored lookup must use declaredSupplier, which checks both owner and reader.
        if (anchoredPackageLookup(node, context)) violations.push(`${source.fileName}:${node.getStart()}`);
      }
    }
    forEachChild(node, visit);
  }
  visit(source);
  return violations;
}

/** Registry consumers must fold every installed package. Early exits are forbidden even in designated aggregators. */
export function registrySearchViolations(root = process.cwd(), program = registryConsumerProgram(root)): string[] {
  const checker = program.getTypeChecker();
  const violations = singletonReadViolations(program);
  const registry = program.getSourceFiles().find(source => source.fileName.endsWith('/sim/level/levelRegistry.ts'));
  const declaration = registry?.statements.find(node => isFunctionDeclaration(node) && node.name?.text === 'levelPackages');
  if (!declaration || !isFunctionDeclaration(declaration) || !declaration.name) throw new Error('Missing typed level registry declaration');
  const symbol = checker.getSymbolAtLocation(declaration.name);
  if (!symbol) throw new Error('Missing typed level registry symbol');
  const context: RegistryScanContext = {
    program, checker, registryFunction: declaration, registrySymbol: symbol,
    names: new Set([symbol.name, ...architectureAliasNames(program)]), imports: new Map(),
  };
  for (const source of program.getSourceFiles()) violations.push(...registrySourceViolations(source, context));
  return violations;
}
