/** Reconstruct indexed literal unions in the rules contract's import scope using the shared checker. */
import ts from 'typescript';
import { resolve } from 'node:path';

export function importClosure(program: ts.Program, entry: string): Set<string> {
  const seen = new Set<string>();
  const pending = [resolve(entry)];
  const options = program.getCompilerOptions();
  for (const name of ts.getAutomaticTypeDirectiveNames(options, ts.sys)) {
    const target = ts.resolveTypeReferenceDirective(name, undefined, options, ts.sys).resolvedTypeReferenceDirective;
    if (target?.resolvedFileName) pending.push(resolve(target.resolvedFileName));
  }
  const cache = ts.createModuleResolutionCache(process.cwd(), path => path, program.getCompilerOptions());
  while (pending.length) {
    const file = pending.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = program.getSourceFile(file);
    if (!source) continue;
    const references = ts.preProcessFile(source.text, true, true);
    for (const reference of references.importedFiles) {
      const target = ts.resolveModuleName(reference.fileName, file, program.getCompilerOptions(), ts.sys, cache).resolvedModule;
      if (target?.resolvedFileName) pending.push(resolve(target.resolvedFileName));
    }
    for (const reference of references.referencedFiles) pending.push(resolve(file, '..', reference.fileName));
    for (const reference of references.typeReferenceDirectives) {
      const target = ts.resolveTypeReferenceDirective(reference.fileName, file, options, ts.sys).resolvedTypeReferenceDirective;
      if (target?.resolvedFileName) pending.push(resolve(target.resolvedFileName));
    }
  }
  return seen;
}

function augmentation(node: ts.Node): boolean {
  for (let parent = node.parent; parent; parent = parent.parent)
    if (ts.isModuleDeclaration(parent) && ts.isStringLiteral(parent.name)) return true;
  return false;
}

function literalValues(type: ts.Type, checker: ts.TypeChecker, booleans: boolean): Set<string> | undefined {
  const values = new Set<string>();
  for (const item of type.isUnion() ? type.types : [type]) {
    if (item.flags & ts.TypeFlags.StringLiteral) values.add(`string:${(item as ts.StringLiteralType).value}`);
    else if (item.flags & ts.TypeFlags.NumberLiteral) values.add(`number:${(item as ts.NumberLiteralType).value}`);
    else if (item.flags & ts.TypeFlags.Null) values.add('null');
    else if (item.flags & ts.TypeFlags.Undefined) values.add('undefined');
    else if (booleans && item.flags & ts.TypeFlags.BooleanLiteral) values.add(`boolean:${checker.typeToString(item)}`);
    else if (booleans && item.flags & ts.TypeFlags.Boolean) {
      values.add('boolean:true');
      values.add('boolean:false');
    } else if (!(item.flags & ts.TypeFlags.Never)) return undefined;
  }
  return values;
}

function literalType(checker: ts.TypeChecker, value: string): ts.Type {
  if (value.startsWith('string:')) return checker.getStringLiteralType(value.slice(7));
  if (value.startsWith('number:')) return checker.getNumberLiteralType(Number(value.slice(7)));
  if (value === 'null') return checker.getNullType();
  if (value === 'undefined') return checker.getUndefinedType();
  return value === 'boolean:true' ? checker.getTrueType() : checker.getFalseType();
}

function resolveBinding(checker: ts.TypeChecker, node: ts.TypeNode, bindings: ReadonlyMap<ts.Symbol, ts.TypeNode>): ts.TypeNode {
  const seen = new Set<ts.TypeNode>();
  while (ts.isTypeReferenceNode(node) && !seen.has(node)) {
    seen.add(node);
    const symbol = checker.getSymbolAtLocation(node.typeName);
    const bound = symbol && bindings.get(symbol);
    if (!bound) break;
    node = bound;
  }
  return node;
}

function indexedMembers(
  checker: ts.TypeChecker,
  node: ts.IndexedAccessTypeNode,
  bindings: ReadonlyMap<ts.Symbol, ts.TypeNode>,
  scope: () => ReadonlySet<string>,
  booleans: boolean,
  collectObjects: boolean,
): { values: Set<string>; objects: Set<ts.Type>; exclusions: number } | undefined {
  const index = resolveBinding(checker, node.indexType, bindings);
  if (!ts.isLiteralTypeNode(index) || !ts.isStringLiteral(index.literal)) return undefined;
  const target = checker.getTypeFromTypeNode(resolveBinding(checker, node.objectType, bindings));
  const result = { values: new Set<string>(), objects: new Set<ts.Type>(), exclusions: 0 };
  for (const member of target.isUnion() ? target.types : [target]) {
    const property = member.getProperty(index.literal.text);
    const location = property?.valueDeclaration ?? property?.declarations?.[0];
    if (!property || !location) return undefined;
    if (augmentation(location) && !scope().has(resolve(location.getSourceFile().fileName))) result.exclusions++;
    else {
      const type = checker.getTypeOfSymbolAtLocation(property, location);
      for (const part of type.isUnion() ? type.types : [type]) {
        const values = literalValues(part, checker, booleans);
        if (!values && collectObjects && part.flags & ts.TypeFlags.Object) result.objects.add(part);
        else if (!values) return undefined;
        else for (const value of values) result.values.add(value);
      }
    }
  }
  return result;
}

