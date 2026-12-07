import { levelFoldersInPath } from './levelFolder';
import ts from 'typescript';
import * as core from './levelSeamScannerCore';
const { SyntaxKind, TypeFlags, architectureProgram, architectureSymbol, controllerSurfaces, forEachChild, isArrowFunction, isAsExpression, isCallExpression, isClassDeclaration, isFunctionDeclaration, isFunctionLike, isIdentifier, isInterfaceDeclaration, isMethodDeclaration, isNonNullExpression, isObjectLiteralExpression, isParenthesizedExpression, isPropertyAccessExpression, isPropertyAssignment, isPropertyDeclaration, isReturnStatement, isShorthandPropertyAssignment, isStringLiteral, isVariableDeclaration } = core;

/** A declared owner policy must be implemented in its owning level, rather than wrapping a shared special case. */
export function typedInterfaceImplementers(
  name: string,
  root = process.cwd(),
  program = architectureProgram(root),
): { owners: Set<string>; outsideLevels: string[] } {
  const checker = program.getTypeChecker();
  const contract = program
    .getSourceFiles()
    .flatMap(source => source.statements)
    .find(node => isInterfaceDeclaration(node) && node.name.text === name);
  if (!contract || !isInterfaceDeclaration(contract)) throw new Error(`Missing ${name}`);
  const symbol = checker.getSymbolAtLocation(contract.name);
  const owners = new Set<string>();
  const outsideLevels: string[] = [];
  for (const source of program.getSourceFiles()) {
    if (!source.fileName.includes('/src/')) continue;
    function visit(node: ts.Node): void {
      if (
        isClassDeclaration(node) &&
        node.heritageClauses?.some(
          clause =>
            clause.token === SyntaxKind.ImplementsKeyword &&
            clause.types.some(type => architectureSymbol(checker, type.expression) === symbol),
        )
      ) {
        const level = levelFoldersInPath(source.fileName, '/src/levels/')[0];
        if (level) owners.add(level);
        else outsideLevels.push(source.fileName);
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return { owners, outsideLevels };
}

/** Discover per-member owners from concrete classes implementing a contract. */
export function typedInterfaceMemberOwners(
  name: string,
  root = process.cwd(),
  program = architectureProgram(root),
): Map<string, Set<string>> {
  const checker = program.getTypeChecker();
  const contract = program.getSourceFiles().flatMap(source => source.statements).find(node => isInterfaceDeclaration(node) && node.name.text === name);
  if (!contract || !isInterfaceDeclaration(contract)) throw new Error(`Missing ${name}`);
  const contractSymbol = checker.getSymbolAtLocation(contract.name);
  const owners = new Map<string, Set<string>>();
  for (const source of program.getSourceFiles()) {
    const level = levelFoldersInPath(source.fileName, '/src/levels/')[0];
    if (!level) continue;
    const owner = level;
    function visit(node: ts.Node): void {
      if (isClassDeclaration(node) && node.heritageClauses?.some(clause => clause.token === SyntaxKind.ImplementsKeyword && clause.types.some(type => architectureSymbol(checker, type.expression) === contractSymbol))) {
        const type = checker.getTypeAtLocation(node);
        for (const property of checker.getPropertiesOfType(type)) {
          const declaration = property.valueDeclaration ?? property.declarations?.[0];
          if (!declaration || declaration.getSourceFile() !== source) continue;
          const set = owners.get(property.name) ?? new Set<string>();
          set.add(owner);
          owners.set(property.name, set);
        }
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return owners;
}

/** Resolve the concrete members a level supplies to a nested policy, following typed factory/helper returns. */
export function typedNestedPolicyMemberOwners(
  contractName: string,
  propertyName: string,
  root = process.cwd(),
  program = architectureProgram(root),
): Map<string, Set<string>> {
  const checker = program.getTypeChecker();
  const contract = program.getSourceFiles().flatMap(source => source.statements).find(node => isInterfaceDeclaration(node) && node.name.text === contractName);
  if (!contract || !isInterfaceDeclaration(contract)) throw new Error(`Missing ${contractName}`);
  const contractSymbol = checker.getSymbolAtLocation(contract.name);
  const policy = checker.getPropertiesOfType(checker.getTypeAtLocation(contract)).find(property => property.name === propertyName);
  if (!policy) throw new Error(`Missing ${contractName}.${propertyName}`);
  const policyType = checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(policy, contract));
  const declared = new Set(checker.getPropertiesOfType(policyType).map(property => property.name));
  const result = new Map<string, Set<string>>();

  function returned(expression: ts.Expression, seen = new Set<ts.Node>()): Set<string> {
    if (seen.has(expression)) return new Set();
    seen.add(expression);
    if (ts.isParenthesizedExpression(expression) || isAsExpression(expression) || isNonNullExpression(expression))
      return returned(expression.expression, seen);
    if (isObjectLiteralExpression(expression)) {
      const members = new Set<string>();
      for (const member of expression.properties) {
        if (isPropertyAssignment(member) || isShorthandPropertyAssignment(member) || isMethodDeclaration(member)) {
          if (isIdentifier(member.name) || isStringLiteral(member.name)) members.add(member.name.text);
          if (isPropertyAssignment(member) && isObjectLiteralExpression(member.initializer))
            for (const nested of returned(member.initializer, new Set(seen))) members.add(nested);
        } else if (ts.isSpreadAssignment(member)) {
          for (const nested of returned(member.expression, new Set(seen))) members.add(nested);
        }
      }
      return members;
    }
    if (isCallExpression(expression)) {
      const signature = checker.getResolvedSignature(expression);
      const declaration = signature?.declaration;
      if (declaration && (isFunctionDeclaration(declaration) || isMethodDeclaration(declaration) || isArrowFunction(declaration))) {
        const body = declaration.body;
        if (body && !ts.isBlock(body)) return returned(body, seen);
        const members = new Set<string>();
        if (body) {
          function visit(node: ts.Node): void {
            if (isReturnStatement(node) && node.expression)
              for (const member of returned(node.expression, new Set(seen))) members.add(member);
            else forEachChild(node, visit);
          }
          visit(body);
        }
        return members;
      }
    }
    const symbol = checker.getSymbolAtLocation(expression);
    const declaration = symbol?.valueDeclaration;
    if (declaration && isVariableDeclaration(declaration) && declaration.initializer)
      return returned(declaration.initializer, seen);
    return new Set();
  }

  for (const source of program.getSourceFiles()) {
    const level = levelFoldersInPath(source.fileName, '/src/levels/')[0];
    if (!level) continue;
    const owner = level;
    function visit(node: ts.Node): void {
      if (isClassDeclaration(node) && node.heritageClauses?.some(clause => clause.token === SyntaxKind.ImplementsKeyword && clause.types.some(type => architectureSymbol(checker, type.expression) === contractSymbol))) {
        for (const member of node.members) {
          if (!isPropertyDeclaration(member) || !member.name || member.name.getText() !== propertyName || !member.initializer) continue;
          for (const name of returned(member.initializer)) if (declared.has(name)) {
            const owners = result.get(name) ?? new Set<string>(); owners.add(owner); result.set(name, owners);
          }
        }
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return result;
}

/** Resolve each explicit world-flag answer on classes implementing the controller contract. */
export function typedWorldFlagOwners(program = architectureProgram()): Map<string, Set<string>> {
  const checker = program.getTypeChecker();
  const result = new Map<string, Set<string>>();
  const contract = program.getSourceFiles().flatMap(source => source.statements).find(node => isInterfaceDeclaration(node) && node.name.text === 'LevelController');
  if (!contract || !isInterfaceDeclaration(contract)) throw new Error('Missing LevelController');
  const symbol = checker.getSymbolAtLocation(contract.name);
  for (const source of program.getSourceFiles()) {
    const level = levelFoldersInPath(source.fileName, '/src/levels/')[0];
    if (!level) continue;
    const owner = level;
    function visit(node: ts.Node): void {
      if (isClassDeclaration(node) && node.heritageClauses?.some(clause => clause.token === SyntaxKind.ImplementsKeyword && clause.types.some(type => architectureSymbol(checker, type.expression) === symbol))) {
        for (const member of node.members) {
          if (!isMethodDeclaration(member) || member.name.getText() !== 'worldFlag') continue;
          function cases(child: ts.Node): void {
            if (ts.isCaseClause(child) && isStringLiteral(child.expression)) {
              const owners = result.get(child.expression.text) ?? new Set<string>();
              owners.add(owner);
              result.set(child.expression.text, owners);
            }
            forEachChild(child, cases);
          }
          cases(member);
        }
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return result;
}

/** Count non-default LevelPackage members from typed package object literals. */
export function typedLevelPackageMemberOwners(root = process.cwd(), program = architectureProgram(root)): Map<string, Set<string>> {
  const checker = program.getTypeChecker();
  const result = new Map<string, Set<string>>();
  for (const source of program.getSourceFiles()) {
    const level = levelFoldersInPath(source.fileName, '/src/levels/')[0];
    if (!level) continue;
    const owner = level;
    function visit(node: ts.Node): void {
      if (isObjectLiteralExpression(node)) {
        const contextual = checker.getContextualType(node);
        if (contextual?.getSymbol()?.name === 'LevelPackage') for (const property of node.properties) {
          if (!(isPropertyAssignment(property) || isShorthandPropertyAssignment(property) || isMethodDeclaration(property)) || !(isIdentifier(property.name) || isStringLiteral(property.name))) continue;
          const memberName = property.name.text;
          const owners = result.get(memberName) ?? new Set<string>();
          owners.add(owner);
          result.set(memberName, owners);
        }
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return result;
}

/** Resolve concrete supplied paths through aliases, spreads and called object factories. */
function suppliedObjectPaths(checker: ts.TypeChecker, expression: ts.Expression, seen = new Set<ts.Node>()): Set<string> {
  if (seen.has(expression)) return new Set();
  seen.add(expression);
  if (isParenthesizedExpression(expression) || isAsExpression(expression) || isNonNullExpression(expression) || ts.isSatisfiesExpression(expression))
    return suppliedObjectPaths(checker, expression.expression, seen);
  const paths = new Set<string>();
  if (isObjectLiteralExpression(expression)) {
    for (const property of expression.properties) {
      if (ts.isSpreadAssignment(property)) {
        for (const path of suppliedObjectPaths(checker, property.expression, new Set(seen))) paths.add(path);
      } else if (property.name && (isIdentifier(property.name) || isStringLiteral(property.name))) {
        const name = property.name.text;
        paths.add(name);
        const value = isPropertyAssignment(property) ? property.initializer : isShorthandPropertyAssignment(property) ? property.name : undefined;
        if (value) for (const child of suppliedObjectPaths(checker, value, new Set(seen))) paths.add(`${name}.${child}`);
      }
    }
    return paths;
  }
  if (isCallExpression(expression)) {
    const declaration = checker.getResolvedSignature(expression)?.declaration;
    if (declaration && (isFunctionDeclaration(declaration) || isArrowFunction(declaration) || isMethodDeclaration(declaration) || ts.isFunctionExpression(declaration))) {
      const body = declaration.body;
      if (body && !ts.isBlock(body)) return suppliedObjectPaths(checker, body, seen);
      function returns(node: ts.Node): void {
        if (isReturnStatement(node) && node.expression) {
          for (const path of suppliedObjectPaths(checker, node.expression, new Set(seen))) paths.add(path);
        } else if (!isFunctionLike(node)) forEachChild(node, returns);
      }
      if (body) returns(body);
    }
    return paths;
  }
  const symbol = architectureSymbol(checker, isPropertyAccessExpression(expression) ? expression.name : expression);
  const declaration = symbol?.valueDeclaration;
  if (declaration && (isVariableDeclaration(declaration) || isPropertyAssignment(declaration) || isPropertyDeclaration(declaration)) && declaration.initializer)
    return suppliedObjectPaths(checker, declaration.initializer, seen);
  return paths;
}

/** Count package-supplied campaign members, including aliases, method syntax and factory spreads. */
export function typedLevelCampaignMemberOwners(root = process.cwd(), program = architectureProgram(root)): Map<string, Set<string>> {
  const checker = program.getTypeChecker();
  const result = new Map<string, Set<string>>();
  const contract = program.getSourceFiles().flatMap(source => source.statements).find(node => isInterfaceDeclaration(node) && node.name.text === 'LevelCampaign');
  if (!contract) throw new Error('Missing LevelCampaign');
  const type = checker.getTypeAtLocation(contract);
  const callablePaths = new Set(controllerSurfaces(checker, type));
  const direct = new Set(type.getProperties().map(property => property.name));
  // Nested records expose boolean decisions beside their callable members (a campaign autosave switch).
  const booleanPath = (path: string): boolean => {
    let current = type;
    for (const part of path.split('.')) {
      const property = checker.getNonNullableType(current).getProperty(part);
      if (!property) return false;
      current = checker.getTypeOfSymbolAtLocation(property, property.valueDeclaration ?? contract!);
    }
    return Boolean(checker.getNonNullableType(current).flags & TypeFlags.BooleanLike);
  };
  for (const source of program.getSourceFiles()) {
    const level = levelFoldersInPath(source.fileName, '/src/levels/')[0];
    if (!level) continue;
    const owner = level;
    function visit(node: ts.Node): void {
      if (isObjectLiteralExpression(node) && checker.getContextualType(node)?.getSymbol()?.name === 'LevelCampaign') {
        for (const path of suppliedObjectPaths(checker, node)) {
          if (path.includes('.') ? !callablePaths.has(path) && !booleanPath(path) : !direct.has(path)) continue;
          const owners = result.get(path) ?? new Set<string>(); owners.add(owner); result.set(path, owners);
        }
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return result;
}
