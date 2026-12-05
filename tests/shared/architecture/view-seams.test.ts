import { typedHostMembers } from '../../helpers/architecture/levelSeamSurfaceScanner';
import { typedHostServiceCommands } from '../../helpers/architecture/levelSeamViewScanner';
import { flattenedCallables, presentationContractMethods, singleLevelPresentationMethods, singleLevelViewFlags, viewImplementation } from '../../helpers/architecture/viewArchitectureSupport';
import { test } from 'vitest';
import ts from 'typescript';
import * as support from '../../helpers/architecture/architectureSupport';
const { SymbolFlags, architectureProgram, architectureSourceFile, expect, files, forEachChild, hudCapabilities, isArrowFunction, isAsExpression, isClassDeclaration, isFunctionExpression, isIdentifier, isInterfaceDeclaration, isMethodDeclaration, isMethodSignature, isNonNullExpression, isObjectLiteralExpression, isParenthesizedExpression, isPropertyAssignment, isPropertyDeclaration, isSatisfiesExpression, isShorthandPropertyAssignment, isTypeReferenceNode, isVariableStatement, levelViewSeams, registeredPresentations, resolve, sharedLevelCapabilities, singleViewAllowlist } = support;

function levelRegistryUseSites(source: ts.SourceFile): string[] {
  function registryName(name: ts.Node): boolean {
    if (ts.isIdentifier(name) || ts.isStringLiteral(name)) return name.text === 'registry';
    return ts.isComputedPropertyName(name) && registryName(name.expression);
  }
  const methods: string[] = [];
  function visit(node: ts.Node, method?: string): void {
    if (ts.isMethodDeclaration(node) && ts.isIdentifier(node.name)) method = node.name.text;
    const binding = ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent) ? node.parent : undefined;
    const variable = binding?.parent;
    const initializer = variable && ts.isVariableDeclaration(variable) ? variable.initializer : undefined;
    const destructuresThisRegistry = binding && initializer && ts.isPropertyAccessExpression(initializer) &&
      initializer.expression.kind === ts.SyntaxKind.ThisKeyword && initializer.name.text === 'registry';
    const element = node as ts.BindingElement;
    const destructuresThisRegistrySlot = binding && initializer?.kind === ts.SyntaxKind.ThisKeyword &&
      registryName(element.propertyName ?? element.name);
    const bindsThisRegistry = ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && initializer &&
      ts.isPropertyAccessExpression(initializer) && initializer.expression.kind === ts.SyntaxKind.ThisKeyword && initializer.name.text === 'registry';
    const assignmentBinding = ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      node.right.kind === ts.SyntaxKind.ThisKeyword && ts.isObjectLiteralExpression(node.left) &&
      node.left.properties.some(member => (ts.isPropertyAssignment(member) || ts.isShorthandPropertyAssignment(member)) && registryName(member.name));
    const accessesThisRegistry = (ts.isPropertyAccessExpression(node) && node.expression.kind === ts.SyntaxKind.ThisKeyword && node.name.text === 'registry') ||
      (ts.isElementAccessExpression(node) && node.expression.kind === ts.SyntaxKind.ThisKeyword && ts.isStringLiteral(node.argumentExpression) && node.argumentExpression.text === 'registry');
    if ((assignmentBinding || destructuresThisRegistry || destructuresThisRegistrySlot || bindsThisRegistry || accessesThisRegistry) && method !== 'levelViewsFor')
      methods.push(method ?? '<outside method>');
    ts.forEachChild(node, child => visit(child, method));
  }
  visit(source);
  return [...new Set(methods)];
}

test('one-level LevelViewConfig booleans are ratcheted (short justified allowlist only)', () => {
  const singleLevel = singleLevelViewFlags();
  const methods = singleLevelPresentationMethods();
  const actual = [...singleLevel.map(path => `view.${path}`), ...methods.map(path => `presentation.${path}`)].sort();
  expect(Object.values(singleViewAllowlist).every(reason => reason.length > 20 && !reason.includes('\n'))).toBe(true);
  expect(
    actual.filter(path => !singleViewAllowlist[path]),
    'new single-level view exceptions',
  ).toEqual([]);
  expect(
    Object.keys(singleViewAllowlist).filter(path => !actual.includes(path)),
    'remove resolved view exceptions',
  ).toEqual([]);
});

