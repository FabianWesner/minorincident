// Architecture contract: the deterministic sim (src/sim) is shared by the browser, bots, replays and every test.
// It must stay free of renderer/DOM code and unseeded randomness. The packages of src (src/<pkg>, and src/sim/<pkg>
// inside the sim) form a layered graph without value-import cycles (tests/helpers/packageGraph.ts).
import { expect, test } from 'vitest';
import ts from 'typescript';
import { ESLint } from 'eslint';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { describeCycle, packageCycles, packageGraph, packageOf, srcImportEdges, type ImportEdge } from '../helpers/packageGraph';

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? files(`${dir}/${entry.name}`) : entry.name.endsWith('.ts') ? [`${dir}/${entry.name}`] : [],
  );
}

test('the sim import graph never reaches renderer, UI, debug or DOM code (Three math, synchronous save codecs and Rapier)', () => {
  const seen = new Set<string>();
  const saveCodecs = new Set(['gzipSync', 'gunzipSync', 'strFromU8', 'strToU8']);
  const mathClasses = new Set(['Vector2', 'Vector3', 'Quaternion', 'Euler', 'Matrix3', 'Matrix4', 'Box3', 'Sphere', 'Ray', 'MathUtils']);
  function visit(file: string): void {
    file = resolve(file);
    if (seen.has(file)) return;
    seen.add(file);
    expect(file).not.toMatch(/\/src\/(render|ui|debug)\//);
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    function walk(node: ts.Node): void {
      let path: string | undefined;
      if (
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      )
        path = node.moduleSpecifier.text;
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && ts.isStringLiteral(node.arguments[0]))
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
            ts.isImportDeclaration(node) && node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings),
          ).toBeTruthy();
          if (ts.isImportDeclaration(node) && node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings)) {
            for (const item of node.importClause.namedBindings.elements)
              expect(allowed.has((item.propertyName ?? item.name).text)).toBe(true);
          }
        } else if (path === 'three/addons/libs/fflate.module.js') {
          // The accepted save codec uses deterministic synchronous compression;
          // worker, stream and browser adapters remain outside the sim graph.
          expect(
            ts.isImportDeclaration(node) && node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings),
          ).toBeTruthy();
          if (ts.isImportDeclaration(node) && node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings)) {
            const synchronous = new Set(['gzipSync', 'gunzipSync', 'strFromU8', 'strToU8']);
            for (const item of node.importClause.namedBindings.elements)
              expect(synchronous.has((item.propertyName ?? item.name).text)).toBe(true);
          }
        } else expect(path).toBe('@dimforge/rapier3d-compat');
      }
      ts.forEachChild(node, walk);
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
  const graph = packageGraph(srcImportEdges());
  const cycles = packageCycles(graph).map(cycle => [`cycle: ${cycle.join(', ')}`, ...describeCycle(graph, cycle)].join('\n'));
  expect(cycles, 'move the shared piece to the lower package (or a new one below both), never a re-export shim').toEqual([]);
});

/** Edges no package may have: [from package, to package, which imports count, why]. */
const forbiddenEdges: [RegExp, RegExp, 'all' | 'value', string][] = [
  [/^sim\//, /^(render|ui|audio)$/, 'all', 'the sim is headless: views read it, never the reverse'],
  [/^data$/, /^sim\//, 'value', 'data tables sit below the sim (type references only)'],
  [/./, /^tests$/, 'value', 'shipped code never imports test code'],
];
test('no forbidden package edge (sim to views, data to sim, src to tests)', () => {
  const offenders = (edges: ImportEdge[]) =>
    edges.filter(edge => {
      const from = packageOf(edge.from),
        to = packageOf(edge.to);
      return forbiddenEdges.some(([a, b, kind]) => a.test(from) && b.test(to) && (kind === 'all' || !edge.typeOnly));
    });
  const found = offenders(srcImportEdges(process.cwd(), true));
  expect(found.map(edge => `${edge.from}:${edge.line} → ${edge.to}`)).toEqual([]);
});

/** Strategies are explicit, bounded behavior contracts; arbitrary imported interfaces must still be inspected. */
function assertStrategyContract(name: string, contract: ts.SourceFile, contractFile: string): void {
  const binding = contract.statements
    .filter(ts.isImportDeclaration)
    .find(
      statement =>
        statement.importClause?.namedBindings &&
        ts.isNamedImports(statement.importClause.namedBindings) &&
        statement.importClause.namedBindings.elements.some(item => item.name.text === name),
    );
  expect(binding, `explicit strategy import for ${name}`).toBeDefined();
  const module = (binding!.moduleSpecifier as ts.StringLiteral).text;
  const file = resolve(dirname(contractFile), module + '.ts');
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const strategy = source.statements.find(node => ts.isInterfaceDeclaration(node) && node.name.text === name) as ts.InterfaceDeclaration;
  expect(strategy && ts.getJSDocTags(strategy).some(tag => tag.tagName.text === 'levelStrategy'), name).toBe(true);
  expect(strategy.members.length, `${name} stays a small behavior contract`).toBeLessThanOrEqual(6);
  expect(strategy.members.every(ts.isMethodSignature), `${name} supplies behavior rather than flags`).toBe(true);
}

/** Discover supplied hook members, including bounded strategy instances, without counting return-record fields. */
function levelHookImplementations(): Map<string, Set<string>> {
  const implementations = new Map<string, Set<string>>();
  function collectImplementation(node: ts.ObjectLiteralExpression, prefix: string, level: string): void {
    for (const property of node.properties) {
      const name =
        ts.isMethodDeclaration(property) || ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property)
          ? property.name && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))
            ? property.name.text
            : undefined
          : undefined;
      if (!name) continue;
      const path = prefix ? `${prefix}.${name}` : name;
      const levels = implementations.get(path) ?? new Set<string>();
      levels.add(level);
      implementations.set(path, levels);
      if (ts.isPropertyAssignment(property) && ts.isObjectLiteralExpression(property.initializer))
        collectImplementation(property.initializer, path, level);
    }
  }
  for (let n = 1; n <= 10; n++) {
    const level = `L${n}`,
      file = `src/levels/${level}/hooks.ts`,
      source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    function findHooks(node: ts.Node): void {
      if (
        ts.isVariableDeclaration(node) &&
        node.name.getText(source) === `level${n}Hooks` &&
        node.initializer &&
        ts.isObjectLiteralExpression(node.initializer)
      )
        collectImplementation(node.initializer, '', level);
      ts.forEachChild(node, findHooks);
    }
    findHooks(source);
  }
  return implementations;
}

