import ts from 'typescript';

export function literalValues(type: ts.Type, checker: ts.TypeChecker, booleanPrefix: boolean | 'plain' = 'plain'): Set<string> | undefined {
  const values = new Set<string>();
  for (const item of type.isUnion() ? type.types : [type]) {
    if (item.flags & ts.TypeFlags.StringLiteral) values.add(`string:${(item as ts.StringLiteralType).value}`);
    else if (item.flags & ts.TypeFlags.NumberLiteral) values.add(`number:${(item as ts.NumberLiteralType).value}`);
    else if (item.flags & ts.TypeFlags.Null) values.add('null');
    else if (item.flags & ts.TypeFlags.Undefined) values.add('undefined');
    else if (booleanPrefix && item.flags & ts.TypeFlags.BooleanLiteral) values.add(`${booleanPrefix === true ? 'boolean:' : ''}${checker.typeToString(item)}`);
    else if (booleanPrefix && item.flags & ts.TypeFlags.Boolean) {
      values.add('boolean:true');
      values.add('boolean:false');
    } else if (!(item.flags & ts.TypeFlags.Never)) return undefined;
  }
  return values;
}