test('registry access outside levelViewsFor is declared and limited to entity-keyed slots', () => {
  expect(Object.values(levelViewSeams).every(seam => seam.dispatch === 'entity' || seam.dispatch === 'level')).toBe(true);
  const source = architectureSourceFile('src/render/game/LevelSceneViews.ts');
  const registryMethods = levelRegistryUseSites(source);
  expect([...new Set(registryMethods)]).toEqual(['vehicleDamageModel']);
  for (const slot of new Set(registryMethods))
    expect(levelViewSeams[`LevelViews.${slot}` as keyof typeof levelViewSeams].dispatch).toBe('entity');
});

test('view seam detector catches registry destructuring and aliases', () => {
  const source = ts.createSourceFile('fixture.ts', `class Views {
    destructured() { const { registry } = this; return registry; }
    renamed() { const { registry: viewRegistry } = this; return viewRegistry; }
    alias() { const registry = this.registry; return registry; }
    nested() { const { L7 } = this.registry; return L7; }
    quoted() { const { 'registry': r } = this; return r; }
    computed() { const { ['registry']: r } = this; return r; }
    assigned() { let r; ({ registry: r } = this); return r; }
  }`, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  expect(levelRegistryUseSites(source)).toEqual(['destructured', 'renamed', 'alias', 'nested', 'quoted', 'computed', 'assigned']);
});

test('one-implementer LevelPresentation methods are ratcheted (short justified allowlist only)', () => {
  const singleLevel = singleLevelPresentationMethods();
  const discovered = new Set(registeredPresentations.flatMap(presentation => [...flattenedCallables(presentation)]));
  expect(
    presentationContractMethods().filter(path => !discovered.has(path)),
    'presentation methods need implementations',
  ).toEqual([]);
  expect(
    singleLevel.filter(path => !singleViewAllowlist[`presentation.${path}`]),
    'new single-implementer presentation methods',
  ).toEqual([]);
});

test('one-caller LevelViewHost commands are declared view seams', () => {
  expect(
    Object.values(levelViewSeams).every(seam => seam.reason.length > 20 && !seam.reason.includes('\n')),
    'view seam entries need a one-line reason',
  ).toBe(true);
  const owners = typedHostMembers('LevelViewHost', process.cwd(), architectureProgram(), true);
  const singleCallers = [...owners]
    .filter(([name, levels]) => levels.size === 1 && !sharedLevelCapabilities[name])
    .map(([name]) => name)
    .sort();
  const declared = Object.keys(levelViewSeams)
    .filter(name => name.startsWith('LevelViewHost.'))
    .sort();
  expect(declared, 'view command catalogue matches every one-caller command').toEqual(singleCallers);
  const hud = typedHostMembers('LevelHudHost');
  const singleHud = [...hud]
    .filter(([name, owners]) => owners.size === 1 && !hudCapabilities[name])
    .map(([name]) => name)
    .sort();
  const declaredHud = Object.keys(levelViewSeams)
    .filter(name => name.startsWith('LevelHudHost.'))
    .sort();
  expect(declaredHud, 'HUD catalogue matches every one-level host member').toEqual(singleHud);
  for (const name of declaredHud)
    expect(levelViewSeams[name as keyof typeof levelViewSeams].levels, `${name} owner`).toEqual(
      [...hud.get(name)!].map(owner => Number(owner.slice(1))),
    );

  for (const name of declared) {
    const owner = [...owners.get(name)!][0];
    expect(levelViewSeams[name as keyof typeof levelViewSeams].levels, `${name} owner`).toEqual([Number(owner.slice(1))]);
  }
});

test('one-caller commands exposed by LevelViewHost services are declared view seams', () => {
  const discovered = typedHostServiceCommands('LevelViewHost', process.cwd(), architectureProgram(), new Set(Object.keys(levelViewSeams)));
  const actual = [...discovered.commands]
    .filter(([name, owners]) => owners.size === 1 && !sharedLevelCapabilities[name])
    .map(([name]) => name)
    .sort();
  const declared = Object.keys(levelViewSeams)
    .filter(name => [...discovered.services].some(service => name.startsWith(`${service}.`)))
    .sort();
  expect(declared, 'one-caller view service commands match the catalogue').toEqual(actual);
  for (const name of declared)
    expect(levelViewSeams[name as keyof typeof levelViewSeams].levels, `${name} owner`).toEqual(
      [...discovered.commands.get(name)!].map(owner => Number(owner.slice(1))),
    );
});

test('one-implementer LevelView class slots are declared view seams', () => {
  const contractFile = 'src/render/levelView.ts';
  const contractSource = architectureSourceFile(contractFile);
  const contract = contractSource.statements.find(
    node => isInterfaceDeclaration(node) && node.name.text === 'LevelView',
  ) as ts.InterfaceDeclaration;
  const slotNames = new Set(
    contract.members.flatMap(member => (isMethodSignature(member) && member.name && isIdentifier(member.name) ? [member.name.text] : [])),
  );
  const program = architectureProgram();
  const checker = program.getTypeChecker();
  const resolvedContract = program
    .getSourceFile(resolve(contractFile))!
    .statements.find(node => isInterfaceDeclaration(node) && node.name.text === 'LevelView') as ts.InterfaceDeclaration;
  const contractSymbol = checker.getSymbolAtLocation(resolvedContract.name);
  const contractType = checker.getTypeAtLocation(resolvedContract);
  const owners = new Map<string, Set<string>>();
  const implementations = new Map<string, Set<string>>();
  for (const file of files('src/levels')) {
    const level = file.match(/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const ownerLevel = level;
    const source = program.getSourceFile(resolve(file))!;
    function record(name: string, value: ts.Node): void {
      const users = owners.get(name) ?? new Set<string>();
      users.add(ownerLevel);
      owners.set(name, users);
      const implementation = viewImplementation(checker, value);
      const ids = implementations.get(name) ?? new Set<string>();
      ids.add(`${implementation.getSourceFile().fileName}:${implementation.pos}`);
      implementations.set(name, ids);
    }
    function walk(node: ts.Node): void {
      if (
        isMethodDeclaration(node) &&
        isObjectLiteralExpression(node.parent) &&
        node.name &&
        isIdentifier(node.name) &&
        slotNames.has(node.name.text)
      ) {
        record(node.name.text, node);
      }
      if (
        isPropertyAssignment(node) &&
        isIdentifier(node.name) &&
        slotNames.has(node.name.text) &&
        checker.getTypeAtLocation(node.initializer).getCallSignatures().length > 0 &&
        (isArrowFunction(node.initializer) ||
          isFunctionExpression(node.initializer) ||
          isIdentifier(node.initializer) ||
          isParenthesizedExpression(node.initializer) ||
          isAsExpression(node.initializer) ||
          isNonNullExpression(node.initializer))
      ) {
        record(node.name.text, node.initializer);
      }
      if (isShorthandPropertyAssignment(node) && slotNames.has(node.name.text) &&
        checker.getTypeAtLocation(node.name).getCallSignatures().length > 0) record(node.name.text, node.name);
      if (
        isClassDeclaration(node) &&
        (checker.isTypeAssignableTo(checker.getTypeAtLocation(node), contractType) ||
          node.heritageClauses?.some(clause =>
            clause.types.some(type => {
              let symbol = checker.getSymbolAtLocation(type.expression);
              if (symbol?.flags && symbol.flags & SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
              return symbol === contractSymbol;
            }),
          ))
      ) {
        for (const member of node.members) {
          if (!member.name || !isIdentifier(member.name) || !slotNames.has(member.name.text)) continue;
          if (isMethodDeclaration(member)) record(member.name.text, member);
          else if (
            isPropertyDeclaration(member) &&
            member.initializer &&
            checker.getTypeAtLocation(member.initializer).getCallSignatures().length
          )
            record(member.name.text, member.initializer);
        }
      }
      forEachChild(node, walk);
    }
    walk(source);
  }
  const singleImplementers = [...owners]
    .filter(([name, levels]) => levels.size === 1 || implementations.get(name)?.size === 1)
    .map(([name]) => `LevelView.${name}`)
    .sort();
  const declared = Object.keys(levelViewSeams)
    .filter(name => name.startsWith('LevelView.'))
    .sort();
  expect(declared, 'view slot catalogue matches every one-implementer class slot').toEqual(singleImplementers);
  for (const name of declared) {
    const levels = [...owners.get(name.slice('LevelView.'.length))!].map(owner => Number(owner.slice(1))).sort((a, b) => a - b);
    expect(levelViewSeams[name as keyof typeof levelViewSeams].levels, `${name} owner`).toEqual(levels);
  }
});

test('one-implementer LevelViews registry slots are declared view seams', () => {
  const program = architectureProgram();
  const checker = program.getTypeChecker();
  const contractFile = architectureSourceFile('src/render/levelView.ts');
  const contract = contractFile.statements.find(node => isInterfaceDeclaration(node) && node.name.text === 'LevelViews')!;
  const contractSymbol = checker.getSymbolAtLocation((contract as ts.InterfaceDeclaration).name);
  const owners = new Map<string, Set<string>>();
  const implementations = new Map<string, Set<string>>();
  for (const file of files('src/levels')) {
    const level = file.match(/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const ownerLevel = level;
    const source = program.getSourceFile(resolve(file))!;
    for (const statement of source.statements) {
      if (!isVariableStatement(statement)) continue;
      for (const declaration of statement.declarationList.declarations) {
        const initializer = declaration.initializer;
        const type = declaration.type ?? (initializer && isSatisfiesExpression(initializer) ? initializer.type : undefined);
        if (!type || !isTypeReferenceNode(type) || !initializer) continue;
        let typeSymbol = checker.getSymbolAtLocation(type.typeName);
        if (typeSymbol?.flags && typeSymbol.flags & SymbolFlags.Alias) typeSymbol = checker.getAliasedSymbol(typeSymbol);
        if (typeSymbol !== contractSymbol) continue;
        for (const property of checker.getPropertiesOfType(checker.getTypeAtLocation(initializer))) {
          const users = owners.get(property.name) ?? new Set<string>();
          users.add(ownerLevel);
          owners.set(property.name, users);
          const declaration = property.valueDeclaration ?? property.declarations?.[0];
          if (!declaration) throw new Error(`Cannot resolve LevelViews.${property.name} in ${file}`);
          const value: ts.Node = isPropertyAssignment(declaration)
            ? declaration.initializer
            : isShorthandPropertyAssignment(declaration)
              ? declaration.name
              : declaration;
          const implementation = viewImplementation(checker, value);
          const ids = implementations.get(property.name) ?? new Set<string>();
          ids.add(`${implementation.getSourceFile().fileName}:${implementation.pos}`);
          implementations.set(property.name, ids);
        }
      }
    }
  }
  const singleImplementers = [...owners]
    .filter(([name, levels]) => levels.size === 1 || implementations.get(name)?.size === 1)
    .map(([name]) => `LevelViews.${name}`)
    .sort();
  const declared = Object.keys(levelViewSeams)
    .filter(name => name.startsWith('LevelViews.'))
    .sort();
  expect(declared, 'LevelViews catalogue matches every one-implementer registry slot').toEqual(singleImplementers);
  for (const name of declared) {
    const levels = [...owners.get(name.slice('LevelViews.'.length))!].map(owner => Number(owner.slice(1))).sort((a, b) => a - b);
    expect(levelViewSeams[name as keyof typeof levelViewSeams].levels, `${name} owner`).toEqual(levels);
  }
});
