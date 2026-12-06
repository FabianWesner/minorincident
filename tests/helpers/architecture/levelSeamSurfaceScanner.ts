import { resolve } from 'node:path';
import { levelSeams } from '../../../src/sim/level/seams';
import ts from 'typescript';
import * as core from './levelSeamScannerCore';
const { SymbolFlags, SyntaxKind, TypeFlags, add, architectureAliasNames, architectureProgram, architectureRootSymbol, callSignature, commandSignature, eventBusCall, forEachChild, isBinaryExpression, isBindingElement, isBreakStatement, isCallExpression, isElementAccessExpression, isExportSpecifier, isForOfStatement, isFunctionDeclaration, isFunctionLike, isIdentifier, isImportClause, isImportDeclaration, isImportSpecifier, isInterfaceDeclaration, isNamedImports, isNamespaceImport, isPostfixUnaryExpression, isPrefixUnaryExpression, isPropertyAccessExpression, isReturnStatement, isTypeNode, isVariableDeclaration, memberSymbol, methodCalls, possibleMember, serviceMembers } = core;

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
  if (!registryProgram) {
    const configPath = resolve(root, 'tsconfig.json');
    const config = ts.readConfigFile(configPath, ts.sys.readFile);
    if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
    const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root, { allowJs: true, noEmit: true }, configPath);
    registryProgram = ts.createProgram(parsed.fileNames, parsed.options);
  }
  return registryProgram;
}

function singletonReadViolations(program: ts.Program): string[] {
  const checker = program.getTypeChecker();
  const violations: string[] = [];
  const declared = new Set(Object.entries({ ...levelSeams.packageMembers, ...levelSeams.controllerContracts.LevelCampaign.memberOwners }).filter(([, seam]) => 'readingLevels' in seam).map(([name]) => name));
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

/** Registry consumers must fold every installed package. Early exits are forbidden even in designated aggregators. */
export function registrySearchViolations(root = process.cwd(), program = registryConsumerProgram(root)): string[] {
  const checker = program.getTypeChecker();
  const violations = singletonReadViolations(program);
  const registry = program.getSourceFiles().find(source => source.fileName.endsWith('/sim/level/levelRegistry.ts'));
  const declaration = registry?.statements.find(node => isFunctionDeclaration(node) && node.name?.text === 'levelPackages');
  if (!declaration || !isFunctionDeclaration(declaration) || !declaration.name) return violations;
  const registrySymbol = checker.getSymbolAtLocation(declaration.name);
  const campaign = program.getSourceFiles().find(source => source.fileName.endsWith('/sim/progression/Campaign.ts'));
  const allowedCampaignFolds = new Set((campaign?.statements ?? [])
    .filter(node => isFunctionDeclaration(node) && ['rewardLevels', 'rewardedRunBefore'].includes(node.name?.text ?? ''))
    .map(node => isFunctionDeclaration(node) && node.name ? checker.getSymbolAtLocation(node.name) : undefined)
    .filter((symbol): symbol is ts.Symbol => !!symbol));
  const names = new Set([registrySymbol!.name, ...architectureAliasNames(program)]);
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
        const symbol = memberSymbol(checker, node.expression);
        if (symbol === registrySymbol) {
          const parent = node.parent;
          let allowed = false;
          if (isPropertyAccessExpression(parent) && isCallExpression(parent.parent)) {
            allowed =
              ['map', 'flatMap', 'forEach', 'reduce'].includes(parent.name.text) ||
              (parent.name.text === 'some' && source.fileName.endsWith('/sim/district/continuity.ts'));

          }
          if (isPropertyAccessExpression(parent) && parent.name.text === 'every' && isCallExpression(parent.parent)) {
            const callback = parent.parent.arguments[0];
            allowed = !!callback;
            function captures(child: ts.Node): void {
              if (ts.isBinaryExpression(child) && child.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && child.operatorToken.kind <= ts.SyntaxKind.LastAssignment) {
                const target = checker.getSymbolAtLocation(child.left);
                if (!target?.declarations?.every(declaration => declaration.pos >= callback.pos && declaration.end <= callback.end)) allowed = false;
              }
              ts.forEachChild(child, captures);
            }
            if (callback) captures(callback);
          }
          if (isForOfStatement(parent)) {
            allowed = true;
            function exits(child: ts.Node): void {
              if (isFunctionLike(child)) return;
              if (isReturnStatement(child) || isBreakStatement(child)) allowed = false;
              forEachChild(child, exits);
            }
            exits(parent.statement);
          }
          if (!allowed) violations.push(`${source.fileName}:${node.getStart()}`);
        }
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return violations;
}
