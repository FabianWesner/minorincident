import campaignEntries from './src/sim/level/campaignEntries.json' with { type: 'json' };
import path from 'node:path';
import fs from 'node:fs';
import campaignHandoversData from './src/sim/level/crossLevelFields.json' with { type: 'json' };
import sceneReferencesData from './src/sim/level/sceneReferences.json' with { type: 'json' };
import tseslint from 'typescript-eslint';
import ts from 'typescript';
import { LEVEL_PATH_ROOTS } from './tools/qa/levelPathRoots.ts';

// Each existing file above 800 lines may shrink, while new files and growth stop at their recorded limit.
const sourceSizeBaseline = JSON.parse(fs.readFileSync(new URL('./eslint-size-baseline.json', import.meta.url), 'utf8'));
const campaignHandovers = Object.entries(campaignHandoversData).map(([field, seam]) => ({ field, ...seam }));
const sceneReferences = Object.entries(sceneReferencesData).map(([name, reference]) => ({ name, ...reference }));
function campaignRecordAt(context, start) {
  const program = context.sourceCode.parserServices?.program;
  if (!program) return;
  const typeChecker = program.getTypeChecker();
  const source = program.getSourceFile(path.resolve(context.filename));
  if (!source) return;
  let found;
  const visit = node => {
    if (start < node.getFullStart() || start >= node.getEnd()) return;
    found = node;
    ts.forEachChild(node, visit);
  };
  visit(source);
  while (found && !(ts.isPropertyAccessExpression(found) && found.name.getStart(source) === start)) found = found.parent;
  const declaration = found && typeChecker.getSymbolAtLocation(found.name)?.getDeclarations()?.[0];
  return declaration?.parent?.name?.text;
}
const sourceSize = {
  rules: {
    'no-growth': {
      meta: { type: 'problem', schema: [] },
      create(context) {
        return {
          Program(node) {
            const file = path.relative(process.cwd(), context.filename).split(path.sep).join('/');
            const limit = sourceSizeBaseline[file] ?? 800;
            const source = context.sourceCode.text;
            const lines = source.split('\n').length - (source.endsWith('\n') ? 1 : 0);
            if (lines > limit)
              context.report({ node, message: `Source file has ${lines} lines (limit ${limit}); split it by responsibility.` });
          },
        };
      },
    },
  },
};

// Level logic stays in its level package (docs/process/level-package-design.md section 5.1). Shared code reaches a level
// only through LevelRules / LevelSimHooks / LevelController / LevelPresentation (src/sim/level/level.ts).
const LEVEL = '^L([1-9]|10)$';
const noLevelLogic = [
  { selector: `Literal[value=/${LEVEL}/]`, message: 'Level id in shared code: use world.rules or a level hook.' },
  {
    selector: `MemberExpression[property.name=/^l([1-9]|10)$/]:matches([object.property.name=/^(missions|mission|state|def)$/], [object.name=/^(mission|missions|state|def|s)$/])`,
    message: 'Per-level mission state/controller read in shared code: use a LevelSimHooks member or LevelPresentation.',
  },
  {
    selector: 'MemberExpression[property.name=/^(l7Encounters|l7Departure|l10Encounters)$/]',
    message: 'Level world service read in shared code: use a level hook.',
  },
  {
    selector: 'ImportDeclaration[source.value=/(src\\/levels\\/L([1-9]|10)(\\/|$))|((^|\\/)data\\/l\\d)/]',
    message:
      'Shared code never imports anything under src/levels (packages are installed by the composition roots) or level data (src/data/lN).',
  },
  {
    selector: 'TSImportType[source.value=/src\\/levels\\/L([1-9]|10)(\\/|$)/]',
    message: 'Type import of a level module in shared code: move the type into the shared contract.',
  },
];

// The composition roots (src/main.ts, src/game/Game.ts) install the level registries (src/levels/install.ts, views.ts, audio.ts) but
// never reach into a package (src/levels/LN).
const IMPORTS = /^(ImportDeclaration|TSImportType)/;
const noLevelPackageImports = [
  {
    selector: 'ImportDeclaration[source.value=/src\\/levels\\/L([1-9]|10)/]',
    message: 'Shared tooling never imports src/levels/LN; move the behavior into a per-level QA contribution.',
  },
  {
    selector: 'TSImportType[source.value=/src\\/levels\\/L([1-9]|10)/]',
    message: 'Shared tooling never imports a type from src/levels/LN; move the contract into a per-level QA contribution.',
  },
];
const noLevelLogicInRoots = [
  ...noLevelLogic.filter(r => !IMPORTS.test(r.selector)),
  {
    selector: 'ImportDeclaration[source.value=/((^|\\/)levels\\/L([1-9]|10)\\/)|((^|\\/)data\\/l\\d)/]',
    message: 'A composition root imports only the level registries (src/levels/install, views, audio), never a package internal.',
  },
  {
    selector: 'TSImportType[source.value=/(^|\\/)levels\\/L([1-9]|10)\\//]',
    message: 'Type import of a level module in a composition root: use the shared contract (src/sim/level/level.ts).',
  },
];
// District content (src/content) is keyed by level (compositions, anchors): it may name level ids, but never imports level
// code or reads level state.
const noLevelCodeInContent = noLevelLogic.filter(r => !r.selector.startsWith('Literal'));

