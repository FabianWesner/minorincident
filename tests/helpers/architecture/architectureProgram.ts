/** Owns the cached TypeScript program used by architecture guards, including its parsed source files and checker. */
import ts from 'typescript';
import { resolve } from 'node:path';

const {
  SymbolFlags,
  createProgram,
  flattenDiagnosticMessageText,
  forEachChild,
  isBindingElement,
  isExportDeclaration,
  isIdentifier,
  isModuleBlock,
  isModuleDeclaration,
  isNamedExports,
  isVariableStatement,
  parseJsonConfigFileContent,
  readConfigFile,
  sys,
} = ts;

interface ArchitectureCache { root: string; program: ts.Program; }
const cacheHost = globalThis as typeof globalThis & { __minorIncidentArchitectureCache?: ArchitectureCache };

export function architectureProgram(root = process.cwd(), fixtureFiles?: readonly string[]): ts.Program {
  root = resolve(root);
  const fixture = root !== resolve(process.cwd());
  if (fixture && !fixtureFiles) throw new Error(`Fixture architecture programs require explicit roots: ${root}`);
  if (!fixture && cacheHost.__minorIncidentArchitectureCache) {
    const cached = cacheHost.__minorIncidentArchitectureCache;
    if (cached.root !== root) throw new Error(`Architecture program already belongs to ${cached.root}`);
    return cached.program;
  }
  let roots: string[];
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    // Source imports and explicit reference directives own the ambient type scope.
    types: [],
  };
  if (fixture) {
    roots = fixtureFiles!.map(file => resolve(root, file));
  } else {
    const configPath = resolve(root, 'tsconfig.json');
    const config = readConfigFile(configPath, sys.readFile);
    if (config.error) throw new Error(flattenDiagnosticMessageText(config.error.messageText, '\n'));
    const parsed = parseJsonConfigFileContent(config.config, sys, root, { noEmit: true }, configPath);
    options.target = parsed.options.target;
    options.lib = parsed.options.lib;
    roots = parsed.fileNames;
    options.allowJs = true;
    options.skipLibCheck = true;
    options.resolveJsonModule = true;
    options.esModuleInterop = true;
    options.types = parsed.options.types;
  }
  const program = createProgram(roots, options);
  if (!fixture) {
    cacheHost.__minorIncidentArchitectureCache = { root, program };
  }
  return program;
}

export function architectureSourceFile(path: string, root = process.cwd()): ts.SourceFile {
  const file = architectureProgram(root).getSourceFile(resolve(root, path));
  if (!file) throw new Error(`Architecture program does not contain ${path}`);
  return file;
}

/** Resolve import aliases and mapped members (Readonly/Pick/Partial) to their original checker symbol. */
export function architectureRootSymbol(checker: ts.TypeChecker, symbol: ts.Symbol): ts.Symbol {
  const seen = new Set<ts.Symbol>();
  while (symbol.flags & SymbolFlags.Alias && !seen.has(symbol)) {
    seen.add(symbol);
    symbol = checker.getAliasedSymbol(symbol);
  }
  if (symbol.flags & SymbolFlags.Transient) {
    const roots = checker.getRootSymbols(symbol);
    if (roots.length === 1) return roots[0];
  }
  return symbol;
}

export function architectureSymbol(checker: ts.TypeChecker, node: ts.Node): ts.Symbol | undefined {
  const symbol = checker.getSymbolAtLocation(node);
  return symbol && architectureRootSymbol(checker, symbol);
}

const aliasNames = new WeakMap<ts.Program, ReadonlySet<string>>();
/** Names that may address variable aliases through a namespace; ordinary local variables cannot be property symbols. */
export function architectureAliasNames(program: ts.Program): ReadonlySet<string> {
  const cached = aliasNames.get(program);
  if (cached) return cached;
  const names = new Set<string>();
  function binding(name: ts.BindingName): void {
    if (isIdentifier(name)) names.add(name.text);
    else for (const element of name.elements) if (isBindingElement(element)) binding(element.name);
  }
  function visit(node: ts.Node): void {
    if (isVariableStatement(node)) for (const declaration of node.declarationList.declarations) binding(declaration.name);
    else if (isExportDeclaration(node) && node.exportClause && isNamedExports(node.exportClause))
      for (const specifier of node.exportClause.elements) names.add(specifier.name.text);
    else if (isModuleDeclaration(node) || isModuleBlock(node)) forEachChild(node, visit);
  }
  for (const source of program.getSourceFiles()) for (const statement of source.statements) visit(statement);
  aliasNames.set(program, names);
  return names;
}
