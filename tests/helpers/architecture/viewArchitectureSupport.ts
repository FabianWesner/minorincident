import ts from 'typescript';
import { booleanRulePaths } from './levelPolicyImplementations';
import { architectureSourceFile } from './architectureProgram';
import { defaultViewConfig, type LevelViewConfig } from '../../../src/presentation/levelViewConfig';
import { registeredPresentations } from './architectureSupport';
const { isInterfaceDeclaration, isPropertySignature, isIdentifier, isTypeReferenceNode, isMethodSignature, isParenthesizedExpression, isAsExpression, isNonNullExpression, isShorthandPropertyAssignment, isVariableDeclaration, SymbolFlags } = ts;

export function flattenedBooleans(value: unknown, prefix = '', output = new Map<string, boolean>()): Map<string, boolean> {
  if (!value || typeof value !== 'object') return output;
  for (const [key, child] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof child === 'boolean') output.set(path, child);
    else flattenedBooleans(child, path, output);
  }
  return output;
}

export function flattenedCallables(value: unknown, prefix = '', output = new Set<string>()): Set<string> {
  if (!value || typeof value !== 'object') return output;
  for (const [key, child] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof child === 'function') output.add(path);
    else if (child && typeof child === 'object') flattenedCallables(child, path, output);
  }
  return output;
}

export function singleLevelViewFlags(): string[] {
  const paths = [...booleanRulePaths(process.cwd(), 'src/presentation/levelViewConfig.ts', 'LevelViewConfig')];
  const views = registeredPresentations.map(presentation => {
    const merged = Object.fromEntries(
      Object.entries(defaultViewConfig).map(([group, defaults]) => [
        group,
        { ...defaults, ...(presentation.config?.[group as keyof LevelViewConfig] ?? {}) },
      ]),
    );
    return flattenedBooleans(merged);
  });
  return paths
    .filter(path => {
      const counts = [false, true].map(expected => views.filter(view => view.get(path) === expected).length);
      return counts.includes(1);
    })
    .sort();
}

export function singleLevelPresentationMethods(): string[] {
  const counts = new Map<string, number>();
  for (const presentation of registeredPresentations)
    for (const method of flattenedCallables(presentation)) counts.set(method, (counts.get(method) ?? 0) + 1);
  return [...counts]
    .filter(([, count]) => count === 1)
    .map(([path]) => path)
    .sort();
}

export function presentationContractMethods(): string[] {
  const file = 'src/presentation/levelPresentation.ts';
  const source = architectureSourceFile(file);
  const interfaces = new Map(source.statements.filter(isInterfaceDeclaration).map(node => [node.name.text, node]));
  const root = interfaces.get('LevelPresentation')!;
  return root.members.flatMap(group => {
    if (!isPropertySignature(group) || !group.name || !isIdentifier(group.name) || group.name.text === 'config') return [];
    if (!group.type || !isTypeReferenceNode(group.type) || !isIdentifier(group.type.typeName))
      throw new Error('Unsupported presentation group');
    const contract = interfaces.get(group.type.typeName.text);
    if (!contract) throw new Error(`Missing presentation contract ${group.type.typeName.text}`);
    return contract.members.map(member => {
      if (!isMethodSignature(member) || !isIdentifier(member.name)) throw new Error('Unsupported presentation member');
      return `${group.name!.getText(source)}.${member.name.text}`;
    });
  });
}

export function viewImplementation(checker: ts.TypeChecker, value: ts.Node): ts.Node {
  let implementation = value;
  const visited = new Set<ts.Node>();
  while (!visited.has(implementation)) {
    visited.add(implementation);
    if (isParenthesizedExpression(implementation) || isAsExpression(implementation) || isNonNullExpression(implementation)) {
      implementation = implementation.expression;
      continue;
    }
    if (!isIdentifier(implementation)) break;
    let symbol = isShorthandPropertyAssignment(implementation.parent)
      ? checker.getShorthandAssignmentValueSymbol(implementation.parent)
      : checker.getSymbolAtLocation(implementation);
    if (symbol?.flags && symbol.flags & SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
    const declaration = symbol?.valueDeclaration ?? symbol?.declarations?.[0];
    if (!declaration) break;
    implementation = isVariableDeclaration(declaration) && declaration.initializer ? declaration.initializer : declaration;
  }
  return implementation;
}

