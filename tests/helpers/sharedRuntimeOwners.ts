import ts from 'typescript';
import { architectureProgram, architectureRootSymbol, architectureSymbol } from './architectureProgram';

/** All declared shared record members written by packages and read by shared code.
 * Receiver types resolve accessor results, collection lookups and aliases without an accessor-name allowlist.
 */
export function sharedRuntimeOwners(program = architectureProgram()): Map<string, Set<string>> {
  const checker = program.getTypeChecker();
  const fields = new Map<ts.Symbol, string>();
  for (const source of program.getSourceFiles()) {
    if (!/\/src\/(?:sim|data|core|content|physics)\//.test(source.fileName)) continue;
    function declarations(node: ts.Node): void {
      if ((ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) && node.name) {
        const type = checker.getTypeAtLocation(node);
        for (const member of checker.getPropertiesOfType(type)) {
          const declaration = member.valueDeclaration ?? member.declarations?.[0];
          if (!declaration || checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(member, declaration)).getCallSignatures().length) continue;
          const symbol = architectureRootSymbol(checker, member);
          if (!fields.has(symbol)) fields.set(symbol, `${node.name.text}.${member.name}`);
        }
      }
      ts.forEachChild(node, declarations);
    }
    declarations(source);
  }
  const writers = new Map<ts.Symbol, Set<string>>();
  const readers = new Set<ts.Symbol>();
  for (const source of program.getSourceFiles()) {
    if (!source.fileName.includes('/src/')) continue;
    const level = source.fileName.match(/\/src\/levels\/(L\d+)\//)?.[1];
    function visit(node: ts.Node): void {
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
        if (symbol && fields.has(symbol)) {
          const parent = node.parent;
          const assignment = ts.isBinaryExpression(parent) && parent.left === node && parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment;
          const update = (ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent)) && [ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken].includes(parent.operator);
          if (level && (assignment || update || ts.isDeleteExpression(parent))) {
            const owners = writers.get(symbol) ?? new Set<string>(); owners.add(level); writers.set(symbol, owners);
          } else if (!level) readers.add(symbol);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  return new Map([...writers].filter(([symbol]) => readers.has(symbol)).map(([symbol, owners]) => [fields.get(symbol)!, owners]));
}
