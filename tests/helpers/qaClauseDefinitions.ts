import ts from 'typescript';
import { readFileSync } from 'node:fs';

/** Synthetic clause cases include every call branch, including imported proofs and dynamic captions. */
export function clauseDefinitions(file: string) {
  const ast = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const rows: { file: string; id: string; title: string; course: boolean }[] = [];
  function scan(node: ts.Node) {
    if (ts.isCallExpression(node) && /^(course\.)?(add|number)$/.test(node.expression.getText(ast)) && node.arguments.length >= 2) {
      const title = node.arguments[1], text = title.getText(ast);
      let values: string[] = [];
      if (ts.isStringLiteral(title) || ts.isNoSubstitutionTemplateLiteral(title)) values = [title.text];
      else if (text === 'clock.firstClause') values = ['stationary first real player attack (phase clock)', 'stationary first real player attack (Mia-found clock)'];
      else if (ts.isTemplateExpression(title)) {
        const choices = text.includes("['line1'") ? ['line1', 'nests', 'armor'] : text.includes('${kind}') ? ['civilian', 'soldier', 'staff', 'animal'] : text.includes('${name}') ? ['l6.breach1', 'l6.breach2'] : ['synthetic-wave'];
        values = choices.map(value => title.head.text + title.templateSpans.map(span => value + span.literal.text).join(''));
      }
      for (const value of values) rows.push({ file, id: node.arguments[0].getText(ast).replace(/^'|'$/g, ''), title: value, course: node.expression.getText(ast).startsWith('course.') });
    }
    ts.forEachChild(node, scan);
  }
  scan(ast);
  return rows;
}
