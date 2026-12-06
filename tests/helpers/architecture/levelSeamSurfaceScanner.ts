import { levelSeams } from '../../../src/sim/level/seams';
import ts from 'typescript';
import { resolve } from 'node:path';
import * as core from './levelSeamScannerCore';
const { SymbolFlags, SyntaxKind, TypeFlags, add, architectureAliasNames, architectureProgram, architectureRootSymbol, callSignature, commandSignature, eventBusCall, forEachChild, isBinaryExpression, isBindingElement, isCallExpression, isElementAccessExpression, isExportSpecifier, isForOfStatement, isFunctionDeclaration, isFunctionLike, isIdentifier, isImportClause, isImportDeclaration, isImportSpecifier, isInterfaceDeclaration, isNamedImports, isNamespaceImport, isPostfixUnaryExpression, isPrefixUnaryExpression, isPropertyAccessExpression, isTypeNode, isVariableDeclaration, memberSymbol, methodCalls, possibleMember, serviceMembers } = core;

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

function registryIterationAllowed(node: ts.CallExpression, checker: ts.TypeChecker, source: ts.SourceFile): boolean {
  const parent = node.parent;
  const methodName = isPropertyAccessExpression(parent) ? parent.name.text : '';
  const callbacks = isPropertyAccessExpression(parent) && isCallExpression(parent.parent) &&
    ['map', 'flatMap', 'forEach', 'reduce', 'some', 'every', 'filter', 'find', 'findIndex'].includes(methodName)
    ? parent.parent.arguments.slice(0, 1) : [];
  let allowed = false;
  if (callbacks.length) {
    allowed = !(methodName === 'some' && !source.fileName.endsWith('/sim/district/continuity.ts'));
    if (['find', 'findIndex', 'reduce'].includes(methodName)) allowed = false;
    let chain: ts.Node = node;
    while (chain.parent && !ts.isExpressionStatement(chain.parent) && !ts.isVariableDeclaration(chain.parent) && !ts.isReturnStatement(chain.parent)) {
      chain = chain.parent;
      if (ts.isElementAccessExpression(chain) || ts.isCallExpression(chain) && ts.isPropertyAccessExpression(chain.expression) && ['at', 'find', 'findIndex'].includes(chain.expression.name.text)) allowed = false;
    }
    function captures(child: ts.Node): void {
      if (ts.isBinaryExpression(child) && child.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && child.operatorToken.kind <= ts.SyntaxKind.LastAssignment) {
        const target = checker.getSymbolAtLocation(child.left);
        if (!callbacks.some(callback => target?.declarations?.every(declaration => declaration.pos >= callback.pos && declaration.end <= callback.end))) allowed = false;
      }
      ts.forEachChild(child, captures);
    }
    for (const callback of callbacks) captures(callback);
  }
  if (isForOfStatement(parent)) {
    allowed = true;
    const initializer = ts.isVariableDeclarationList(parent.initializer)
      ? parent.initializer.declarations[0]?.name
      : ts.isVariableDeclaration(parent.initializer) ? parent.initializer.name : parent.initializer;
    const binding = checker.getSymbolAtLocation(initializer);
    function captures(child: ts.Node): void {
      if (isFunctionLike(child)) return;
      if (ts.isReturnStatement(child) || ts.isBreakStatement(child)) allowed = false;
      if (ts.isBinaryExpression(child) && child.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && child.operatorToken.kind <= ts.SyntaxKind.LastAssignment) {
        let usesPackage = false;
        function findUse(value: ts.Node): void {
          if (checker.getSymbolAtLocation(value) === binding) usesPackage = true;
          ts.forEachChild(value, findUse);
        }
        findUse(child.right);
        if (usesPackage && ts.isIdentifier(child.left)) allowed = false;
      }
      forEachChild(child, captures);
    }
    captures(parent.statement);
  }
  return allowed;
}

