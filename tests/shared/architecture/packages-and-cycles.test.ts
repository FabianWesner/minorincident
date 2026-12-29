import { registrySearchViolations } from '../../helpers/architecture/levelSeamSurfaceScanner';
import { test } from 'vitest';
import ts from 'typescript';
import * as support from '../../helpers/architecture/architectureSupport';
const { ESLint, SyntaxKind, architectureImportEdges, architectureProgram, architectureSourceFile, describeCycle, dirname, expect, files, forEachChild, forbiddenImportEdges, isCallExpression, isExportDeclaration, isImportDeclaration, isNamedImports, isStringLiteral, packageCycles, packageGraph, readFileSync, resolve } = support;

test('architecture guards share one memoized TypeScript program and parsed source files', () => {
  const program = architectureProgram();
  const source = architectureSourceFile('src/sim/level/levelRules.ts');
  expect(architectureProgram()).toBe(program);
  expect(source).toBe(program.getSourceFile(resolve('src/sim/level/levelRules.ts')));
});

test('the sim import graph never reaches renderer, UI, debug or DOM code (Three math, synchronous save codecs and Rapier)', () => {
  const seen = new Set<string>();
  const saveCodecs = new Set(['gzipSync', 'gunzipSync', 'strFromU8', 'strToU8']);
  const mathClasses = new Set(['Vector2', 'Vector3', 'Quaternion', 'Euler', 'Matrix3', 'Matrix4', 'Box3', 'Sphere', 'Ray', 'MathUtils']);
  function visit(file: string): void {
    file = resolve(file);
    if (seen.has(file)) return;
    seen.add(file);
    expect(file).not.toMatch(/\/src\/(render|ui|debug)\//);
    const source = architectureSourceFile(file);
    function walk(node: ts.Node): void {
      let path: string | undefined;
      if ((isImportDeclaration(node) || isExportDeclaration(node)) && node.moduleSpecifier && isStringLiteral(node.moduleSpecifier))
        path = node.moduleSpecifier.text;
      if (isCallExpression(node) && node.expression.kind === SyntaxKind.ImportKeyword && isStringLiteral(node.arguments[0]))
        path = node.arguments[0].text;
      if (path) {
        if (path.startsWith('.')) {
          // Shared validated anchor/asset tables are plain JSON, not executable
          // imports. Parse them; keep traversing every TypeScript dependency.
          if (path.endsWith('.json')) JSON.parse(readFileSync(resolve(dirname(file), path), 'utf8'));
          else visit(resolve(dirname(file), path.endsWith('.ts') ? path : `${path}.ts`));
        } else if (path === 'three' || path === 'three/addons/libs/fflate.module.js') {
          // The existing MIT save codec uses only synchronous bytes/string APIs
          // (gzip mtime:0). No worker or asynchronous fflate exports enter sim.
          const allowed = path === 'three' ? mathClasses : saveCodecs;
          if (path !== 'three') expect(file).toBe(resolve('src/sim/progression/Save.ts'));
          expect(
            isImportDeclaration(node) && node.importClause?.namedBindings && isNamedImports(node.importClause.namedBindings),
          ).toBeTruthy();
          if (isImportDeclaration(node) && node.importClause?.namedBindings && isNamedImports(node.importClause.namedBindings)) {
            for (const item of node.importClause.namedBindings.elements)
              expect(allowed.has((item.propertyName ?? item.name).text)).toBe(true);
          }
        } else if (path === 'three/addons/libs/fflate.module.js') {
          // The accepted save codec uses deterministic synchronous compression;
          // worker, stream and browser adapters remain outside the sim graph.
          expect(
            isImportDeclaration(node) && node.importClause?.namedBindings && isNamedImports(node.importClause.namedBindings),
          ).toBeTruthy();
          if (isImportDeclaration(node) && node.importClause?.namedBindings && isNamedImports(node.importClause.namedBindings)) {
            const synchronous = new Set(['gzipSync', 'gunzipSync', 'strFromU8', 'strToU8']);
            for (const item of node.importClause.namedBindings.elements)
              expect(synchronous.has((item.propertyName ?? item.name).text)).toBe(true);
          }
        } else expect(path).toBe('@dimforge/rapier3d-compat');
      }
      forEachChild(node, walk);
    }
    walk(source);
  }
  files('src/sim').forEach(visit);
  expect(seen.size).toBeGreaterThan(5);
});

test('lint rejects unseeded randomness, DOM and renderer imports in the sim', async () => {
  const eslint = new ESLint();
  for (const code of ['Math.random();', 'window.alert("x");', 'document.title;', 'import "three/webgpu";', 'import "../render/View";']) {
    const [result] = await eslint.lintText(code, { filePath: 'src/sim/probe.ts' });
    expect(result.errorCount, code).toBeGreaterThan(0);
  }
});

test('no value-import cycle between packages', () => {
  const graph = packageGraph(architectureImportEdges().filter(edge => !edge.typeOnly));
  const cycles = packageCycles(graph).map(cycle => [`cycle: ${cycle.join(', ')}`, ...describeCycle(graph, cycle)].join('\n'));
  expect(cycles, 'move the shared piece to the lower package (or a new one below both), never a re-export shim').toEqual([]);
});

test('no forbidden package edge (sim to views, data to sim, src to tests)', () => {
  const found = forbiddenImportEdges(architectureImportEdges());
  expect(found.map(edge => `${edge.from}:${edge.line} → ${edge.to}`)).toEqual([]);
});

test('shared registry consumers fold every package (no undeclared single-supplier search)', () => {
  expect(registrySearchViolations(), 'shared registry consumers fold every package').toEqual([]);
});

test('registry scanner rejects r20 reduce searches without a declaration', () => {
  const registryPath = resolve('src/sim/level/levelRegistry.ts');
  const consumerPath = resolve('src/sim/reduce-fixture.ts');
  for (const expression of [
    'reduce((acc, item) => acc ?? item.aftermathLayout, undefined)',
    'reduce((acc, item) => acc || item.aftermathLayout, undefined)',
    'reduce((acc, item) => acc !== undefined ? acc : item.aftermathLayout, undefined)',
    'reduce((acc, item) => acc === undefined ? item.aftermathLayout : acc, undefined)',
    'reduce((acc, item) => acc ? acc : item.aftermathLayout, undefined)',
    'reduce((acc, item) => { if (acc) return acc; return item.aftermathLayout; }, undefined)',
    'reduce((acc, item) => item.aftermathLayout && !acc ? item.aftermathLayout : acc, undefined)',
    'every(item => { if (item.aftermathLayout) { f = item.aftermathLayout; return false; } return true; })',
    'forEach(item => { f ??= item.aftermathLayout; })',
    'flatMap(item => item.aftermathLayout ? [item.aftermathLayout] : [])[0]',
    'find(item => item.aftermathLayout)',
    'filter(item => item.aftermathLayout)[0]',
    "map(item => item['aftermathLayout'])",
    'map(({ aftermathLayout }) => aftermathLayout)',
    'forEach(item => { if (item.aftermathLayout) f ??= item.aftermathLayout; })',
    'map(item => item.aftermathLayout).filter(Boolean)[0]',
  ]) {
    const sources = new Map([
      [registryPath, 'export interface LevelPackage { aftermathLayout?: object } export function levelPackages() { return [] as Readonly<LevelPackage>[]; }'],
      [consumerPath, `import { levelPackages } from './level/levelRegistry'; let f; levelPackages().${expression};`],
    ]);
    for (const file of ['src/sim/progression/Campaign.ts', 'tools/registry-probe.ts', 'tools/registry-probe.mjs', 'tests/helpers/registry-probe.ts'])
      sources.set(resolve(file), `import { levelPackages } from '${registryPath}'; let f; levelPackages().${expression};`);
    const host = ts.createCompilerHost({});
    const original = host.getSourceFile.bind(host);
    host.getSourceFile = (file, language, onError) => sources.has(file) ? ts.createSourceFile(file, sources.get(file)!, ts.ScriptTarget.Latest, true) : original(file, language, onError);
    host.fileExists = file => sources.has(file) || ts.sys.fileExists(file);
    const program = ts.createProgram([...sources.keys()], { types: [], lib: ['lib.es2019.d.ts'], allowJs: true, moduleResolution: ts.ModuleResolutionKind.Node10 }, host);
    const violations = registrySearchViolations(process.cwd(), program);
    for (const file of [consumerPath, resolve('src/sim/progression/Campaign.ts'), resolve('tools/registry-probe.ts'), resolve('tools/registry-probe.mjs'), resolve('tests/helpers/registry-probe.ts')])
      expect(violations.some(violation => violation.startsWith(`${file}:`)), `${file}: ${expression}`).toBe(true);
  }
  for (const expression of [
    'let f; for (const item of levelPackages()) if (item.aftermathLayout) f = item.aftermathLayout;',
    'const selected = levelPackages().reduce((selected, pkg) => selected ?? pkg.campaign.resumable, undefined);',
    'function resumableLevel() { let latest; for (const pkg of levelPackages()) if (pkg.campaign.resumable?.(save)) latest = pkg.id; return latest; }',
  ]) {
    const sources = new Map([
      [registryPath, 'export interface LevelPackage { aftermathLayout?: object; id: string; campaign: { resumable?: (save: unknown) => boolean } } export function levelPackages() { return [] as Readonly<LevelPackage>[]; }'],
      [consumerPath, `import { levelPackages } from '${registryPath}'; let save; ${expression}`],
    ]);
    const host = ts.createCompilerHost({});
    const original = host.getSourceFile.bind(host);
    host.getSourceFile = (file, language, onError) => sources.has(file) ? ts.createSourceFile(file, sources.get(file)!, ts.ScriptTarget.Latest, true) : original(file, language, onError);
    host.fileExists = file => sources.has(file) || ts.sys.fileExists(file);
    const program = ts.createProgram([...sources.keys()], { types: [], lib: ['lib.es2019.d.ts'], allowJs: true, moduleResolution: ts.ModuleResolutionKind.Node10 }, host);
    expect(registrySearchViolations(process.cwd(), program).some(violation => violation.startsWith(`${consumerPath}:`)), expression).toBe(true);
  }
});

test.each([
  ['levelIds loop resolves packages', `for (const id of levelIds) { const p = levelPackage(id); if (p?.campaign.aftermathLayout) t = p; }`],
  ['levelIds map then find', `levelIds.map(id => levelPackage(id)).find(p => p?.campaign.aftermathLayout)`],
  ['held map/filter result indexed later', `const xs = levelPackages().map(p => p).filter(Boolean); return xs[0];`],
  ['callback mutates outer array', `levelPackages().forEach(p => { if (p.campaign.aftermathLayout) out.push(p); }); out.at(-1);`],
  ['loop writes outer property', `for (const p of levelPackages()) state.value = p.campaign.aftermathLayout;`],
  ['loop mutates outer map', `for (const p of levelPackages()) state.set('value', p.campaign.aftermathLayout);`],
  ['copied package collection captures outer property', `const packages = [...levelPackages()]; for (const p of packages) state.value = p.campaign.aftermathLayout;`],
  ['passed package collection selects supplier', `function select(packages: ReturnType<typeof levelPackages>) { return packages.find(p => p.campaign.aftermathLayout); }`],
  ['held filter result selected with at', `const packages = levelPackages().filter(p => p.campaign.aftermathLayout); return packages.at(-1);`],
  ['loop compounds an outer write', `for (const p of levelPackages()) count += Number(!!p.campaign.aftermathLayout);`],
  ['loop splices an outer array', `for (const p of levelPackages()) out.splice(0, 0, p.campaign.aftermathLayout);`],
  ['loop assigns into outer object', `for (const p of levelPackages()) Object.assign(state, { value: p.campaign.aftermathLayout });`],
  ['early return from levelIds supplier loop', `for (const id of levelIds) { const p = levelPackage(id); if (p?.campaign.aftermathLayout) return p.campaign.aftermathLayout; }`],
  ['destructured filtered package', `const [p] = levelPackages().filter(pkg => pkg.campaign.aftermathLayout); return p;`],
  ['shift after map and filter', `return levelPackages().map(pkg => pkg.campaign.aftermathLayout).filter(Boolean).shift();`],
  ['levelIds mapped supplier shifted', `return levelIds.map(id => levelPackage(id)?.campaign.aftermathLayout).filter(Boolean).shift();`],
  ['levelIds mapped supplier passed to helper', `function first(xs: readonly unknown[]) { return xs[0]; } return first(levelIds.map(id => levelPackage(id)?.campaign.aftermathLayout));`],
  ['IIFE consumes package collection', `return ((xs: readonly unknown[]) => xs[0])(levelPackages().map(pkg => pkg.campaign.aftermathLayout));`],
  ['named helper callback consumes registry', `function select(id: typeof levelIds[number]) { return levelPackage(id)?.campaign.aftermathLayout; } return levelIds.map(select).filter(Boolean).pop();`],
  ['package callback passed directly', `return levelIds.map(levelPackage);`],
  ['typed parameter total fold without declaration', `function consume(packages: ReturnType<typeof levelPackages>) { return packages.map(p => p.campaign.aftermathLayout); }`],
  ['pop after map and filter', `return levelPackages().map(pkg => pkg.campaign.aftermathLayout).filter(Boolean).pop();`],
  ['passed collection to helper', `function first(xs: readonly unknown[]) { return xs[0]; } return first(levelPackages().map(pkg => pkg.campaign.aftermathLayout).filter(Boolean));`],
  ['generator yields package-loop results', `function* values() { for (const pkg of levelPackages()) yield pkg.campaign.aftermathLayout; } return values().next().value;`],
  ['Map values extraction', `return new Map(levelPackages().map(pkg => [pkg.id, pkg.campaign.aftermathLayout])).values().next();`],
])('registry scanner rejects newly covered shape: %s', (_name, expression) => {
  const registryPath = resolve('src/sim/level/levelRegistry.ts');
  const consumerPath = resolve('src/sim/new-registry-fixture.ts');
  const sources = new Map([
    [registryPath, `export type LevelId = 'L1'; export interface LevelPackage { id: LevelId; campaign: { aftermathLayout?: object } } export const levelIds: readonly LevelId[] = ['L1']; export function levelPackages() { return [] as Readonly<LevelPackage>[]; } export function levelPackage(id: LevelId) { return { id, campaign: {} } as Readonly<LevelPackage>; }`],
    [consumerPath, `import { levelPackages, levelPackage, levelIds } from './level/levelRegistry'; let t: unknown; let count = 0; const out: unknown[] = []; const state = new Map<string, unknown>(); ${expression};`],
  ]);
  const host = ts.createCompilerHost({});
  const original = host.getSourceFile.bind(host);
  host.getSourceFile = (file, language, onError) => sources.has(file) ? ts.createSourceFile(file, sources.get(file)!, ts.ScriptTarget.Latest, true) : original(file, language, onError);
  host.fileExists = file => sources.has(file) || ts.sys.fileExists(file);
  const program = ts.createProgram([...sources.keys()], { types: [], lib: ['lib.es2022.d.ts'], allowJs: true, moduleResolution: ts.ModuleResolutionKind.Node10 }, host);
  expect(registrySearchViolations(process.cwd(), program).some(violation => violation.startsWith(`${consumerPath}:`)), _name).toBe(true);
});

test.each(['levelPackages().find(pkg => pkg.campaign.finaleContribution)?.campaign.finaleContribution?.()', 'levelPackages().map(pkg => pkg.campaign.finaleContribution)', 'levelPackages().map(pkg => { const { finaleContribution } = pkg.campaign; return finaleContribution; })'])('Campaign cannot directly read a declared campaign supplier: %s', expression => {
  const registryPath = resolve('src/sim/level/levelRegistry.ts');
  const consumerPath = resolve('src/sim/progression/Campaign.ts');
  const sources = new Map([
    [registryPath, 'export interface LevelCampaign { finaleContribution?: () => void } export interface LevelPackage { campaign: LevelCampaign } export function levelPackages() { return [] as Readonly<LevelPackage>[]; } export function declaredSupplier(_member: string, _reader: string) {}'],
    [consumerPath, `import { levelPackages, declaredSupplier } from '${registryPath}'; declaredSupplier('finaleContribution', 'L10'); export function finaleRoster() { return ${expression}; }`],
  ]);
  const host = ts.createCompilerHost({});
  const original = host.getSourceFile.bind(host);
  host.getSourceFile = (file, language, onError) => sources.has(file) ? ts.createSourceFile(file, sources.get(file)!, ts.ScriptTarget.Latest, true) : original(file, language, onError);
  host.fileExists = file => sources.has(file) || ts.sys.fileExists(file);
  const program = ts.createProgram([...sources.keys()], { types: [], lib: ['lib.es2019.d.ts'], allowJs: true, moduleResolution: ts.ModuleResolutionKind.Node10 }, host);
  expect(registrySearchViolations(process.cwd(), program).some(violation => violation.startsWith(`${consumerPath}:`))).toBe(true);
});
