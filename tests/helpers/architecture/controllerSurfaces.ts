import ts from 'typescript';

/** Discover every nested callable surface from a controller contract, including aliases and inherited members. */
export function controllerSurfaces(checker: ts.TypeChecker, root: ts.Type): string[] {
  const paths: string[] = [];
  function walk(type: ts.Type, path: string, seen: Set<ts.Type>): void {
    type = checker.getNonNullableType(type);
    if (type.isUnion()) {
      for (const variant of type.types) walk(variant, path, seen);
      return;
    }
    if (type.getCallSignatures().length) {
      paths.push(path);
      return;
    }
    if (!(type.flags & ts.TypeFlags.Object) || seen.has(type) || checker.isArrayType(type) || checker.isTupleType(type)) return;
    for (const property of type.getProperties()) {
      const declaration = property.valueDeclaration ?? property.declarations?.[0];
      if (declaration)
        walk(checker.getTypeOfSymbolAtLocation(property, declaration), path ? `${path}.${property.name}` : property.name, new Set(seen).add(type));
    }
  }
  walk(root, '', new Set());
  return [...new Set(paths)].sort();
}
