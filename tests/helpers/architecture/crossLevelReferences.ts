import ts from 'typescript';
import { ESLint } from 'eslint';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';

/** Architecture and lint use the same configured rule, with no second identity catalogue or scanner. */
export async function crossLevelReferences(sources: readonly ts.SourceFile[]): Promise<string[]> {
  const eslint = new ESLint({ ruleFilter: ({ ruleId }) => ruleId === 'level/no-cross-level' });
  const failures: string[] = [];
  for (const source of sources) {
    const path = source.fileName.replaceAll('\\', '/');
    const relative = path.split('/src/levels/')[1];
    if (!relative) continue;
    const filePath = resolve('src/levels', relative);
    // Real program sources already exist on disk; lintFiles avoids replacing their project-service snapshots.
    const [result] = existsSync(source.fileName)
      ? await eslint.lintFiles([filePath])
      : await eslint.lintText(source.text, { filePath });
    for (const message of result!.messages)
      if (message.ruleId === 'level/no-cross-level') failures.push(`${path}:${message.line} ${message.message}`);
  }
  return failures;
}
