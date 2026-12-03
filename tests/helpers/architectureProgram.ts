/** Owns the cached TypeScript program used by architecture guards, including its parsed source files and checker. */
import ts from 'typescript';
import { resolve } from 'node:path';

let cached: ts.Program | undefined;
let cachedRoot: string | undefined;

export function architectureProgram(root = process.cwd(), fixtureFiles?: readonly string[]): ts.Program {
  root = resolve(root);
  const fixture = root !== resolve(process.cwd());
  if (fixture && !fixtureFiles) throw new Error(`Fixture architecture programs require explicit roots: ${root}`);
  if (!fixture && cached) {
    if (cachedRoot !== root) throw new Error(`Architecture program already belongs to ${cachedRoot}`);
    return cached;
  }
  let roots: string[];
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strictNullChecks: true,
  };
  if (fixture) {
    roots = fixtureFiles!.map(file => resolve(root, file));
  } else {
    const configPath = resolve(root, 'tsconfig.json');
    const config = ts.readConfigFile(configPath, ts.sys.readFile);
    if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
    const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root, { noEmit: true }, configPath);
    const sourceRoot = `${resolve(root, 'src')}/`;
    roots = parsed.fileNames.filter(file => resolve(file).startsWith(sourceRoot) || file.endsWith('.d.ts'));
  }
  const program = ts.createProgram(roots, options);
  if (!fixture) {
    cached = program;
    cachedRoot = root;
  }
  return program;
}

export function architectureSourceFile(path: string, root = process.cwd()): ts.SourceFile {
  const file = architectureProgram(root).getSourceFile(resolve(root, path));
  if (!file) throw new Error(`Architecture program does not contain ${path}`);
  return file;
}
