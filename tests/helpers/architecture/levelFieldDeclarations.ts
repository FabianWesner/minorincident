import ts from 'typescript';
import { resolve } from 'node:path';

/** Resolve catalogue paths through the declaration in the named level file. */
export function staleLevelFieldDeclarations(program: ts.Program, keys: readonly string[], root = process.cwd()): string[] {
  const checker = program.getTypeChecker();
  return keys.filter(key => {
    const [file, qualified] = key.split(':');
    if (!file || !qualified) return true;
    const [typeName, ...members] = qualified.split('.');
    const source = program.getSourceFile(resolve(root, file));
    let declaration: ts.InterfaceDeclaration | ts.TypeAliasDeclaration | ts.ClassDeclaration | undefined;
    const visit = (node: ts.Node): void => {
      if ((ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isClassDeclaration(node)) && node.name?.text === typeName) declaration = node;
      ts.forEachChild(node, visit);
    };
    if (source) visit(source);
    if (!declaration || !members.length) return true;
    let type = checker.getTypeAtLocation(declaration);
    for (const [index, member] of members.entries()) {
      const property = checker.getPropertyOfType(checker.getNonNullableType(type), member);
      if (!property) return true;
      if (index === 0 && !property.declarations?.some(item => item.getSourceFile() === source)) return true;
      type = checker.getTypeOfSymbolAtLocation(property, property.valueDeclaration ?? property.declarations?.[0] ?? declaration);
    }
    return false;
  });
}