/** Limit indexed-access union members to augmentations reachable from the original contract root. */
export function scopedIndexedLiterals(
  checker: ts.TypeChecker,
  declaration: ts.Declaration,
  scope: () => ReadonlySet<string>,
  booleans = false,
  objects?: Set<ts.Type>,
): Set<string> | undefined {
  if (!ts.isPropertySignature(declaration) || !declaration.type) return undefined;
  let included = new Set<string>();
  let selectedObjects = objects;
  let exclusions = 0;
  function collect(node: ts.TypeNode, seen: Set<ts.Node>, bindings: ReadonlyMap<ts.Symbol, ts.TypeNode>): boolean {
    if (seen.has(node)) return false;
    seen = new Set(seen).add(node);
    if (ts.isParenthesizedTypeNode(node)) return collect(node.type, seen, bindings);
    if (ts.isUnionTypeNode(node)) return node.types.every(item => collect(item, seen, bindings));
    if (ts.isTypeReferenceNode(node)) {
      let symbol = checker.getSymbolAtLocation(node.typeName);
      if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
      const bound = symbol && bindings.get(symbol);
      if (bound) return collect(bound, seen, bindings);
      const alias = symbol?.declarations?.find(ts.isTypeAliasDeclaration);
      if (alias && (alias.typeParameters?.length ?? 0) === (node.typeArguments?.length ?? 0)) {
        const next = new Map(bindings);
        for (const [index, parameter] of (alias.typeParameters ?? []).entries()) {
          const parameterSymbol = checker.getSymbolAtLocation(parameter.name);
          if (!parameterSymbol) return false;
          next.set(parameterSymbol, node.typeArguments![index]);
        }
        // Distributive filters such as Extract<T, U> and Exclude<T, U> must
        // operate on the contract-scoped members, before augmentation can
        // widen or erase the conditional type in the shared checker.
        const conditional = alias.type;
        const params = alias.typeParameters ?? [];
        const parameter = (type: ts.TypeNode, index: number): boolean =>
          ts.isTypeReferenceNode(type) &&
          !!params[index] &&
          checker.getSymbolAtLocation(type.typeName) === checker.getSymbolAtLocation(params[index].name);
        if (
          params.length === 2 &&
          ts.isConditionalTypeNode(conditional) &&
          parameter(conditional.checkType, 0) &&
          parameter(conditional.extendsType, 1) &&
          ((parameter(conditional.trueType, 0) && conditional.falseType.kind === ts.SyntaxKind.NeverKeyword) ||
            (conditional.trueType.kind === ts.SyntaxKind.NeverKeyword && parameter(conditional.falseType, 0)))
        ) {
          const outer = included;
          const outerObjects = selectedObjects;
          selectedObjects = objects ? new Set() : undefined;
          included = new Set();
          const ok = collect(node.typeArguments![0], seen, bindings);
          const values = included;
          if (selectedObjects?.size) {
            included = outer;
            selectedObjects = outerObjects;
            return false;
          }
          const beforeConstraint = exclusions;
          included = new Set();
          const finiteConstraint = collect(node.typeArguments![1], seen, bindings);
          const constraintValues = included;
          included = outer;
          const objectConstraint = !!selectedObjects?.size;
          selectedObjects = outerObjects;
          if (objectConstraint) return false;
          if (!ok) return false;
          const scopedConstraint = finiteConstraint && exclusions > beforeConstraint;
          if (!finiteConstraint) exclusions = beforeConstraint;
          const constraint = checker.getTypeFromTypeNode(resolveBinding(checker, node.typeArguments![1], bindings));
          for (const value of values) {
            const matches = scopedConstraint
              ? constraintValues.has(value)
              : checker.isTypeAssignableTo(literalType(checker, value), constraint);
            if (matches === parameter(conditional.trueType, 0)) included.add(value);
          }
          return true;
        }
        return collect(alias.type, seen, next);
      }
    }
    if (ts.isIndexedAccessTypeNode(node)) {
      const members = indexedMembers(checker, node, bindings, scope, booleans, !!selectedObjects);
      if (!members) return false;
      exclusions += members.exclusions;
      for (const value of members.values) included.add(value);
      for (const object of members.objects) selectedObjects!.add(object);
    } else {
      const values = literalValues(checker.getTypeFromTypeNode(node), checker, booleans);
      if (!values) return false;
      for (const value of values) included.add(value);
    }
    return true;
  }
  return collect(declaration.type, new Set(), new Map()) && exclusions ? included : undefined;
}
