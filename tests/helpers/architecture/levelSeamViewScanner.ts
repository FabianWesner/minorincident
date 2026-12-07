import { levelFoldersInPath } from './levelFolder';
import ts from 'typescript';
import * as core from './levelSeamScannerCore';
const { TypeFlags, add, architectureProgram, architectureRootSymbol, callSignature, commandSignature, forEachChild, isCallExpression, isClassDeclaration, isInterfaceDeclaration, isPropertyAccessExpression, memberSymbol, serviceMembers } = core;

/** Commands on class services published by a host are matched by the services' member symbols. */
export function typedHostServiceCommands(
  name: string,
  root = process.cwd(),
  program = architectureProgram(root),
  knownCommands: ReadonlySet<string> = new Set(),
): {
  commands: Map<string, Set<string>>;
  services: Set<string>;
} {
  const checker = program.getTypeChecker();
  const host = program
    .getSourceFiles()
    .flatMap(source => source.statements)
    .find(node => isInterfaceDeclaration(node) && node.name.text === name);
  if (!host) throw new Error(`Missing ${name}`);
  const services = checker.getPropertiesOfType(checker.getTypeAtLocation(host)).flatMap(property => {
    const signature = checker.getTypeOfSymbolAtLocation(property, host).getCallSignatures()[0];
    if (!signature) return [];
    const type = checker.getNonNullableType(checker.getReturnTypeOfSignature(signature));
    const symbol = type.getSymbol();
    return symbol?.declarations?.some(declaration => isClassDeclaration(declaration)) ? [{ name: symbol.name, type }] : [];
  });
  const members = new Map<ts.Symbol, typeof services>();
  for (const service of services)
    for (const member of checker.getPropertiesOfType(service.type))
      members.set(architectureRootSymbol(checker, member), [...(members.get(architectureRootSymbol(checker, member)) ?? []), service]);
  const commands = new Map<string, Set<string>>();
  for (const source of program.getSourceFiles()) {
    const level = levelFoldersInPath(source.fileName, '/src/levels/')[0];
    if (!level) continue;
    const owner = level;
    function visit(node: ts.Node): void {
      if (isCallExpression(node)) {
        const symbol = memberSymbol(checker, node.expression);
        const matches = symbol && members.get(symbol);
        if (matches)
          for (const service of matches) {
            const command = `${service.name}.${symbol!.name}`;
            if (!knownCommands.has(command) && !commandSignature(checker, callSignature(checker, node))) continue;
            if (isPropertyAccessExpression(node.expression)) {
              const receiver = checker.getNonNullableType(checker.getTypeAtLocation(node.expression.expression));
              if (receiver.flags & TypeFlags.Any || !checker.isTypeAssignableTo(receiver, service.type)) continue;
            }
            add(commands, command, owner);
          }
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return { commands, services: new Set(services.map(service => service.name)) };
}

/** Published service-field declarations, shared with the surface-independent ownership guard. */
export function typedServiceFieldSymbols(program = architectureProgram()): ReadonlyMap<ts.Symbol, string> {
  return serviceMembers(program).fields;
}