test('single-level LevelSimHooks members only ratchet downward toward 20', () => {
  const contractFile = 'src/sim/level/level.ts';
  const contract = ts.createSourceFile(contractFile, readFileSync(contractFile, 'utf8'), ts.ScriptTarget.Latest, true);
  const interfaces = new Map<string, ts.InterfaceDeclaration>();
  for (const statement of contract.statements) if (ts.isInterfaceDeclaration(statement)) interfaces.set(statement.name.text, statement);

  const members = new Set<string>();
  const memberDeclarations = new Map<string, ts.Node>();
  function collect(type: ts.TypeNode | undefined, path: string, seen = new Set<string>()): void {
    if (!type) return;
    if (ts.isPropertySignature(type.parent)) memberDeclarations.set(path, type.parent);
    if (ts.isTypeLiteralNode(type)) {
      for (const member of type.members) {
        if (!('name' in member) || !member.name || !ts.isIdentifier(member.name)) continue;
        const memberPath = `${path}.${member.name.text}`;
        if (ts.isPropertySignature(member)) collect(member.type, memberPath, seen);
        else {
          members.add(memberPath);
          memberDeclarations.set(memberPath, member);
        }
      }
    } else if (ts.isTypeReferenceNode(type) && ts.isIdentifier(type.typeName)) {
      const name = type.typeName.text;
      if (seen.has(name)) return;
      const declaration = interfaces.get(name);
      if (declaration) {
        const next = new Set(seen).add(name);
        for (const member of declaration.members)
          if ('name' in member && member.name && ts.isIdentifier(member.name)) {
            const memberPath = `${path}.${member.name.text}`;
            if (ts.isPropertySignature(member)) collect(member.type, memberPath, next);
            else {
              members.add(memberPath);
              memberDeclarations.set(memberPath, member);
            }
          }
      } else {
        assertStrategyContract(name, contract, contractFile);
        members.add(path);
      }
    } else members.add(path);
  }
  const root = interfaces.get('LevelSimHooks');
  expect(root, 'LevelSimHooks interface exists').toBeDefined();
  for (const member of root!.members)
    if (ts.isPropertySignature(member) && member.name && ts.isIdentifier(member.name))
      collect(member.type, member.name.text, new Set(['LevelSimHooks']));
    else if (ts.isMethodSignature(member) && ts.isIdentifier(member.name)) {
      members.add(member.name.text);
      memberDeclarations.set(member.name.text, member);
    }

  const implementations = levelHookImplementations();
  const singleLevel = [...members].filter(member => implementations.get(member)?.size === 1);
  expect(
    [...members].filter(member => !implementations.has(member)),
    'every contract member must have a discovered implementation; aliases must not silently lower the count',
  ).toEqual([]);
  const baseline = JSON.parse(readFileSync('tests/fixtures/level-hook-count.json', 'utf8')) as { maximum: number; target: number };
  expect(members.size, 'the scanner must count callable contract members').toBeGreaterThan(0);
  expect(baseline.target).toBe(20);
  expect(baseline.maximum).toBeLessThanOrEqual(baseline.target);
  expect(
    singleLevel.filter(
      path =>
        !ts
          .getJSDocTags(memberDeclarations.get(path)!)
          .some(tag => tag.tagName.text === 'singleLevel' && typeof tag.comment === 'string' && tag.comment.length > 20),
    ),
    'each remaining single-level member needs a reason at its declaration',
  ).toEqual([]);
  expect(singleLevel.length, `single-level hook members: ${singleLevel.sort().join(', ')}`).toBeLessThanOrEqual(baseline.maximum);
});