/** Registry consumers must fold every installed package. Early exits are forbidden even in designated aggregators. */
export function registrySearchViolations(root = process.cwd(), program = registryConsumerProgram(root)): string[] {
  const checker = program.getTypeChecker();
  const violations = singletonReadViolations(program);
  const registry = program.getSourceFiles().find(source => source.fileName.endsWith('/sim/level/levelRegistry.ts'));
  const registryDeclaration = registry?.statements.find(node => isFunctionDeclaration(node) && node.name?.text === 'levelPackages');
  if (!registryDeclaration || !isFunctionDeclaration(registryDeclaration) || !registryDeclaration.name) return violations;
  const registryFunction = registryDeclaration;
  const registrySymbol = checker.getSymbolAtLocation(registryFunction.name!);
  const allowedCampaignFolds = new Set<ts.Symbol>();
  for (const [name, seam] of Object.entries(levelSeams.campaignFolds)) {
    const file = 'file' in seam ? resolve(seam.file) : resolve('src/sim/progression/Campaign.ts');
    const source = program.getSourceFile(file);
    const functionName = 'function' in seam ? seam.function : name;
    const declaration = source?.statements.find(node => isFunctionDeclaration(node) && node.name?.text === functionName);
    if (declaration && isFunctionDeclaration(declaration) && declaration.name) {
      const symbol = checker.getSymbolAtLocation(declaration.name);
      if (symbol) allowedCampaignFolds.add(symbol);
    }
  }
  const names = new Set([registrySymbol!.name, ...architectureAliasNames(program)]);
  function isRegistryCall(expression: ts.Expression): boolean {
    if (ts.isElementAccessExpression(expression) && memberSymbol(checker, expression) === registrySymbol) return true;
    const location = isPropertyAccessExpression(expression) ? expression.name : expression;
    const symbol = checker.getSymbolAtLocation(location);
    const resolved = symbol && symbol.flags & SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    if (resolved === registrySymbol || resolved?.declarations?.includes(registryFunction)) return true;
    const valueDeclaration = resolved?.valueDeclaration;
    return !!valueDeclaration && isVariableDeclaration(valueDeclaration) && !!valueDeclaration.initializer && memberSymbol(checker, valueDeclaration.initializer) === registrySymbol;
  }
  const imports = new Map<ts.Symbol, boolean>();
  function importsRegistry(source: ts.SourceFile): boolean {
    return source.statements.some(statement => {
      if (!isImportDeclaration(statement) || !statement.importClause) return false;
      const module = checker.getSymbolAtLocation(statement.moduleSpecifier);
      if (!module) return false;
      let linked = imports.get(module);
      if (linked === undefined) {
        linked = checker.getExportsOfModule(module).some(symbol => {
          const exported = symbol.flags & SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
          if (exported === registrySymbol) return true;
          const declaration = exported.valueDeclaration;
          return (
            !!declaration &&
            isVariableDeclaration(declaration) &&
            !!declaration.initializer &&
            memberSymbol(checker, declaration.initializer) === registrySymbol
          );
        });
        imports.set(module, linked);
      }
      if (!linked) return false;
      const { name, namedBindings } = statement.importClause;
      if (name && memberSymbol(checker, name) === registrySymbol) return true;
      if (namedBindings && isNamedImports(namedBindings))
        return namedBindings.elements.some(binding => memberSymbol(checker, binding.name) === registrySymbol);
      return !!namedBindings && isNamespaceImport(namedBindings);
    });
  }
  for (const source of program.getSourceFiles()) {
    if (
      !source.fileName.includes('/src/') ||
      source.fileName.includes('/src/levels/') ||
      source.fileName.endsWith('/sim/level/levelRegistry.ts') ||
      !importsRegistry(source)
    )
      continue;
    function visit(node: ts.Node): void {
      if (isFunctionDeclaration(node) && node.name && allowedCampaignFolds.has(checker.getSymbolAtLocation(node.name)!)) return;
      if (isCallExpression(node) && possibleMember(program, node.expression, names)) {
        if (isRegistryCall(node.expression) && !registryIterationAllowed(node, checker, source)) violations.push(`${source.fileName}:${node.getStart()}`);
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return violations;
}
