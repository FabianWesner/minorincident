import { missingTypeInfo, ownerLevel, registeredLevelIdValues } from './levelTypes.js';

export function createInlineLevelRules({ path, repoRoot, LEVEL_ID, SHARED_LEVEL_ID, DISTRICT_ID, LEVEL_KEY, LEVEL_MEMBER, LEVEL_PATH_ROOTS, campaignRecordAt, sceneReferences, campaignHandovers, singleLevelMissionIds, sharedDistrictAnchors, levelGateIds }) {
  const plugin = { rules: {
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
            const completeTable = context.filename.replaceAll('\\', '/').includes('/tools/') &&
              node.parent.properties.every(property => property.value?.type === 'Literal' && (typeof property.value.value === 'string' || property.value.value === null)) &&
              registeredLevelIdValues.every(id => node.parent.properties.some(property => (property.key?.name ?? property.key?.value) === id));
            if ((!node.computed || node.key.type === 'Literal') && levelKey(node.key)) {
              if (!completeTable) report(node, `Object keyed by level '${node.key.name ?? node.key.value}'`);
            }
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
        const owner = ownerLevel(file, true);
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
'no-cross-level': {
      meta: { type: 'problem', schema: [] },
      create: context => {
        const file = context.filename.replaceAll('\\', '/');
        const owner = ownerLevel(file);
        const ownerId = ownerLevel(file, true);
        const program = context.sourceCode.parserServices?.program;
        const checker = program?.getTypeChecker();
        const nodeMap = context.sourceCode.parserServices?.esTreeNodeToTSNodeMap;
        if (!owner) return {};
        if (!program) return missingTypeInfo(context);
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
              if (!reference.files.some(source => path.resolve(repoRoot, source) === path.resolve(file))) return false;
              const ids = [...context.sourceCode.getText(value).matchAll(/[lL](?:10|[1-9])(?![0-9])/g)].map(match => match[0].toUpperCase());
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
            const foreign = [...value.matchAll(/(?:^|[^A-Za-z0-9])([lL](?:10|[1-9]))(?![0-9])/g)].map(match => match[1].toUpperCase());
            if (foreign.length && sceneReferences.some(reference => reference.level === ownerId && foreign.every(id => reference.reads.includes(id)) &&
              reference.files.some(source => path.resolve(repoRoot, source) === path.resolve(file)))) return;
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
              sceneReferences.some(reference => reference.level === ownerId && reference.reads.includes(match[0].toUpperCase()) &&
                reference.files.some(source => path.resolve(repoRoot, source) === path.resolve(file)))) return;
          const member = node.parent?.type === 'MemberExpression' && node.parent.property === node ? node.parent : null;
          if (member) {
            const recordName = campaignRecordAt(context, node.range[0]);
            if (campaignHandovers.some(seam =>
              seam.readingLevels.includes(ownerId) && seam.members.includes(value) &&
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
        const own = ownerLevel(context.filename, true);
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
    }
  } };
  plugin.rules['no-mission-id-literal'] = {
  meta: { type: 'suggestion', schema: [] },
  create: context => {
    const { Literal, TemplateLiteral, MemberExpression } = plugin.rules['no-mission-state-literal'].create(context);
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
  return plugin.rules;
}
