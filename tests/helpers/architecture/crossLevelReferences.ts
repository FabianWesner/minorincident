import ts from 'typescript';
import { ESLint } from 'eslint';
import { resolve } from 'node:path';

/** Architecture and lint use the same configured rule, with no second identity catalogue or scanner. */
export async function crossLevelReferences(sources: readonly ts.SourceFile[]): Promise<string[]> {
  const eslint = new ESLint();
  const failures: string[] = [];
  for (const source of sources) {
    const path = source.fileName.replaceAll('\\', '/');
    const relative = path.split('/src/levels/')[1];
    if (!relative) continue;
    const [result] = await eslint.lintText(source.text, { filePath: resolve('src/levels', relative) });
    for (const message of result!.messages)
      if (message.ruleId === 'level/no-cross-level') failures.push(`${path}:${message.line} ${message.message}`);
  }
  return failures;
}