// Level-prefixed ids ('l6.service-gate', 'L10-night', `l4.klaxon`) in shared code are level identity the selectors above
// cannot see. Its own rule id gives it its own ratchet count (tools/qa/lint-baseline.json).
const LEVEL_ID = /^l(?:(?:[1-9]|10)(?:[.\-/])|\d+\/)/i;
const SHARED_LEVEL_ID = /^l(?:[1-9]|10)[A-Z_]/i;
const DISTRICT_ID = /^D-[A-Z]+$/;
const LEVEL_KEY = /^L\d+$/i;
const LEVEL_MEMBER = /^l\d+[A-Z_]?/;
const levelMissionIds = new Map();
const levelMissionDeclarations = new Map();
const levelGateIds = new Set();
function recordMissionId(id, file, declaration = false) {
  const level = /(?:^|[\\/])(L(?:[1-9]|10))(?:[\\/])/.exec(file)?.[1];
  if (!level) return;
  for (const index of declaration ? [levelMissionIds, levelMissionDeclarations] : [levelMissionIds]) {
    const levels = index.get(id) ?? new Set();
    levels.add(level);
    index.set(id, levels);
  }
}
function collectLevelFiles(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory() && entry.name !== 'debug' && entry.name !== 'views') collectLevelFiles(file);
    else if (entry.name.endsWith('.ts')) {
      const source = fs.readFileSync(file, 'utf8');
      for (const match of source.matchAll(/\bgates\s*\[\s*['"]([^'"]+)['"]\s*\]/g)) levelGateIds.add(match[1]);
      for (const match of source.matchAll(/\b(?:actors|anchors|items|gates)\s*\[\s*['"]([^'"]+)['"]\s*\]/g)) {
        const suffix = source.slice(match.index + match[0].length);
        recordMissionId(match[1], file, /^\s*(?:\?\?|\|\||&&)?=(?!=|>)/.test(suffix));
      }
      // Mission anchor tables and [name, point] layout loops declare IDs without indexed string access.
      const recordObject =
        entry.name === 'anchors.ts' ||
        entry.name === 'mission.ts' ||
        /\b\w*(?:anchors|actors|items|gates)\s*(?::[^=;\n]+)?=\s*\{/i.test(source);
      const tupleLoop = /\b(?:anchors|actors)\s*\[/.test(source) && /\bfor\s*\(\s*const\s*\[/.test(source);
      if (recordObject || tupleLoop) {
        const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
        const unwrap = expression => {
          while (
            expression &&
            (ts.isAsExpression(expression) || ts.isSatisfiesExpression(expression) || ts.isParenthesizedExpression(expression))
          )
            expression = expression.expression;
          return expression;
        };
        const add = id => recordMissionId(id, file, true);
        const visit = node => {
          const declaration =
            recordObject &&
            ts.isVariableDeclaration(node) &&
            ts.isIdentifier(node.name) &&
            (/anchors$/i.test(node.name.text) || /^(?:mission|state|def)(?:Actors|Items|Gates)$/.test(node.name.text))
              ? node.initializer
              : null;
          const assignment =
            recordObject &&
            ts.isBinaryExpression(node) &&
            node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
            ts.isPropertyAccessExpression(node.left) &&
            /^(?:anchors|actors|items|gates)$/.test(node.left.name.text) &&
            /(?:mission|state|def)/i.test(node.left.expression.getText(tree))
              ? node.right
              : null;
          const object = unwrap(declaration ?? assignment);
          if (object && ts.isObjectLiteralExpression(object))
            for (const property of object.properties) {
              let key = property.name;
              if (key && ts.isComputedPropertyName(key)) key = key.expression;
              if (key && (ts.isIdentifier(key) || ts.isStringLiteral(key) || ts.isNoSubstitutionTemplateLiteral(key))) add(key.text);
            }
          if (tupleLoop && ts.isForOfStatement(node) && ts.isVariableDeclarationList(node.initializer)) {
            const binding = node.initializer.declarations[0]?.name;
            const iterable = unwrap(node.expression);
            const first = binding && ts.isArrayBindingPattern(binding) ? binding.elements[0] : undefined;
            if (first && ts.isBindingElement(first) && ts.isIdentifier(first.name) && iterable && ts.isArrayLiteralExpression(iterable)) {
              const name = first.name.text;
              const safeName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              if (new RegExp(`\\b(?:anchors|actors)\\s*\\[\\s*${safeName}\\s*\\]`).test(node.statement.getText(tree)))
                for (const tuple of iterable.elements) {
                  if (!ts.isArrayLiteralExpression(tuple)) continue;
                  const id = tuple.elements[0];
                  if (id && (ts.isStringLiteral(id) || ts.isNoSubstitutionTemplateLiteral(id))) add(id.text);
                }
            }
          }
          ts.forEachChild(node, visit);
        };
        visit(tree);
      }
      // Builders can seed an anchor record directly or register actors with dot notation.
      const declared = [...source.matchAll(/\bactors\.([A-Za-z_$][\w$]*)/g)].filter(
        match => match[1] !== 'length' && !/^\s*\(/.test(source.slice(match.index + match[0].length)),
      );
      for (const match of declared) {
        const suffix = source.slice(match.index + match[0].length);
        recordMissionId(match[1], file, /^\s*(?:\?\?|\|\||&&)?=(?!=|>)/.test(suffix));
      }
      // Mission builders also resolve arrays of anchor names before populating the anchor record.
      if (entry.name === 'mission.ts') {
        const lists =
          /(?:const\s+names\s*=|const\s+anchors\s*=\s*Object\.fromEntries\s*\(\s*|for\s*\(\s*const\s+name\s+of)\s*\[([\s\S]*?)\]/g;
        for (const match of source.matchAll(lists))
          for (const id of match[1].matchAll(/['"]([^'"]+)['"]/g)) {
            recordMissionId(id[1], file, true);
          }
      }
      if (entry.name !== 'mission.ts') continue;
      // Objective, gate and trigger records declare anchor references as fields.
      for (const match of source.matchAll(/\b(?:anchor|insideAnchor)\s*:\s*['"]([^'"]+)['"]/g)) {
        recordMissionId(match[1], file);
      }
      for (const match of source.matchAll(/\bitems\s*\.\s*push\s*\(([^)]*)\)/gs))
        for (const id of match[1].matchAll(/['"]([^'"]+)['"]/g)) {
          recordMissionId(id[1], file, true);
        }
      for (const match of source.matchAll(/\bitems\s*:\s*\[([^\]]*)\]/gs))
        for (const id of match[1].matchAll(/['"]([^'"]+)['"]/g)) {
          recordMissionId(id[1], file, true);
        }
    }
  }
}
collectLevelFiles(new URL('./src/levels', import.meta.url).pathname);
// Names used as physical anchors by multiple shared districts are not owned by one mission.
const districtAnchorUse = new Map();
const districtDirectory = new URL('./src/content/districts', import.meta.url).pathname;
for (const name of fs.readdirSync(districtDirectory).filter(name => /^D-.*\.ts$/.test(name))) {
  const source = fs.readFileSync(path.join(districtDirectory, name), 'utf8');
  for (const match of source.matchAll(/\banchor\s*\(\s*['"]([^'"]+)['"]/g)) {
    const districts = districtAnchorUse.get(match[1]) ?? new Set();
    districts.add(name);
    districtAnchorUse.set(match[1], districts);
  }
}
const sharedDistrictAnchors = new Set([...districtAnchorUse].filter(([, districts]) => districts.size > 1).map(([id]) => id));
const singleLevelMissionIds = new Set(
  [...levelMissionIds].filter(([id, references]) => (levelMissionDeclarations.get(id) ?? references).size === 1).map(([id]) => id),
);
const levelIds = {
  rules: {
    'no-level-id-literal': {
      meta: { type: 'suggestion', schema: [] },
      create: context => {
        const file = path.relative(process.cwd(), context.filename).split(path.sep).join('/');
        const report = (node, text) => {
          const bareLevel = /^L(?:[1-9]|10)$/.test(text);
          const parent = node.parent;
          const cliDefault = parent?.type === 'Property' && parent.key?.name === 'default' ||
            parent?.type === 'AssignmentPattern' && parent.right === node ||
            parent?.type === 'LogicalExpression' && parent.left?.type === 'MemberExpression' && parent.left.object?.name === 'process' && parent.left.property?.name === 'argv' ||
            parent?.type === 'CallExpression' && ['flag', 'arg'].includes(parent.callee?.name) && parent.arguments?.[1] === node ||
            parent?.type === 'ArrayExpression' && parent.parent?.type === 'ConditionalExpression' && parent.parent.alternate === parent &&
              parent.parent.parent?.type === 'VariableDeclarator' && parent.parent.parent.id?.name === 'levels' &&
              parent.parent.parent.init.test?.left?.object?.name === 'process';
          if (LEVEL_ID.test(text) || (file.startsWith('src/') && SHARED_LEVEL_ID.test(text)) || (file.startsWith('tools/') && bareLevel && !cliDefault))
            context.report({ node, message: `Level id '${text}' in shared code: move it into the level package (data, rules or a hook).` });
        };
        return {
          Literal: node => typeof node.value === 'string' && report(node, node.value),
          TemplateElement: node => report(node, node.value.cooked ?? ''),
        };
      },
    },
    // Level identity the id rules above cannot see: district ids ('D-GROVE'), objects keyed by level (`{ L1: … }`) and
    // members named after a level (`state.l1`, `l7Reservations`). Its own rule id gives it its own ratchet count.
    'no-level-identity': {
      meta: { type: 'suggestion', schema: [] },
      create: context => {
        const report = (node, what) =>
          context.report({ node, message: `${what} in shared code: move it into the level package (data, rules or a hook).` });
        const levelKey = key =>
          (key.type === 'Identifier' && LEVEL_KEY.test(key.name)) || (key.type === 'Literal' && LEVEL_KEY.test(String(key.value)));
        const memberName = node => node?.key && ((!node.computed || node.key.type === 'Literal') && levelKey(node.key) || (!node.computed && node.key.type === 'Identifier' && LEVEL_MEMBER.test(node.key.name)));
        return {
          Literal: node => {
            if (typeof node.value !== 'string') return;
            if (DISTRICT_ID.test(node.value)) report(node, `District id '${node.value}'`);
            if (!LEVEL_KEY.test(node.value)) return;
            const parent = node.parent;
            const compared = parent.type === 'BinaryExpression' || parent.type === 'SwitchCase';
            const membership =
              parent.type === 'ArrayExpression' && parent.parent.type === 'MemberExpression' && parent.parent.property.name === 'includes';
            if (compared || membership) report(node, `Level identity branch '${node.value}'`);
          },
          Property: node => {
            if (node.parent.type !== 'ObjectExpression') return;
            if ((!node.computed || node.key.type === 'Literal') && levelKey(node.key)) report(node, `Object keyed by level '${node.key.name ?? node.key.value}'`);
            else if (memberName(node)) report(node, `Member named after a level '${node.key.name}'`);
          },
          MemberExpression: node =>
            ((!node.computed && node.property.type === 'Identifier' && LEVEL_MEMBER.test(node.property.name)) ||
              ((node.computed && node.property.type === 'Literal' && LEVEL_KEY.test(String(node.property.value))) ||
                (!node.computed && node.property.type === 'Identifier' && LEVEL_KEY.test(node.property.name)))) &&
            report(node, `Member named after a level '${node.property.name ?? node.property.value}'`),
          TSPropertySignature: node => memberName(node) && report(node, `Member named after a level '${node.key.name ?? node.key.value}'`),
          TSMethodSignature: node => memberName(node) && report(node, `Member named after a level '${node.key.name ?? node.key.value}'`),
          TSAbstractMethodDefinition: node => memberName(node) && report(node, `Member named after a level '${node.key.name ?? node.key.value}'`),
          PropertyDefinition: node => memberName(node) && report(node, `Member named after a level '${node.key.name ?? node.key.value}'`),
          MethodDefinition: node => memberName(node) && report(node, `Member named after a level '${node.key.name ?? node.key.value}'`),
        };
      },
    },
    // Level identity in a declared name the member rule above cannot see: variables, functions and imported bindings
    // named after a level (`l6GateIsCurrent`, `l1Roles`, `l2Walk`). (An error since it reached 0.)
    'no-level-identifier': {
      meta: { type: 'suggestion', schema: [] },
      create: context => {
        const check = id =>
          id?.type === 'Identifier' &&
          (/^l(?:[1-9]|10)(?=[A-Z_])/.test(id.name) || /(^|[a-z])L(10|[1-9])(?=[A-Z_]|$)/.test(id.name)) &&
          context.report({
            node: id,
            message: `Name after a level '${id.name}' in shared code: name the mechanism, or move it into the level package.`,
          });
        return {
          VariableDeclarator: node => check(node.id),
          FunctionDeclaration: node => check(node.id),
          ImportSpecifier: node => check(node.local),
        };
      },
    },
    'no-level-path': {
      meta: { type: 'problem', schema: [] },
      create: context => {
        const file = path.relative(process.cwd(), context.filename).split(path.sep).join('/');
        const owner = /(?:^|\/)(?:levels\/|src\/levels\/)(L(?:[1-9]|10))\//.exec(file)?.[1];
        const check = (node, value) => {
          if (typeof value !== 'string') return;
          const target = /(?:^|\/)(?:levels\/)?(L(?:[1-9]|10))(?:\/|$)/.exec(value)?.[1];
          if (target && (owner ? target !== owner : !LEVEL_PATH_ROOTS.includes(file)))
            context.report({ node, message: owner ? `Level ${owner} cannot import level ${target}.` : 'Shared tooling and debug code cannot import a per-level package; move the behavior into that level.' });
        };
        return {
          ImportDeclaration: node => check(node.source, node.source.value),
          ExportNamedDeclaration: node => node.source && check(node.source, node.source.value),
          ExportAllDeclaration: node => check(node.source, node.source.value),
          ImportExpression: node => check(node.source, node.source.type === 'TemplateLiteral' ? node.source.quasis[0]?.value.cooked : node.source.value),
          TSImportType: node => check(node.source, node.source?.value),
        };
      },
    },
    'no-shared-numeric-level-identity': {
      meta: { type: 'problem', schema: [] },
      create: context => {
        const owner = /(?:^|\/)L(10|[1-9])\//.exec(context.filename.replaceAll('\\', '/'))?.[1];
        const services = context.sourceCode.parserServices;
        const program = services?.program;
        if (!program) return { Program(node) { context.report({ node, message: 'Level identity rules require TypeScript type information.' }); } };
        const checker = program.getTypeChecker();
        const typed = node => node && services.esTreeNodeToTSNodeMap.get(node);
        const typeOf = node => typed(node) && checker.getTypeAtLocation(typed(node));
        const parts = type => type?.isUnion?.() ? type.types.filter(part => !(part.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null))) : type ? [type] : [];
        const levelId = type => parts(type).length > 0 && parts(type).every(part => part.isStringLiteral?.() && /^L\d+$/.test(part.value));
        const levelObject = type => packageValue(type) || parts(type).some(part => part.symbol?.name === 'LevelComposition' && part.symbol.declarations?.some(declaration => declaration.getSourceFile().fileName.endsWith('/content/districts/types.ts')));
        const levelNumber = type => parts(type).some(part => part.getProperties().some(property => property.declarations?.some(declaration =>
          declaration.getSourceFile().fileName.endsWith('/sim/level/level.ts') && ts.isPropertySignature(declaration) &&
          ts.isComputedPropertyName(declaration.name) && declaration.name.expression.getText() === 'levelNumberBrand')));
        const ordered = (node, seen = new Set()) => {
          if (!node || seen.has(node)) return false;
          seen.add(node);
          const type = typeOf(node);
          if (type?.getProperties().some(property => property.declarations?.some(declaration =>
            declaration.getSourceFile().fileName.endsWith('/sim/level/level.ts') && ts.isPropertySignature(declaration) &&
            ts.isComputedPropertyName(declaration.name) && declaration.name.expression.getText() === 'levelOrderBrand'))) return true;
          if (node.type === 'Identifier') {
            const symbol = checker.getSymbolAtLocation(typed(node));
            if (symbol?.declarations?.some(declaration => ts.isVariableDeclaration(declaration) && declaration.initializer &&
              ordered(services.tsNodeToESTreeNodeMap.get(declaration.initializer), seen))) return true;
          }
          if (node.type === 'ArrayExpression' && node.elements.some(element => element?.type === 'SpreadElement' && ordered(element.argument, seen))) return true;
          return node?.type === 'CallExpression' && type?.getNumberIndexType?.() &&
            (node.arguments.some(argument => collection(typeOf(argument))) || node.callee?.type === 'MemberExpression' && ordered(node.callee.object));
        };
        const collection = type => {
          const element = type?.getNumberIndexType?.() ?? type?.getStringIndexType?.();
          if (element && (levelId(element) || levelObject(element))) return true;
          const members = type?.getProperties() ?? [];
          return members.length > 0 && members.every(member => /^L\d+$/.test(member.name));
        };
        const registry = type => type?.getProperties().some(property => {
          const member = checker.getTypeOfSymbolAtLocation(property, property.valueDeclaration ?? property.declarations?.[0]);
          const order = member.getProperties().some(candidate => candidate.declarations?.some(declaration =>
            declaration.getSourceFile().fileName.endsWith('/sim/level/level.ts') && ts.isPropertySignature(declaration) &&
            ts.isComputedPropertyName(declaration.name) && declaration.name.expression.getText() === 'levelOrderBrand'));
          return order || member.getCallSignatures().some(signature => {
            const result = signature.getReturnType(), element = result.getNumberIndexType();
            return element && (levelId(element) || packageValue(element)) || levelId(result) || packageValue(result) || levelNumber(result);
          });
        });
        const constant = (node, seen = new Set()) => {
          if (!node || seen.has(node)) return;
          seen.add(node);
          const type = typeOf(node);
          if (type?.isNumberLiteral?.() || type?.isStringLiteral?.()) return type.value;
          if (['TSAsExpression', 'TSTypeAssertion', 'TSNonNullExpression', 'ChainExpression'].includes(node.type)) return constant(node.expression, seen);
          if (node.type === 'Literal') return node.value;
          if (node.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0].value.cooked;
          if (node.type === 'UnaryExpression' && ['+', '-'].includes(node.operator)) {
            const value = constant(node.argument, seen);
            if (typeof value === 'number') return node.operator === '-' ? -value : value;
          }
          if (node.type === 'BinaryExpression') {
            const left = constant(node.left, seen), right = constant(node.right, seen);
            if (node.operator === '+' && left !== undefined && right !== undefined) return left + right;
            if (typeof left === 'number' && typeof right === 'number') {
              if (node.operator === '-') return left - right;
              if (node.operator === '*') return left * right;
              if (node.operator === '/') return left / right;
            }
          }
        };
        const progress = node => levelNumber(typeOf(node)) || node?.type === 'BinaryExpression' && (progress(node.left) || progress(node.right));
        const forbidden = value => typeof value === 'number' && !(owner && Math.abs(value - Number(owner)) <= 1);
        const numeric = node => forbidden(constant(node));
        const barePrefix = node => /^L$/i.test(String(constant(node)));
        const report = node => context.report({ node, message: 'Numeric or foreign level identity: use the registry type and the owning level, or a declared campaign entry.' });
        const own = node => {
          if (constant(node) === `L${owner}`) return true;
          const ids = parts(typeOf(node));
          if (ids.length && ids.every(part => part.isStringLiteral?.() && part.value === `L${owner}`)) return true;
          const type = typeOf(node), id = packageValue(type) && type.getProperty('id');
          const idType = id && checker.getTypeOfSymbolAtLocation(id, typed(node));
          return idType?.isStringLiteral?.() && idType.value === `L${owner}`;
        };
        const contractSource = program.getSourceFile(path.resolve(import.meta.dirname, 'src/sim/level/level.ts'));
        const contractModule = contractSource && checker.getSymbolAtLocation(contractSource);
        const packageSymbol = contractModule && checker.getExportsOfModule(contractModule).find(symbol => symbol.name === 'LevelPackage');
        let packageType = packageSymbol && checker.getDeclaredTypeOfSymbol(packageSymbol);
        const registrySource = program.getSourceFile(path.resolve(import.meta.dirname, 'src/sim/level/levelRegistry.ts'));
        const registryModule = registrySource && checker.getSymbolAtLocation(registrySource);
        const supplierDeclaration = registryModule && checker.getExportsOfModule(registryModule)
          .find(symbol => symbol.name === 'declaredSupplier')?.valueDeclaration;
        const supplierSelection = node => {
          for (let current = typed(node); current; current = current.parent)
            if (ts.isFunctionDeclaration(current) || ts.isFunctionExpression(current) || ts.isArrowFunction(current)) return current === supplierDeclaration;
          return false;
        };
        let concretePackage;
        const findPackage = node => {
          if (concretePackage) return;
          if (ts.isTypeReferenceNode(node) && !node.typeArguments) {
            let symbol = checker.getSymbolAtLocation(node.typeName);
            if (symbol?.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
            if (symbol === packageSymbol) concretePackage = checker.getTypeFromTypeNode(node);
          }
          ts.forEachChild(node, findPackage);
        };
        if (registrySource) findPackage(registrySource);
        if (concretePackage) packageType = concretePackage;
        const packageTypes = new Map();
        const packageValue = type => parts(type).some(part => {
          if (part.flags & ts.TypeFlags.TypeParameter) part = checker.getBaseConstraintOfType(part) ?? part;
          if (!(part.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection | ts.TypeFlags.TypeParameter)) || !packageType) return false;
          if (!packageTypes.has(part)) packageTypes.set(part, checker.isTypeAssignableTo(part, packageType));
          return packageTypes.get(part);
        });
        const identity = node => levelId(typeOf(node)) || packageValue(typeOf(node));
        const levelIdRead = type => parts(type).some(part => part.isStringLiteral?.() && /^L\d+$/.test(part.value));
        const idsSymbol = contractModule && checker.getExportsOfModule(contractModule).find(symbol => symbol.name === 'levelIds');
        const idsType = idsSymbol && checker.getTypeOfSymbolAtLocation(idsSymbol, contractSource);
        const ids = (idsType?.getProperties() ?? []).filter(property => /^\d+$/.test(property.name))
          .sort((a, b) => Number(a.name) - Number(b.name)).map(property => checker.getTypeOfSymbolAtLocation(property, contractSource))
          .filter(type => type.isStringLiteral?.()).map(type => type.value);
        const ownerPosition = ids.indexOf(`L${owner}`) + 1;
        const position = node => {
          const values = [];
          for (const part of parts(typeOf(node))) {
            const marker = part.getProperties().find(property => property.declarations?.some(declaration =>
              declaration.getSourceFile().fileName.endsWith('/sim/level/level.ts') && ts.isPropertySignature(declaration) &&
              ts.isComputedPropertyName(declaration.name) && declaration.name.expression.getText() === 'levelNumberBrand'));
            if (!marker) return;
            const tag = checker.getTypeOfSymbolAtLocation(marker, typed(node));
            for (const identity of tag.isUnion?.() ? tag.types : [tag]) {
              if (identity.flags & ts.TypeFlags.Null) values.push(0);
              else if (identity.isStringLiteral?.() && ids.includes(identity.value)) values.push(ids.indexOf(identity.value) + 1);
              else return;
            }
          }
          return values;
        };
        const input = (node, seen = new Set()) => {
          if (!node || seen.has(node)) return false;
          seen.add(node);
          if (node.type === 'ThisExpression') return true;
          if (node.type === 'AssignmentExpression') return own(node.right) || input(node.right, seen);
          if (node.type === 'LogicalExpression')
            return own(node.left) && input(node.right, seen) || input(node.left, seen) && own(node.right);
          if (node.type === 'ObjectExpression') {
            const id = node.properties.find(property => property.type === 'Property' && (property.key.name ?? property.key.value) === 'id');
            if (id) return own(id.value) || input(id.value, seen);
            const packages = node.properties.filter(property => property.type === 'SpreadElement' && packageValue(typeOf(property.argument)));
            return packages.length > 0 && packages.every(property => own(property.argument) || input(property.argument, new Set(seen)));
          }
          if (node.type === 'ChainExpression') return input(node.expression, seen);
          if (node.type === 'MemberExpression') return input(node.object, seen);
          if (node.type !== 'Identifier') return false;
          const symbol = checker.getSymbolAtLocation(typed(node));
          return symbol?.declarations?.some(declaration => {
            if (ts.isParameter(declaration)) return true;
            if (ts.isVariableDeclaration(declaration) && declaration.initializer)
              return input(services.tsNodeToESTreeNodeMap.get(declaration.initializer), seen);
            if (ts.isBindingElement(declaration)) {
              const parent = declaration.parent.parent;
              if (ts.isParameter(parent)) return true;
              if (ts.isVariableDeclaration(parent) && parent.initializer)
                return input(services.tsNodeToESTreeNodeMap.get(parent.initializer), seen);
            }
            return false;
          }) ?? false;
        };
        return {
          CallExpression(node) {
            const result = typeOf(node), args = node.arguments;
            if (owner && levelNumber(result)) {
              const positions = position(node);
              if (!positions?.length || positions.some(value => Math.abs(value - ownerPosition) > 1)) report(node);
            }
            if (owner && collection(result)) report(node);
            if (owner && args.some(arg => collection(typeOf(arg)) || registry(typeOf(arg)))) report(node);
            if (levelNumber(result) && args.some(numeric)) report(node);
            if ((args.some(progress) || levelNumber(typeOf(node.callee.object)?.getNumberIndexType?.())) && args.some(numeric)) report(node);
            const receiver = node.callee.type === 'MemberExpression' && node.callee.object;
            if (receiver && levelIdRead(typeOf(receiver)) && args.length) report(node);
            if (args.some(progress) && (receiver?.type === 'ArrayExpression' && receiver.elements.some(numeric) ||
              parts(typeOf(receiver)?.getNumberIndexType?.()).some(element => element.isNumberLiteral?.() && forbidden(element.value)))) report(node);
            if (receiver && ordered(receiver) && identity(node)) {
              const parameter = checker.getResolvedSignature(typed(node))?.parameters[0];
              const target = parameter && checker.getTypeOfSymbolAtLocation(parameter, typed(node));
              if (target && target.flags & ts.TypeFlags.NumberLike) report(node);
            }
            if (receiver && parts(result).every(part => part.flags & ts.TypeFlags.StringLike) && (barePrefix(receiver) || receiver.type === 'ArrayExpression' && receiver.elements.some(barePrefix)) && args.length) report(node);
            // JS tools do not run checkJs: enforce the compiler's branded parameter assignability here.
            if (/\.[cm]?js$/.test(context.filename)) {
              const signature = checker.getResolvedSignature(typed(node));
              signature?.parameters.forEach((parameter, index) => {
                const target = checker.getTypeOfSymbolAtLocation(parameter, typed(node));
                const argument = args[index];
                if (argument && (levelNumber(target) || levelId(target)) && !checker.isTypeAssignableTo(typeOf(argument), target)) report(argument);
              });
            }
          },
          MemberExpression(node) {
            if (node.computed && ordered(node.object) && !supplierSelection(node) &&
              (numeric(node.property) || node.property.type === 'BinaryExpression')) report(node);
            // The namespace's branded progress constant is also identity when fetched without an owner.
            if (owner && registry(typeOf(node.object)) && (levelNumber(typeOf(node)) || collection(typeOf(node)) ||
              typeOf(node)?.getCallSignatures().some(signature => collection(signature.getReturnType()) || levelId(signature.getReturnType()))) &&
              !(node.parent?.type === 'CallExpression' && node.parent.callee === node && node.parent.arguments.some(own))) report(node);
          },
          ImportSpecifier(node) {
            if (!/\.[cm]?js$/.test(context.filename)) return;
            const module = checker.getSymbolAtLocation(typed(node.parent.source));
            if (module && registry(checker.getTypeOfSymbolAtLocation(module, typed(node.parent.source))) && !checker.getExportsOfModule(module).some(symbol => symbol.name === (node.imported.name ?? node.imported.value))) report(node);
          },
          ':expression'(node) {
            if (!owner || node.type === 'Literal' || !ts.isInExpressionContext(typed(node))) return;
            if (node.parent?.type === 'AssignmentExpression' && node.parent.left === node) return;
            if (node.type === 'Identifier' && node.parent?.type === 'MemberExpression' && node.parent.property === node && !node.parent.computed) return;
            if (identity(node) && !own(node) && !input(node)) report(node);
            if (levelNumber(typeOf(node))) {
              const positions = position(node);
              if (positions?.length === 1 && Math.abs(positions[0] - ownerPosition) > 1 && !input(node)) report(node);
            }
          },
          Identifier(node) {
            const propertyName = node.parent?.type === 'MemberExpression' && node.parent.property === node && !node.parent.computed;
            const symbol = checker.getSymbolAtLocation(typed(node));
            // JS is not checked by tsc: unresolved references cannot silently become an untyped identity API.
            if (/\.[cm]?js$/.test(context.filename) && !propertyName && ts.isInExpressionContext(typed(node)) && !symbol) report(node);
            if (!owner || !levelNumber(typeOf(node))) return;
            const resolved = symbol?.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
            if (resolved?.declarations?.some(declaration => declaration.getSourceFile().fileName.endsWith('/sim/level/level.ts'))) report(node);
          },
          SwitchCase(node) { if (node.test && progress(node.parent.discriminant) && numeric(node.test)) report(node); },
          BinaryExpression(node) {
            if (['===', '!==', '==', '!=', '>', '>=', '<', '<='].includes(node.operator) &&
              (progress(node.left) && numeric(node.right) || progress(node.right) && numeric(node.left))) report(node);
            if (node.operator === '+' && (barePrefix(node.left) || barePrefix(node.right))) report(node);
          },
          TemplateLiteral(node) {
            let segment = node.quasis[0]?.value.cooked ?? '';
            node.expressions.forEach((expression, index) => {
              const value = constant(expression);
              if (value !== undefined) segment += value;
              else {
                if (/(^|[^A-Za-z0-9])[lL]$/.test(segment)) report(node);
                segment = '';
              }
              segment += node.quasis[index + 1]?.value.cooked ?? '';
            });
          },
        };
      },
    },
    'no-cross-level': {
      meta: { type: 'problem', schema: [] },
      create: context => {
        const file = context.filename.replaceAll('\\', '/');
        const owner = /(?:^|\/)L(10|[1-9])\//.exec(file)?.[1];
        const program = context.sourceCode.parserServices?.program;
        const checker = program?.getTypeChecker();
        const nodeMap = context.sourceCode.parserServices?.esTreeNodeToTSNodeMap;
        if (!owner) return {};
        if (!program) return { Program(node) { context.report({ node, message: 'Level identity rules require TypeScript type information.' }); } };
        // QA evidence descriptions may name acceptance ids and comparison levels; executable identities still fail.
        const qaDescriptionKeys = new Set(['clause', 'review', 'subjectiveReview', 'remainingChecks', 'criterion', 'description', 'note', 'method']);
        const qaDescription = node => {
          if (!file.includes('/tools/qa/acceptance/levels/')) return false;
          let value = node.parent?.type === 'TemplateLiteral' ? node.parent : node,
            parent = value.parent;
          if (parent?.type === 'Property' && parent.value === value) {
            return qaDescriptionKeys.has(parent.key?.name ?? parent.key?.value);
          }
          const sceneOutput = parent?.type === 'CallExpression' && parent.callee?.name === 'out' && parent.arguments[0] === value &&
            value.type === 'TemplateLiteral' && sceneReferences.some(reference => {
              if (!reference.files.some(source => path.resolve(import.meta.dirname, source) === path.resolve(file))) return false;
              const ids = [...context.sourceCode.getText(value).matchAll(/[lL](10|[1-9])(?![0-9])/g)].map(match => Number(match[1]));
              return ids.length > 0 && ids.every(id => id === reference.level || reference.reads.includes(id));
            });
          if (sceneOutput) return true;
          if (parent?.type === 'CallExpression' && parent.callee?.type === 'Identifier' && parent.callee.name === 'add') {
            const index = parent.arguments.indexOf(value);
            if (index === 1 || index === 3) return true;
          }
          const mapCall = parent?.type === 'ArrayExpression' && parent.parent?.type === 'MemberExpression' && parent.parent.property?.name === 'map'
            ? parent.parent.parent
            : null;
          if (mapCall?.type === 'CallExpression') {
            const callback = mapCall.arguments[0];
            return callback?.params?.some(param => param.type === 'Identifier' && param.name === 'clause') ?? false;
          }
          return false;
        };
      const checkId = (node, value) => {
          const call = node.parent?.type === 'CallExpression' || node.parent?.type === 'NewExpression' ? node.parent : null;
          if (call?.callee?.type === 'Identifier' && call.callee.name === 'Rng' && call.arguments[1] === node) return;
          if (call?.callee?.name === 'crop' && call.arguments[0] === node && typeof value === 'string') {
            const foreign = [...value.matchAll(/(?:^|[^A-Za-z0-9])[lL](10|[1-9])(?![0-9])/g)].map(match => Number(match[1]));
            if (foreign.length && sceneReferences.some(reference => reference.level === Number(owner) && foreign.every(id => reference.reads.includes(id)) &&
              reference.files.some(source => path.resolve(import.meta.dirname, source) === path.resolve(file)))) return;
          }
          if (qaDescription(node)) return;
          if (typeof value !== 'string') return;
          if (/^[lL]$/.test(value)) context.report({ node, message: `Level ${owner} cannot construct level identities.` });
          const pattern = /(^|[^A-Za-z0-9])([lL](10|[1-9])(?![0-9]))/g;
          const identities = [...value.matchAll(pattern)];
          if (identities.some(match => match[2].slice(1).replace(/^0+/, '') !== owner))
            context.report({ node, message: `Level ${owner} cannot name another level's ids.` });
        };
        const checkLevel = (node, value) => {
          if (typeof value !== 'string') return;
          const match = /(?:^|[^A-Za-z0-9])[lL](10|[1-9])(?![0-9])/.exec(value);
          if (!match || match[1] === owner) return;
          const sceneCall = node.parent?.type === 'CallExpression' ? node.parent : null;
          if (sceneCall?.callee?.name === 'crop' && sceneCall.arguments[0] === node &&
              sceneReferences.some(reference => reference.level === Number(owner) && reference.reads.includes(Number(match[1])) &&
                reference.files.some(source => path.resolve(import.meta.dirname, source) === path.resolve(file)))) return;
          const member = node.parent?.type === 'MemberExpression' && node.parent.property === node ? node.parent : null;
          if (member) {
            const recordName = campaignRecordAt(context, node.range[0]);
            if (campaignHandovers.some(seam =>
              seam.readingLevels.includes(Number(owner)) && seam.members.includes(value) &&
              recordName === seam.field.split('.')[0],
            )) return;
          }
          context.report({ node, message: `Level ${owner} cannot name another level's ids.` });
        };
        const numericLevelConcat = node => {
          if (node.operator !== '+') return;
          if ([node.left, node.right].some(part => part.type === 'Literal' && typeof part.value === 'string' && /^[lL]$/.test(part.value)))
            context.report({ node, message: `Level ${owner} cannot construct another level's ids.` });
        };
        return {
          ImportDeclaration(node) {
            if (!program && node.source?.value && /(?:sim\/level\/(?:level|levelRegistry)|levels\/registry)(?:\.ts)?$/.test(node.source.value))
              context.report({ node, message: `Level ${owner} cannot import level-index/order modules without type information.` });
          },
          ImportExpression(node) {
            if (node.source?.type !== 'Literal') {
              const sourceType = checker.getTypeAtLocation(nodeMap.get(node.source));
              if (!sourceType.isStringLiteral?.() || /sim\/level/.test(sourceType.value))
                context.report({ node, message: 'Dynamic imports must have a provable owner-safe source; level order modules need a literal source.' });
            }
            if (!program && node.source?.type === 'Literal' && /(?:sim\/level\/(?:level|levelRegistry)|levels\/registry)(?:\.ts)?$/.test(node.source.value))
              context.report({ node, message: `Level ${owner} cannot dynamically import level-index/order modules without type information.` });
          },
          Literal: node => {
            const ancestors = context.sourceCode.getAncestors(node);
            const call = [...ancestors].reverse().find(parent => parent.type === 'CallExpression');
            if (call && call.arguments?.[1] === node && checker) {
              const symbol = checker.getSymbolAtLocation(nodeMap.get(call.callee));
              const resolved = symbol?.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
              const constructor = resolved?.declarations?.some(declaration => declaration.name?.getText() === 'declaredCampaignEntry' && declaration.getSourceFile().fileName.endsWith('/sim/progression/Campaign.ts'));
              const entry = campaignEntries[call.arguments[0]?.value];
              if (constructor && entry?.destinationLevel === Number(owner) && node.value === `L${entry.sourceLevel}`) return;
            }
            checkId(node, node.value);
          },
          TemplateLiteral: node => {
            node.quasis.forEach(quasi => checkId(quasi, quasi.value.cooked));
            if (/^L\$\{/.test(context.sourceCode.getText(node))) context.report({ node, message: `Level ${owner} cannot interpolate another level's ids.` });
            if (node.quasis.some(quasi => /(?:^|[^A-Za-z0-9])[lL]$/.test(quasi.value.cooked ?? '')))
              context.report({ node, message: `Level ${owner} cannot interpolate another level's ids.` });
          },
          MemberExpression: node => {
            if (!node.computed && node.property.type === 'Identifier') checkLevel(node.property, node.property.name);
            else if (node.computed && node.property.type === 'Literal') checkLevel(node.property, node.property.value);
          },
          Property: node => {
            if (!node.computed && node.key.type === 'Identifier') checkLevel(node.key, node.key.name);
            else if (node.computed && node.key.type === 'Literal') checkLevel(node.key, node.key.value);
          },
          BinaryExpression: numericLevelConcat,

        };
      },
    },
    // A level package comparing its own level or mission-def id is redundant: it runs only for that package, and the
    // comparison invites copying the pattern into shared code. Keep `world.scenario` checks (a sandbox may run the
    // package's mission on another scenario).
    'no-self-id': {
      meta: { type: 'suggestion', schema: [] },
      create: context => {
        const own = /\/src\/levels\/(L\d+)\//.exec(context.filename.replaceAll('\\', '/'))?.[1];
        if (!own) return {};
        const isOwnId = node => node?.type === 'Literal' && node.value === own;
        const unwrap = node => (node?.type === 'ChainExpression' ? node.expression : node);
        const chain = node => {
          const parts = [];
          let current = unwrap(node);
          while (current?.type === 'MemberExpression' && !current.computed && current.property.type === 'Identifier') {
            parts.unshift(current.property.name);
            current = unwrap(current.object);
          }
          if (current?.type === 'Identifier') parts.unshift(current.name);
          return parts;
        };
        const check = (idNode, other) => {
          const id = unwrap(idNode);
          if (!isOwnId(other) || id?.type !== 'MemberExpression' || id.computed || id.property.name !== 'id') return;
          const parts = chain(id.object);
          if (!parts.some(part => part === 'world' || part === 'mission' || part === 'missions')) return;
          if (!parts.some(part => part === 'level' || part === 'def')) return;
          context.report({ node: id, message: `The package already owns level '${own}'; drop the self level-id test.` });
        };
        return {
          BinaryExpression: node => {
            if (!['===', '!==', '==', '!='].includes(node.operator)) return;
            check(node.left, node.right);
            check(node.right, node.left);
          },
          SwitchCase: node => {
            if (node.test) check(node.parent.discriminant, node.test);
          },
          CallExpression: node => {
            if (node.callee?.type !== 'MemberExpression' || node.callee.computed || node.callee.property.name !== 'includes') return;
            const values = node.callee.object;
            if (values?.type !== 'ArrayExpression' || !values.elements.some(isOwnId)) return;
            const id = unwrap(node.arguments[0]);
            if (id?.type !== 'MemberExpression' || id.computed || id.property.name !== 'id') return;
            const parts = chain(id.object);
            if (
              parts.some(part => part === 'world' || part === 'mission' || part === 'missions') &&
              parts.some(part => part === 'level' || part === 'def')
            ) {
              context.report({ node: id, message: `The package already owns level '${own}'; drop the self level-id test.` });
            }
          },
        };
      },
    },
    // A mission-state or checkpoint name ('cure-released', `found-${id}`, checkpoint === 'cure-disperse-ready') in shared code
    // is a level's story steering a shared system: the level answers a world flag instead (src/sim/level/worldFlags.ts).
    'no-mission-state-literal': {
      meta: { type: 'suggestion', schema: [] },
      create: context => {
        const NON_STATE = new Set([
          'get',
          'set',
          'has',
          'delete',
          'size',
          'values',
          'keys',
          'entries',
          'length',
          'push',
          'includes',
          'map',
        ]);
        const MISSION = /^(missions?|state|def|m|s)$/;
        // These words also have established, typed meanings in shared civilian and weapon data.
        const civilianProps = new Set(['parcel', 'bat']);
        const weaponKinds = new Set(['bat', 'axe', 'handgun']);
        const nameOf = node =>
          node.type === 'Identifier'
            ? node.name
            : node.type === 'Literal' && typeof node.value === 'string'
              ? node.value
              : node.type === 'MemberExpression' && !node.computed
                ? node.property.name
                : null;
        const literal = node => (node.type === 'Literal' && typeof node.value === 'string') || node.type === 'TemplateLiteral';
        const report = node =>
          context.report({
            node,
            message: 'Mission-state name in shared code: read a world flag (src/sim/level/worldFlags.ts) or level data.',
          });
        // An explicitly typed civilian hand prop is a shared presentation value, not a mission item.
        const civilianPropArgument = (node, call) => {
          if (call.callee.type !== 'Identifier') return false;
          let scope = context.sourceCode.getScope(node);
          while (scope) {
            const variable = scope.set.get(call.callee.name);
            if (variable) {
              const declaration = variable.defs.find(def => def.node.type === 'VariableDeclarator')?.node;
              const fn = declaration?.init;
              if (fn?.type !== 'ArrowFunctionExpression' && fn?.type !== 'FunctionExpression') return false;
              const parameter = fn.params[call.arguments.indexOf(node)];
              const type = parameter?.typeAnnotation?.typeAnnotation;
              return type?.type === 'TSTypeReference' && type.typeName.type === 'Identifier' && type.typeName.name === 'CivilianProp';
            }
            scope = scope.upper;
          }
          return false;
        };
        const checkId = (node, value) => {
          const parent = node.parent;
          const indexedId =
            parent.type === 'MemberExpression' &&
            parent.computed &&
            parent.property === node &&
            !['layout', 'source'].includes(nameOf(parent.object.object ?? {}) ?? '') &&
            ['actors', 'anchors', 'items', 'gates'].includes(parent.object.name ?? parent.object.property?.name);
          const listedId =
            parent.type === 'CallExpression' &&
            parent.arguments[0] === node &&
            parent.callee.type === 'MemberExpression' &&
            ['includes', 'indexOf'].includes(parent.callee.property.name);
          const namedCollection = listedId && ['items', 'actors', 'gates', 'anchors'].includes(nameOf(parent.callee.object));
          const missionCall =
            parent.type === 'CallExpression' &&
            parent.arguments[0] === node &&
            parent.callee.type === 'MemberExpression' &&
            ['collect', 'setGate'].includes(parent.callee.property.name);
          if (!indexedId && !namedCollection && !missionCall && !singleLevelMissionIds.has(value)) return;
          const rawOther = parent.type === 'BinaryExpression' ? (parent.left === node ? parent.right : parent.left) : null;
          const binaryOther = rawOther?.type === 'ChainExpression' ? rawOther.expression : rawOther;
          const comparedId =
            parent.type === 'BinaryExpression' &&
            ['===', '!=='].includes(parent.operator) &&
            /^(id|key|item)$/.test(nameOf(binaryOther ?? {}) ?? '');
          let propScope = binaryOther?.type === 'Identifier' ? context.sourceCode.getScope(node) : null;
          let propType = '';
          while (propScope && binaryOther?.type === 'Identifier') {
            const variable = propScope.set.get(binaryOther.name);
            if (variable) {
              const annotation = variable.defs[0]?.name?.typeAnnotation;
              if (annotation) propType = context.sourceCode.getText(annotation);
              break;
            }
            propScope = propScope.upper;
          }
          const otherName = nameOf(binaryOther ?? {});
          const sharedComparison =
            (value === 'exit' && ['phase', 'kind'].includes(otherName)) ||
            (value === 'bat' && otherName === 'courierMelee') ||
            (civilianProps.has(value) && binaryOther?.type === 'Identifier' && /\bCivilianProp\b/.test(propType));
          const resolvedAnchor =
            parent.type === 'CallExpression' &&
            parent.arguments[0] === node &&
            parent.callee.type === 'Identifier' &&
            parent.callee.name === 'anchor';
          const sharedPhysicalAnchor =
            resolvedAnchor && context.filename.includes('/src/content/districts/') && sharedDistrictAnchors.has(value);
          const vehicleFixture =
            value === 'apc' &&
            parent.type === 'CallExpression' &&
            parent.callee.type === 'MemberExpression' &&
            ['get', 'set'].includes(nameOf(parent.callee.property)) &&
            parent.callee.object.type === 'MemberExpression' &&
            parent.callee.object.object.type === 'ThisExpression' &&
            nameOf(parent.callee.object.property) === 'vehicles';
          const sharedPropArgument = civilianProps.has(value) && parent.type === 'CallExpression' && civilianPropArgument(node, parent);
          const conditionalOwner = parent.type === 'ConditionalExpression' ? parent.parent : null;
          const errorMessage =
            value === 'exit' &&
            conditionalOwner?.type === 'TemplateLiteral' &&
            conditionalOwner.parent.type === 'NewExpression' &&
            nameOf(conditionalOwner.parent.callee) === 'Error';
          const sharedPropChoice =
            civilianProps.has(value) && conditionalOwner?.type === 'CallExpression' && civilianPropArgument(parent, conditionalOwner);
          const wrapped = ['TSAsExpression', 'TSSatisfiesExpression', 'TSTypeAssertion'].includes(parent.type);
          const contextNode = wrapped ? parent.parent : parent;
          const valueNode = wrapped ? parent : node;
          const assignment = contextNode.type === 'AssignmentExpression' && contextNode.right === valueNode ? contextNode.left : null;
          const assignmentObject = assignment?.type === 'MemberExpression' && !assignment.computed ? assignment.object : null;
          let bindingScope = assignmentObject?.type === 'Identifier' ? context.sourceCode.getScope(node) : null;
          let assignmentType = '';
          while (bindingScope && assignmentObject?.type === 'Identifier') {
            const variable = bindingScope.set.get(assignmentObject.name);
            if (variable) {
              const declaration = variable.defs.find(def => def.node.type === 'VariableDeclarator')?.node;
              if (declaration?.id.typeAnnotation) assignmentType = context.sourceCode.getText(declaration.id.typeAnnotation);
              break;
            }
            bindingScope = bindingScope.upper;
          }
          const sharedAssignment =
            assignment?.type === 'MemberExpression' &&
            !assignment.computed &&
            ((nameOf(assignment.property) === 'phase' && value === 'exit') ||
              (nameOf(assignment.property) === 'id' && value === 'headlamp' && /\btypeof\s+footprint\b/.test(assignmentType)));
          const namedField =
            contextNode.type === 'Property' &&
            contextNode.value === valueNode &&
            /^(actor|anchor|item|gate)(Id)?$/.test(nameOf(contextNode.key) ?? '');
          const propertyObject = contextNode.type === 'Property' ? contextNode.parent : null;
          const propertyName = contextNode.type === 'Property' ? nameOf(contextNode.key) : null;
          const sibling = name =>
            propertyObject?.type === 'ObjectExpression'
              ? propertyObject.properties.find(p => p.type === 'Property' && nameOf(p.key) === name)?.value
              : null;
          const asset = sibling('asset');
          const kind = sibling('kind');
          const objectOwner = propertyObject?.type === 'ObjectExpression' ? propertyObject.parent : null;
          const ownerType = objectOwner?.type === 'VariableDeclarator' ? objectOwner.id.typeAnnotation : null;
          const sharedProperty =
            (propertyName === 'id' && context.filename.includes('/src/content/districts/') && sharedDistrictAnchors.has(value)) ||
            (propertyName === 'id' &&
              value === 'apc' &&
              asset?.type === 'Literal' &&
              typeof asset.value === 'string' &&
              asset.value.startsWith('veh.')) ||
            (propertyName === 'id' && value === 'exit' && kind?.type === 'Literal' && kind.value === 'gate' && !levelGateIds.has(value)) ||
            (['phase', 'kind'].includes(propertyName) && value === 'exit') ||
            (propertyName === 'courierMelee' && value === 'bat') ||
            (weaponKinds.has(value) && ownerType && /\bPickupFanfare\b/.test(context.sourceCode.getText(ownerType)));
          const arrayOwner = parent.type === 'ArrayExpression' ? parent.parent : null;
          const collection =
            arrayOwner && ['TSAsExpression', 'TSSatisfiesExpression', 'TSTypeAssertion'].includes(arrayOwner.type)
              ? arrayOwner.parent
              : arrayOwner;
          const collectionName =
            collection?.type === 'VariableDeclarator'
              ? nameOf(collection.id)
              : collection?.type === 'Property'
                ? nameOf(collection.key)
                : null;
          const namedList =
            collection?.type === 'VariableDeclarator' || (!!collectionName && /(?:actor|anchor|item|gate|mission)/i.test(collectionName));
          const listVariable =
            arrayOwner?.type === 'ForOfStatement' && arrayOwner.left.type === 'VariableDeclaration'
              ? nameOf(arrayOwner.left.declarations[0]?.id ?? {})
              : null;
          const setOwner = arrayOwner?.type === 'NewExpression' && nameOf(arrayOwner.callee) === 'Set' ? arrayOwner.parent : null;
          const setName = setOwner?.type === 'VariableDeclarator' ? nameOf(setOwner.id) : null;
          const includes = arrayOwner?.type === 'MemberExpression' && nameOf(arrayOwner.property) === 'includes' ? arrayOwner.parent : null;
          const included = includes?.type === 'CallExpression' ? nameOf(includes.arguments[0] ?? {}) : null;
          const sharedList =
            (weaponKinds.has(value) && (listVariable === 'weapon' || (!!setName && /weapon/i.test(setName)) || included === 'weapon')) ||
            (value === 'exit' && included === 'edge');
          let sharedType = false;
          if (parent.type === 'TSLiteralType')
            for (let ancestor = parent.parent, depth = 0; ancestor && depth < 6; ancestor = ancestor.parent, depth++) {
              if (civilianProps.has(value) && ancestor.type === 'TSTypeAliasDeclaration' && ancestor.id.name === 'CivilianProp') {
                sharedType = true;
                break;
              }
              if (
                ancestor.type === 'TSPropertySignature' &&
                ((value === 'bat' && ['courierMelee', 'weapon'].includes(nameOf(ancestor.key))) ||
                  (value === 'exit' && ['edge', 'phase', 'kind'].includes(nameOf(ancestor.key))))
              ) {
                sharedType = true;
                break;
              }
            }
          const sharedUse =
            sharedPhysicalAnchor ||
            vehicleFixture ||
            sharedPropArgument ||
            errorMessage ||
            sharedPropChoice ||
            (parent.type === 'BinaryExpression' && sharedComparison) ||
            sharedAssignment ||
            (contextNode.type === 'Property' && contextNode.value === valueNode && sharedProperty) ||
            (parent.type === 'ArrayExpression' && sharedList && !namedList) ||
            sharedType;
          if (
            indexedId ||
            namedCollection ||
            missionCall ||
            (singleLevelMissionIds.has(value) && (!sharedUse || comparedId || namedField || namedList))
          )
            context.report({
              node,
              message: `Single-level mission id '${value}' in shared code: move the id into its level package or expose it through level data.`,
            });
        };
        return {
          Literal: node => {
            if (typeof node.value === 'string') checkId(node, node.value);
          },
          TemplateLiteral: node => {
            if (!node.expressions.length) checkId(node, node.quasis[0].value.cooked ?? '');
          },
          MemberExpression: node => {
            if (
              !node.computed &&
              ['actors', 'anchors', 'items', 'gates'].includes(nameOf(node.object)) &&
              node.property.type === 'Identifier' &&
              singleLevelMissionIds.has(node.property.name)
            )
              context.report({ node, message: `Single-level mission id '${node.property.name}' in shared code: use level data.` });
            if (nameOf(node.object) !== 'states') return;
            if (
              node.computed
                ? literal(node.property)
                : MISSION.test(nameOf(node.object.object ?? {}) ?? '') && !NON_STATE.has(node.property.name)
            )
              report(node);
          },
          BinaryExpression: node => {
            if (!['===', '!==', '==', '!='].includes(node.operator)) return;
            const [a, b] = [node.left, node.right].map(n => (n.type === 'ChainExpression' ? n.expression : n));
            if (
              (nameOf(a) === 'checkpoint' && a.type === 'MemberExpression' && literal(b)) ||
              (nameOf(b) === 'checkpoint' && b.type === 'MemberExpression' && literal(a))
            )
              report(node);
          },
        };
      },
    },
  },
};

// Host libm differs between macOS arm64 and Linux x64 for these functions (and for `**` with exponents other than 2), so
// simulation-feeding code uses src/core/deterministicMath.ts instead (one bit-identical result on every platform).
levelIds.rules['no-mission-id-literal'] = {
  meta: { type: 'suggestion', schema: [] },
  create: context => {
    const { Literal, TemplateLiteral, MemberExpression } = levelIds.rules['no-mission-state-literal'].create(context);
    return {
      Literal,
      TemplateLiteral,
      MemberExpression: node => {
        const object = node.object.name ?? node.object.property?.name;
        if (['actors', 'anchors', 'items', 'gates'].includes(object)) MemberExpression(node);
      },
    };
  },
};

const HOST_MATH = new Set(['sin', 'cos', 'tan', 'atan', 'atan2', 'asin', 'acos', 'hypot', 'exp', 'log', 'pow']);
// Behaviour lives in data (ActionDef, InfectedDef, vehicle and item defs), not in branches on a catalog id: `=== 'weapon.x'`
// in src/sim is a missing data field. Event discriminants (`event.type === 'infected.attack'`) are not ids.
const CATALOG_KINDS =
  'infected|weapon|ability|vehicle|veh|npc|char|inf|escort|device|obstacle|bld|veg|prop|arena|environment|hazard|upgrade|explosion|decal|kit|int|pickup|wpn';
const CATALOG_ID = new RegExp(`^(${CATALOG_KINDS})\\.`);
/** A literal naming catalog entries, not just a kind: `'bld.gym:'`, `'weapon.fire-axe'` (a kind or namespace test such as
 * `'veh.'` or `'upgrade.perk.'` is fine). */
const SPECIFIC_ID = new RegExp(`^(${CATALOG_KINDS})\\.[a-z0-9](?!.*\\.$)`);
/** A regex literal matching specific catalog ids: `/^infected\.(lion|zebra)$/`, `/^veh\.(?:sedan|suv)/` (not `/^veh\./`). */
const SPECIFIC_REGEX = new RegExp(`^\\^?(\\(\\?:)?\\(?(${CATALOG_KINDS})\\)?\\\\\\.[a-z0-9(]`);
/** String, array and regex calls that match ids. */
const ID_MATCHERS = new Set(['startsWith', 'endsWith', 'includes', 'indexOf', 'test', 'match']);
const idLiteral = (node, pattern) => node.type === 'Literal' && typeof node.value === 'string' && pattern.test(node.value);
const idAdvice = 'move the behaviour into its data (ActionDef/InfectedDef/vehicle/asset def).';
const catalogIds = {
  rules: {
    'no-id-branch': {
      meta: { type: 'suggestion', schema: [] },
      create: context => {
        const discriminant = node => node.type === 'MemberExpression' && !node.computed && node.property.name === 'type';
        const id = node => idLiteral(node, CATALOG_ID);
        return {
          BinaryExpression: node => {
            if (node.operator !== '===' && node.operator !== '!==') return;
            const [literal, other] = id(node.right) ? [node.right, node.left] : id(node.left) ? [node.left, node.right] : [];
            if (literal && !discriminant(other)) context.report({ node, message: `Branch on catalog id '${literal.value}': ${idAdvice}` });
          },
        };
      },
    },
    // The same branch written as a match: `id.startsWith('bld.gym:')`, `['weapon.bat', ...].includes(id)`,
    // `/^infected\.(lion|zebra)$/`. Kind tests (`id.startsWith('veh.')`, `/^bld\./`) are not branches on an id.
    'no-id-match': {
      meta: { type: 'suggestion', schema: [] },
      create: context => {
        const id = node => idLiteral(node, SPECIFIC_ID);
        const report = (node, what) => context.report({ node, message: `Match on catalog ids ${what}: ${idAdvice}` });
        return {
          CallExpression: node => {
            const callee = node.callee;
            if (callee.type !== 'MemberExpression' || callee.computed || !ID_MATCHERS.has(callee.property.name)) return;
            const arg = node.arguments[0];
            if (arg && id(arg)) report(node, `'${arg.value}' (${callee.property.name})`);
            else if (callee.object.type === 'ArrayExpression' && callee.object.elements.some(e => e && id(e)))
              report(node, `list (${callee.property.name})`);
          },
          Literal: node => node.regex && SPECIFIC_REGEX.test(node.regex.pattern) && report(node, `/${node.regex.pattern}/`),
        };
      },
    },
  },
};
const determinism = {
  rules: {
    'no-host-math': {
      meta: { type: 'problem', schema: [] },
      create: context => {
        const pow = node =>
          !(node.right.type === 'Literal' && node.right.value === 2) &&
          context.report({
            node,
            message: '`**` with an exponent other than 2 differs across platforms: use dPow (src/core/deterministicMath.ts).',
          });
        return {
          MemberExpression: node =>
            node.object.type === 'Identifier' &&
            node.object.name === 'Math' &&
            !node.computed &&
            HOST_MATH.has(node.property.name) &&
            context.report({
              node,
              message: `Math.${node.property.name} differs across platforms: use the d-function from src/core/deterministicMath.ts.`,
            }),
          BinaryExpression: node => node.operator === '**' && pow(node),
          AssignmentExpression: node => node.operator === '**=' && pow(node),
        };
      },
    },
  },
};

// Modules may export `testInternals(x)`: the same object typed with its private members exposed. It is a test-only
// seam, so only tests/ may import it; production code and tools use the public API.
// Infected cap arithmetic lives in src/sim/population (PopulationBudget: room, admits, excess). Comparing or
// subtracting the living count or the turn slots by hand elsewhere re-derives the rule (round-3 review R3-2).
const population = {
  rules: {
    'no-cap-arithmetic': {
      meta: { type: 'problem', schema: [] },
      create: context => ({
        'BinaryExpression > MemberExpression[property.name=/^(living|pendingTurns)$/][object.property.name="population"]': node =>
          context.report({ node, message: 'Cap arithmetic outside PopulationBudget: use population.room / admits / excess.' }),
      }),
    },
  },
};

const testSeams = {
  rules: {
    // Production code never imports test code (fixtures, helpers): what the running game or a QA build loads lives in src
    // (QA-only parts in src/debug, installed from main.ts behind __QA_HOOKS__).
    'no-test-import': {
      meta: { type: 'problem', schema: [] },
      create: context => {
        const tests = path.resolve(import.meta.dirname, 'tests') + path.sep;
        const check = (node, source) =>
          typeof source === 'string' &&
          source.startsWith('.') &&
          path.resolve(path.dirname(context.filename), source).startsWith(tests) &&
          context.report({ node, message: 'src imports tests/: move what production or QA code needs into src (QA-only: src/debug).' });
        return {
          ImportDeclaration: node => check(node, node.source.value),
          ImportExpression: node => check(node, node.source.value),
          ExportNamedDeclaration: node => node.source && check(node, node.source.value),
          ExportAllDeclaration: node => check(node, node.source.value),
          TSImportType: node => check(node, node.source?.value),
        };
      },
    },
    'no-test-internals': {
      meta: { type: 'problem', schema: [] },
      create: context => ({
        ImportSpecifier: node => {
          if (node.imported.name !== 'testInternals') return;
          // A per-level acceptance tool may use its own level's seam (R13-m9: one exposure for tests and the tool).
          const file = context.filename.split(path.sep).join('/');
          const level = /tools\/qa\/acceptance\/levels\/L([0-9]+)\//.exec(file)?.[1];
          let declaration = node.parent;
          while (declaration && declaration.type !== 'ImportDeclaration') declaration = declaration.parent;
          const source = declaration?.source?.value;
          if (level && typeof source === 'string' && new RegExp(`/levels/L${level}/`).test(source)) return;
          context.report({ node, message: '`testInternals` is a test-only seam: only tests/ and the same level\'s acceptance tools may import it.' });
        },
      }),
    },
  },
};

// QA tools reach game internals through `as unknown as` casts; tsc stays green because the cast is unchecked. This
// rule uses the type checker on tools/debug only: no structural re-typing of a repository class (private or missing
// members), no cast of the typed page globals, no `as any` over a class instance, no bracket access to a private name.
const privateCasts = {
  rules: {
    'no-private-cast': {
      meta: { type: 'problem', schema: [] },
      create(context) {
        const services = context.sourceCode.parserServices;
        if (!services?.program) return {};
        const checker = services.program.getTypeChecker();
        const repoClass = type => {
          const symbol = type.symbol ?? type.aliasSymbol;
          if (!symbol || !(symbol.flags & ts.SymbolFlags.Class)) return false;
          return (symbol.declarations ?? []).some(decl => !decl.getSourceFile().fileName.includes('/node_modules/'));
        };
        const privateNames = type =>
          new Set(
            type
              .getProperties()
              .filter(symbol => {
                const decl = symbol.valueDeclaration ?? symbol.declarations?.[0];
                return !!decl && (ts.getCombinedModifierFlags(decl) & ts.ModifierFlags.Private) !== 0;
              })
              .map(symbol => symbol.getName()),
          );
        const typeLiteralNames = typeNode => {
          const names = new Set();
          const visit = node => {
            if (!node) return;
            if (node.type === 'TSTypeLiteral')
              for (const member of node.members) {
                const key = member.key ?? member.name;
                if (key && (key.type === 'Identifier' || key.type === 'Literal')) names.add(key.name ?? key.value);
              }
            if (node.type === 'TSUnionType' || node.type === 'TSIntersectionType') node.types.forEach(visit);
            if (node.type === 'TSParenthesizedType') visit(node.typeAnnotation);
          };
          visit(typeNode);
          return names;
        };
        const unwrap = expression => {
          while (
            expression.type === 'ParenthesizedExpression' ||
            expression.type === 'TSNonNullExpression' ||
            expression.type === 'TSAsExpression'
          )
            expression = expression.expression;
          return expression;
        };
        const report = (node, message) => context.report({ node, message });
        return {
          TSAsExpression(node) {
            const inner = node.expression;
            const isUnknownChain = inner.type === 'TSAsExpression' && inner.typeAnnotation.type === 'TSUnknownKeyword';
            const operand = unwrap(isUnknownChain ? inner.expression : node.expression);
            const tsOperand = services.esTreeNodeToTSNodeMap.get(operand) ?? operand;
            const type = checker.getTypeAtLocation(tsOperand);
            if (node.typeAnnotation.type === 'TSAnyKeyword') {
              if (repoClass(type) && privateNames(type).size)
                report(node, 'Do not erase a class to `any`: use its diagnostics/lab seam.');
              return;
            }
            if (!isUnknownChain) return;
            const text = context.sourceCode.getText(operand);
            if (/^(window\.)?__(?:SCENE|GAME|EVAC_GAME)__$/.test(text)) {
              report(node, 'The page globals are typed: read `window.__SCENE__!.game` / `__SS__` directly, never through a cast.');
              return;
            }
            const names = typeLiteralNames(node.typeAnnotation);
            if (!names.size) return;
            for (const banned of ['game', 'view', 'world', 'controller', 'systems', 'solids', '__SCENE__', '__GAME__', '__EVAC_GAME__'])
              if (names.has(banned)) {
                report(node, `Do not cast to a shape with \`${banned}\`: use GameView.diagnostics()/labControls() or SolidRegistry.diagnostics().`);
                return;
              }
            if (!repoClass(type)) return;
            const privates = privateNames(type);
            const reached = [...names].filter(name => privates.has(name) || !type.getProperty(name));
            if (reached.length)
              report(node, `Cast reaches private/removed \`${reached.join('`, `')}\`: use a typed seam (level testInternals or a lab control).`);
          },
          MemberExpression(node) {
            if (!node.computed) return;
            const key = node.property;
            const name = key.type === 'Literal' ? key.value : key.type === 'TemplateLiteral' ? key.quasis[0]?.value?.cooked : undefined;
            if (typeof name !== 'string') return;
            const mapped = services.esTreeNodeToTSNodeMap.get(node)?.expression;
            const type = checker.getTypeAtLocation(mapped ?? node.expression);
            const symbol = type.getProperty(name);
            const decl = symbol?.valueDeclaration ?? symbol?.declarations?.[0];
            if (decl && (ts.getCombinedModifierFlags(decl) & ts.ModifierFlags.Private) !== 0)
              report(node, `Bracket access to private \`${name}\`: use a typed diagnostics/lab seam.`);
          },
        };
      },
    },
  },
};

// Node 26 rejects a JSON import without `with { type: 'json' }` at load time. A missing attribute once skipped every
// @smoke test (2026-12-05), so every runtime JSON import carries it; this guard covers static and dynamic imports.
const jsonImports = {
  rules: {
    'require-json-attribute': {
      meta: { type: 'problem', schema: [] },
      create: context => {
        const report = node =>
          context.report({
            node,
            message: "JSON import needs `with { type: 'json' }`; Node rejects it at load time without the attribute.",
          });
        const attributes = (specifiers = []) =>
          specifiers.some(specifier => specifier.key?.name === 'type' && specifier.value?.value === 'json');
        return {
          ImportDeclaration(node) {
            if (typeof node.source.value === 'string' && node.source.value.endsWith('.json') && !attributes(node.attributes))
              report(node);
          },
          ImportExpression(node) {
            if (typeof node.source.value !== 'string' || !node.source.value.endsWith('.json')) return;
            const withProperty = node.options?.properties?.find(property => property.key?.name === 'with');
            const options = withProperty?.value?.type === 'ObjectExpression' ? withProperty.value.properties : [];
            if (!attributes(options)) report(node);
          },
        };
      },
    },
  },
};

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'folio-2025/**',
      'preview/**',
      'assets/**',
      'experiment/**',
      'references/**',
      'initial-drafts/**',
      'epics-pipeline/**',
    ],
  },
  ...tseslint.configs.recommended,
  // Ratchet rule (tools/qa/lint-ratchet.ts, baseline tools/qa/lint-baseline.json): warning counts may only go down.
  {
    files: ['src/**/*.ts', 'tests/**/*.ts', 'tools/**/*.ts'],
    rules: { 'max-lines-per-function': ['warn', { max: 100, skipBlankLines: true, skipComments: true }] },
  },
  {
    files: ['src/sim/**/*.ts', 'src/physics/**/*.ts', 'src/core/**/*.ts', 'src/levels/**/*.ts'],
    // Level views (src/levels/LN/views, the src/levels/views.ts and audio.ts registries) are browser code: they draw and voice the level.
    ignores: ['src/core/Ticker.ts', 'src/levels/*/views/**', 'src/levels/views.ts', 'src/levels/audio.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        'window',
        'document',
        'navigator',
        'location',
        'HTMLElement',
        'HTMLCanvasElement',
        'requestAnimationFrame',
        'performance',
        'Date',
      ],
      'no-restricted-properties': ['error', { object: 'Math', property: 'random', message: 'Use a seeded Rng stream.' }],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['three/webgpu', 'three/tsl', '**/render/**', '**/ui/**', '**/debug/**', '*dom*'],
              message: 'Keep simulation dependencies headless.',
            },
            {
              // tsconfig.sim.json leaves the views out; a sim module that imported one would pull render code back in.
              group: ['**/views', '**/views/**'],
              message: 'Level views are presentation: the simulation never imports them.',
            },
          ],
        },
      ],
    },
  },
  {
    // No level logic in shared folders (reached 0 from the ratchet; an error now).
    files: ['src/**/*.ts'],
    // Level packages and shared district content carry authored level identity.
    ignores: ['src/levels/**', 'src/content/**', 'src/debug/bot/levels/**', 'src/sim/level/level.ts', 'src/game/Game.ts'],
    rules: { 'no-restricted-syntax': ['error', ...noLevelLogic] },
  },
  {
    // The composition roots and the shared asset/telemetry code are level-agnostic too.
    files: ['src/*.ts', 'src/game/Game.ts'],
    rules: { 'no-restricted-syntax': ['error', ...noLevelLogicInRoots] },
  },
  {
    files: ['src/content/**/*.ts'],
    rules: { 'no-restricted-syntax': ['error', ...noLevelCodeInContent] },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['src/levels/**', 'src/content/**', 'src/debug/bot/levels/**', 'src/sim/level/level.ts'],
    plugins: { level: levelIds },
    // The level rules reached 0 and are errors.
    rules: {
      'level/no-level-id-literal': 'error',
      'level/no-level-identity': 'error',
      'level/no-mission-state-literal': 'error',
      'level/no-level-identifier': 'error',
      'level/no-level-path': 'error',
      'level/no-shared-numeric-level-identity': 'error',
    },
    languageOptions: { parserOptions: { projectService: { allowDefaultProject: ['src/levels/*/probe.ts', 'src/levels/*/noSelfIdFixture.ts', 'src/sim/sharedFixture.ts'] }, tsconfigRootDir: import.meta.dirname } },
  },
  {
    files: ['tools/**/*.{ts,js,mjs}', 'tests/**/*.ts'],
    ignores: ['tools/qa/acceptance/levels/**', 'tests/fixtures/**'],
    plugins: { level: levelIds },
    rules: { 'level/no-shared-numeric-level-identity': 'error' },
  },
  {
    files: ['src/**/*.ts', 'tools/**/*.{ts,js,mjs}', 'tests/**/*.ts'],
    languageOptions: { parserOptions: { projectService: { allowDefaultProject: ['src/sim/sharedFixture.ts', 'src/assets/jsonImportFixture.ts', 'src/assets/withAttribute.ts', 'src/assets/otherImport.ts', 'tests/helpers/architecture/probe.ts'] }, tsconfigRootDir: import.meta.dirname } },
  },
  {
    // JS implementations need their own typed roots when declaration sidecars share the same basename.
    files: ['tools/**/*.{js,mjs,cjs}'],
    languageOptions: { parserOptions: { projectService: false, project: './tsconfig.lint-js.json', tsconfigRootDir: import.meta.dirname } },
  },
  {
    // Debug clients and shared tooling are level-agnostic; level-specific browser behavior comes through keyed tools.
    files: ['src/debug/**/*.ts'],
    ignores: ['src/debug/bot/levels/**', 'tools/qa/acceptance/levels/L[1-9]/**/*.{ts,js,mjs}', 'tools/qa/acceptance/levels/L10/**/*.{ts,js,mjs}'],
    plugins: { level: levelIds },
    rules: {
      'level/no-level-id-literal': 'error',
      'level/no-level-identity': 'error',
      'level/no-level-identifier': 'error',
      'level/no-level-path': 'error',
      'no-restricted-syntax': ['error', ...noLevelPackageImports],
    },
  },
  {
    files: ['src/content/**/*.ts', 'src/debug/**/*.ts', 'src/sim/level/level.ts'],
    ignores: ['src/debug/bot/levels/**'],
    plugins: { level: levelIds },
    rules: { 'level/no-mission-id-literal': 'error' },
  },
  {
    // A level package never needs to test its own level id (the rule reads the directory).
    files: ['src/levels/**/*.ts'],
    plugins: { level: levelIds },
    rules: { 'level/no-self-id': 'error' },
  },
  {
    // Tooling and debug code are shared too; only a per-level QA folder may name level identity.
    files: ['tools/**/*.{ts,js,mjs}', 'src/debug/**/*.ts'],
    ignores: ['src/debug/bot/levels/**', 'tools/qa/acceptance/levels/L[1-9]/**/*.{ts,js,mjs}', 'tools/qa/acceptance/levels/L10/**/*.{ts,js,mjs}'],
    plugins: { level: levelIds },
    rules: {
      'level/no-level-id-literal': 'error',
      'level/no-level-identity': 'error',
      'level/no-level-identifier': 'error',
      'level/no-level-path': 'error',
      'no-restricted-syntax': ['error', ...noLevelLogic.filter(r => IMPORTS.test(r.selector))],
    },
  },
  {
    files: ['src/levels/**/*.ts', 'tools/qa/acceptance/levels/**/*.ts'],
    languageOptions: { parserOptions: { projectService: { allowDefaultProject: ['src/levels/*/probe.ts', 'src/levels/*/noSelfIdFixture.ts'] }, tsconfigRootDir: import.meta.dirname } },
  },
  {
    // Source packages may import their own files; cross-level paths remain forbidden.
    files: ['src/levels/L[1-9]/**/*.ts', 'src/levels/L10/**/*.ts'],
    plugins: { level: levelIds },
    rules: {
      'level/no-cross-level': 'error',
      'level/no-shared-numeric-level-identity': 'error',
    },
  },
  {
    files: ['tools/qa/acceptance/levels/L[1-9]/**/*.{ts,js,mjs}', 'tools/qa/acceptance/levels/L10/**/*.{ts,js,mjs}', 'src/debug/bot/levels/**/*.ts'],
    plugins: { level: levelIds },
    rules: {
      'level/no-cross-level': 'error',
      'level/no-shared-numeric-level-identity': 'error',
    },
  },
  {
    // Diagnostics cross the page boundary through GameView.diagnostics() / SolidRegistry.diagnostics(). An `as unknown as`
    // cast on a view/world/solids/controller member reaches a private field, so a render refactor silently reads
    // undefined in a gate (R12-2). The window.__X__ boundary cast stays allowed.
    files: ['tools/**/*.{ts,js,mjs}', 'src/debug/**/*.ts'],
    ignores: ['src/debug/bot/levels/**', 'tools/qa/acceptance/levels/L[1-9]/**/*.{ts,js,mjs}', 'tools/qa/acceptance/levels/L10/**/*.{ts,js,mjs}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...noLevelPackageImports,
        {
          selector:
            'TSAsExpression[typeAnnotation.type="TSUnknownKeyword"] > MemberExpression.expression:matches([property.name=/^(view|world|solids|controller)$/], [object.property.name="systems"])',
          message:
            'Do not cast through a .view/.world/.solids/.systems.*/.controller member: use GameView.diagnostics() or SolidRegistry.diagnostics().',
        },
      ],
    },
  },
  {
    // Type-aware cast guard for the QA tools (R13-2): see privateCasts above. Tools only: src/debug has its own
    // non-project lint fixtures.
    files: ['tools/**/*.ts'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    plugins: { privateCasts },
    rules: { 'privateCasts/no-private-cast': 'error' },
  },
  {
    // Shared data never imports a level package or level data (levels provide their values or own the data).
    files: ['src/data/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...noLevelLogic.filter(r => r.selector.startsWith('ImportDeclaration') || r.selector.startsWith('TSImportType')),
      ],
    },
  },
  {
    // No behaviour branches on catalog ids in the simulation or the view: view code reads view traits from data too
    // (InfectedDef.view, ActionDef.view/sound, VehicleDef.view, src/assets/viewTraits.ts). Both reached 0 (errors now);
    // id matches (startsWith/includes/regex) ratchet toward 0 (tools/qa/lint-baseline.json).
    files: ['src/sim/**/*.ts', 'src/render/**/*.ts', 'src/ui/**/*.ts', 'src/audio/**/*.ts'],
    plugins: { catalogIds },
    rules: { 'catalogIds/no-id-branch': 'error', 'catalogIds/no-id-match': 'error' },
  },
  {
    files: ['src/**/*.ts', 'tests/**/*.ts', 'tools/**/*.{ts,tsx,js,mjs,cjs}'],
    plugins: { jsonImports },
    rules: { 'jsonImports/require-json-attribute': 'error' },
  },
  {
    // Everything that feeds the simulation (and the bots that drive the fingerprint) is platform-identical.
    files: [
      'src/sim/**/*.ts',
      'src/levels/**/*.ts',
      'src/core/**/*.ts',
      'src/data/**/*.ts',
      'src/content/**/*.ts',
      'src/physics/**/*.ts',
      'src/debug/bot/**/*.ts',
      'tools/sim-runner/**/*.ts',
    ],
    // Farm-audio synthesis is a build-time source recipe, not simulation input; preserve its byte-stable generated sprites.
    ignores: ['src/levels/*/views/**', 'src/levels/views.ts', 'src/core/deterministicMath.ts'],
    plugins: { determinism },
    rules: { 'determinism/no-host-math': 'error' },
  },
  {
    files: ['src/sim/**/*.ts', 'src/levels/**/*.ts'],
    ignores: ['src/sim/population/**'],
    plugins: { population },
    rules: { 'population/no-cap-arithmetic': 'error' },
  },
  {
    files: ['src/**/*.ts', 'tools/**/*.ts'],
    plugins: { testSeams },
    rules: { 'testSeams/no-test-internals': 'error' },
  },
  {
    files: ['src/**/*.ts'],
    plugins: { testSeams },
    rules: { 'testSeams/no-test-import': 'error' },
  },
  {
    // Every source module holds the physical 1000-line limit (cleanup GF, round-3 R3-7).
    files: ['src/**/*.ts'],
    plugins: { sourceSize },
    rules: { 'max-lines': ['error', { max: 1000 }], 'sourceSize/no-growth': 'error' },
  },
  {
    // Tooling is brought under the same limit gradually; the warning count is ratcheted in tools/qa/lint-baseline.json.
    files: ['tools/**/*.{ts,tsx,js,mjs,cjs}'],
    rules: { 'max-lines': ['warn', { max: 1000 }] },
  },
  {
    // All of src holds the 100-line limit (no function over 100 lines; cleanup S5-S7, ST).
    files: ['src/**/*.ts'],
    rules: { 'max-lines-per-function': ['error', { max: 100, skipBlankLines: true, skipComments: true }] },
  },
  {
    // The infected package holds the 80-line target (no function over 80 lines).
    files: ['src/sim/ai/infected/**/*.ts'],
    rules: { 'max-lines-per-function': ['error', { max: 80, skipBlankLines: true, skipComments: true }] },
  },
);
