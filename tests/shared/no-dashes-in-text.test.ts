import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// PO 12-17: no em dash and no en dash used as a dash in any player-visible text.
// Scans string literals, template text and JSX text of src/ and functions/ (comments are ignored),
// plus the shipped JSON/HTML under public/ and index.html.
const root = resolve(__dirname, '../..');
const DASH = /[–—]/;

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, out);
    else out.push(p);
  }
  return out;
}

function offenders(): string[] {
  const hits: string[] = [];
  const all = [...files(join(root, 'src')), ...files(join(root, 'functions')), ...files(join(root, 'public')), join(root, 'index.html')];
  for (const p of all) {
    const rel = p.slice(root.length + 1);
    if (/\.(ts|tsx)$/.test(p) && !/\.test\./.test(p)) {
      const text = readFileSync(p, 'utf8');
      if (!DASH.test(text)) continue;
      const sf = ts.createSourceFile(p, text, ts.ScriptTarget.Latest, true);
      const visit = (n: ts.Node): void => {
        if (
          (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) ||
            ts.isTemplateMiddle(n) || ts.isTemplateTail(n) || ts.isJsxText(n)) &&
          DASH.test(n.getText())
        ) hits.push(`${rel}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}: ${n.getText().slice(0, 100)}`);
        ts.forEachChild(n, visit);
      };
      visit(sf);
    } else if (/\.(json|html)$/.test(p)) {
      readFileSync(p, 'utf8').split('\n').forEach((l, i) => { if (DASH.test(l)) hits.push(`${rel}:${i + 1}: ${l.trim().slice(0, 100)}`); });
    }
  }
  return hits;
}

describe('player-facing text', () => {
  it('has no em dash or en dash in any string source', () => {
    expect(offenders()).toEqual([]);
  });
});
