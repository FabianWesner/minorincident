import ts from 'typescript';

/** Find shared entity component fields written by exactly one level and read by shared code. */
export function entityFieldWriters(program: ts.Program): Map<string, Set<string>> {
  const checker = program.getTypeChecker();
  const source = program.getSourceFiles().find(file => file.fileName.replaceAll('\\', '/').endsWith('src/sim/world/types.ts'));
  const entity = source?.statements.find(node => ts.isInterfaceDeclaration(node) && node.name.text === 'EntitySnapshot');
  if (!entity) throw new Error('EntitySnapshot is missing');
  const fields = new Map<ts.Symbol, string>();
  for (const component of checker.getPropertiesOfType(checker.getTypeAtLocation(entity))) {
    const componentDeclaration = component.valueDeclaration ?? component.declarations?.[0];
    if (componentDeclaration?.getSourceFile() === source) fields.set(component, `entity.${component.name}`);
    const type = checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(component, entity));
    for (const field of checker.getPropertiesOfType(type)) {
      const decl = field.valueDeclaration ?? field.declarations?.[0];
      if (decl && /(?:^|\/)src\/(?:sim|core|data|content|physics)\//.test(decl.getSourceFile().fileName.replaceAll('\\', '/')))
        fields.set(field, `${component.name}.${field.name}`);
    }
  }
  const writers = new Map<string, Set<string>>(), readers = new Set<string>();
  for (const file of program.getSourceFiles()) {
    const path = file.fileName.replaceAll('\\', '/');
    const level = path.match(/(?:^|\/)src\/levels\/(L\d+)\//)?.[1];
    const shared = /(?:^|\/)src\/(?:sim|render|ui|audio)\//.test(path);
    if (!level && !shared) continue;
    function recordWrite(key: string): void {
      if (!level) return;
      const owners = writers.get(key) ?? new Set<string>();
      owners.add(level);
      writers.set(key, owners);
    }
    function visit(node: ts.Node): void {
      if (shared && ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
        const name = node.propertyName ?? node.name;
        if (ts.isIdentifier(name) || ts.isStringLiteral(name)) {
          const symbol = checker.getPropertyOfType(checker.getNonNullableType(checker.getTypeAtLocation(node.parent)), name.text);
          const key = symbol && fields.get(symbol);
          if (key) readers.add(key);
        }
      }
      if (ts.isObjectLiteralExpression(node)) {
        const parent = node.parent;
        const assignTarget = ts.isCallExpression(parent) && parent.arguments.indexOf(node) > 0 &&
          ts.isPropertyAccessExpression(parent.expression) && parent.expression.expression.getText(file) === 'Object' &&
          parent.expression.name.text === 'assign' ? parent.arguments[0] : undefined;
        const type = assignTarget ? checker.getNonNullableType(checker.getTypeAtLocation(assignTarget)) : checker.getContextualType(node);
        if (type) for (const property of node.properties) {
          if (!property.name || !(ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))) continue;
          const symbol = checker.getPropertyOfType(checker.getNonNullableType(type), property.name.text);
          const key = symbol && fields.get(symbol);
          if (key) recordWrite(key);
        }
      }
      if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
        const name = ts.isPropertyAccessExpression(node) ? node.name : node.argumentExpression;
        const symbol = name && checker.getSymbolAtLocation(name);
        const key = symbol && fields.get(symbol);
        if (key) {
          const parent = node.parent;
          const assignment = ts.isBinaryExpression(parent) && parent.left === node && parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment;
          const update = (ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent)) &&
            (parent.operator === ts.SyntaxKind.PlusPlusToken || parent.operator === ts.SyntaxKind.MinusMinusToken);
          const write = assignment || ts.isDeleteExpression(parent) || update;
          if (write) recordWrite(key);
          if (shared && (!write || update || (assignment && parent.operatorToken.kind !== ts.SyntaxKind.EqualsToken))) readers.add(key);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(file);
  }
  return new Map([...writers].filter(([key, owners]) => owners.size === 1 && readers.has(key)));
}

/** Return the undeclared single-level fields, including owner mismatches. */
export function undeclaredEntityFields(
  writers: ReadonlyMap<string, Set<string>>,
  seams: Readonly<Record<string, { readonly levels: readonly number[] }>>,
): string[] {
  return [...writers].flatMap(([field, owners]) => {
    const declared = seams[field]?.levels.map(level => `L${level}`).sort();
    return declared?.join(',') === [...owners].sort().join(',') ? [] : [field];
  }).sort();
}
