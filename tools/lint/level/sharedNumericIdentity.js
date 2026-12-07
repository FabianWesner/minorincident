import path from 'node:path';
import ts from 'typescript';
import {
  isCampaignOrder,
  isLevelIdType,
  isLevelNumber,
  missingTypeInfo,
  ownerLevel,
  registeredLevelIdValues,
  typeParts,
} from './levelTypes.js';

export const sharedNumericIdentityRules = ({ repoRoot }) => ({
  'no-shared-numeric-level-identity': {
    meta: { type: 'problem', schema: [] },
    create: context => {
      const owner = ownerLevel(context.filename);
      const sourceLevelFolder = context.filename.replaceAll('\\', '/').includes('/src/levels/');
      if (context.filename.replaceAll('\\', '/').endsWith('/src/sim/progression/levelNumberCodec.ts')) return {};
      const services = context.sourceCode.parserServices;
      const program = services?.program;
      if (!program) return missingTypeInfo(context);
      const checker = program.getTypeChecker();
      const codecConsumers = new Set(['src/sim/progression/Save.ts', 'src/sim/progression/apply.ts']);
      const codecCall = node => {
        if (node?.type !== 'CallExpression') return false;
        let symbol = checker.getSymbolAtLocation(typed(node.callee));
        if (symbol?.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
        return (
          symbol?.name === 'writeLevelNumber' &&
          symbol?.declarations?.some(declaration => declaration.getSourceFile().fileName.endsWith('/sim/progression/levelNumberCodec.ts'))
        );
      };
      const typed = node => node && services.esTreeNodeToTSNodeMap.get(node);
      const typeOf = node => typed(node) && checker.getTypeAtLocation(typed(node));
      const parts = type => typeParts(type).filter(part => !(part.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null)));
      const levelId = isLevelIdType;
      const levelObject = type =>
        packageValue(type) ||
        parts(type).some(
          part =>
            part.symbol?.name === 'LevelComposition' &&
            part.symbol.declarations?.some(declaration => declaration.getSourceFile().fileName.endsWith('/content/districts/types.ts')),
        );
      const levelNumber = isLevelNumber;
      const pushedCopyCache = new Map();
      const ordered = (node, seen = new Set()) => {
        if (!node || seen.has(node)) return false;
        seen.add(node);
        if (['TSAsExpression', 'TSTypeAssertion', 'TSNonNullExpression', 'ChainExpression'].includes(node.type))
          return ordered(node.expression, seen);
        const type = typeOf(node);
        if (isCampaignOrder(type)) return true;
        if (node.type === 'Identifier') {
          const symbol = checker.getSymbolAtLocation(typed(node));
          if (
            symbol?.declarations?.some(
              declaration =>
                ts.isVariableDeclaration(declaration) &&
                declaration.initializer &&
                ordered(services.tsNodeToESTreeNodeMap.get(declaration.initializer), seen),
            )
          )
            return true;
          if (
            symbol?.declarations?.some(
              declaration =>
                ts.isVariableDeclaration(declaration) &&
                declaration.initializer &&
                ts.isArrayLiteralExpression(declaration.initializer) &&
                declaration.initializer.elements.length === 0,
            ) &&
            pushedCopy(symbol)
          )
            return true;
        }
        if (
          node.type === 'ArrayExpression' &&
          node.elements.some(element => element?.type === 'SpreadElement' && ordered(element.argument, seen))
        )
          return true;
        if (
          node.type === 'NewExpression' &&
          ['Set', 'Map'].includes(node.callee.name) &&
          node.arguments.some(argument => ordered(argument, seen))
        )
          return true;
        if (
          node.type === 'CallExpression' &&
          node.callee.type === 'MemberExpression' &&
          node.callee.object.name === 'Object' &&
          ['entries', 'keys', 'values'].includes(node.callee.property.name) &&
          ordered(node.arguments[0], seen)
        )
          return true;
        return (
          node?.type === 'CallExpression' &&
          type?.getNumberIndexType?.() &&
          (node.arguments.some(argument => collection(typeOf(argument)) || ordered(argument, seen)) ||
            (node.callee?.type === 'MemberExpression' && ordered(node.callee.object, seen)))
        );
      };
      const pushedCopy = target => {
        if (pushedCopyCache.has(target)) return pushedCopyCache.get(target);
        let found = false;
        const visit = current => {
          if (found) return;
          if (
            ts.isCallExpression(current) &&
            ts.isPropertyAccessExpression(current.expression) &&
            current.expression.name.text === 'push' &&
            checker.getSymbolAtLocation(current.expression.expression) === target
          ) {
            const value = current.arguments[0];
            if (value) {
              for (let parent = current.parent; parent; parent = parent.parent) {
                const binding =
                  ts.isForOfStatement(parent) && ts.isVariableDeclarationList(parent.initializer)
                    ? parent.initializer.declarations[0]
                    : undefined;
                if (
                  binding &&
                  checker.getSymbolAtLocation(binding.name) === checker.getSymbolAtLocation(value) &&
                  ordered(services.tsNodeToESTreeNodeMap.get(parent.expression))
                ) {
                  found = true;
                  break;
                }
                if (
                  ts.isCallExpression(parent) &&
                  parent.arguments.some(argument => ts.isArrowFunction(argument) || ts.isFunctionExpression(argument)) &&
                  ts.isPropertyAccessExpression(parent.expression) &&
                  ordered(services.tsNodeToESTreeNodeMap.get(parent.expression.expression))
                ) {
                  const callback = parent.arguments.find(ts.isArrowFunction) ?? parent.arguments.find(ts.isFunctionExpression);
                  if (
                    callback?.parameters.some(
                      parameter => checker.getSymbolAtLocation(parameter.name) === checker.getSymbolAtLocation(value),
                    )
                  ) {
                    found = true;
                    break;
                  }
                }
              }
            }
          }
          ts.forEachChild(current, visit);
        };
        const source = target.valueDeclaration?.getSourceFile();
        if (source && !source.isDeclarationFile) visit(source);
        pushedCopyCache.set(target, found);
        return found;
      };
      const orderedCallbackIndex = node => {
        if (node?.type !== 'Identifier') return false;
        const symbol = checker.getSymbolAtLocation(typed(node));
        const declaration = symbol?.valueDeclaration;
        if (!declaration || !ts.isParameter(declaration)) return false;
        const callback = declaration.parent,
          call = callback.parent;
        if (
          !(ts.isArrowFunction(callback) || ts.isFunctionExpression(callback)) ||
          !ts.isCallExpression(call) ||
          !call.arguments.includes(callback)
        )
          return false;
        const index = callback.parameters.indexOf(declaration);
        const receiver = ts.isPropertyAccessExpression(call.expression) ? call.expression.expression : undefined;
        const parameterType = checker.getTypeAtLocation(typed(declaration));
        return (
          index >= 1 &&
          !!(parameterType.flags & ts.TypeFlags.NumberLike) &&
          !!receiver &&
          ordered(services.tsNodeToESTreeNodeMap.get(receiver))
        );
      };
      const collection = type => {
        const element = type?.getNumberIndexType?.() ?? type?.getStringIndexType?.();
        if (
          element &&
          (levelId(element) ||
            levelObject(element) ||
            parts(element).some(
              part =>
                part.symbol?.name === 'MissionResult' &&
                part.symbol.declarations?.some(declaration => declaration.getSourceFile().fileName.endsWith('/sim/missions/types.ts')),
            ))
        )
          return true;
        const members = type?.getProperties() ?? [];
        return members.length > 0 && members.every(member => /^L\d+$/.test(member.name));
      };
      const registry = type =>
        type?.getProperties().some(property => {
          const member = checker.getTypeOfSymbolAtLocation(property, property.valueDeclaration ?? property.declarations?.[0]);
          const order = isCampaignOrder(member);
          return (
            order ||
            member.getCallSignatures().some(signature => {
              const result = signature.getReturnType(),
                element = result.getNumberIndexType();
              return (
                (element && (levelId(element) || packageValue(element))) || levelId(result) || packageValue(result) || levelNumber(result)
              );
            })
          );
        });
      const constant = (node, seen = new Set()) => {
        if (!node || seen.has(node)) return;
        seen.add(node);
        const type = typeOf(node);
        if (type?.isNumberLiteral?.() || type?.isStringLiteral?.()) return type.value;
        if (['TSAsExpression', 'TSTypeAssertion', 'TSNonNullExpression', 'ChainExpression'].includes(node.type))
          return constant(node.expression, seen);
        if (node.type === 'Literal') return node.value;
        if (node.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0].value.cooked;
        if (node.type === 'UnaryExpression' && ['+', '-'].includes(node.operator)) {
          const value = constant(node.argument, seen);
          if (typeof value === 'number') return node.operator === '-' ? -value : value;
        }
        if (node.type === 'BinaryExpression') {
          const left = constant(node.left, seen),
            right = constant(node.right, seen);
          if (node.operator === '+' && left !== undefined && right !== undefined) return left + right;
          if (typeof left === 'number' && typeof right === 'number') {
            if (node.operator === '-') return left - right;
            if (node.operator === '*') return left * right;
            if (node.operator === '/') return left / right;
          }
        }
        if (node.type === 'CallExpression') {
          let symbol = checker.getSymbolAtLocation(typed(node.callee));
          if (symbol?.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
          if (!symbol?.declarations?.some(declaration => declaration.getSourceFile().fileName.endsWith('/sim/level/level.ts'))) return;
          if (symbol.name === 'firstLevel') return ids[0];
          if (symbol.name === 'lastLevel') return ids.at(-1);
          if (['nextLevel', 'previousLevel'].includes(symbol.name)) {
            const current = constant(services.tsNodeToESTreeNodeMap.get(typed(node.arguments[0])), seen);
            const index = ids.indexOf(current);
            return index < 0 ? undefined : ids[index + (symbol.name === 'nextLevel' ? 1 : -1)];
          }
          if (symbol.name === 'levelAt') {
            const number = constant(services.tsNodeToESTreeNodeMap.get(typed(node.arguments[0])), seen);
            return typeof number === 'number' ? ids[number - 1] : undefined;
          }
        }
      };
      const anchoredIdentity = node => {
        while (node && ['TSAsExpression', 'TSNonNullExpression', 'ChainExpression'].includes(node.type)) node = node.expression;
        return (
          node?.type === 'CallExpression' &&
          ['nextLevel', 'previousLevel', 'levelAt', 'firstLevel', 'lastLevel'].includes(
            (() => {
              let symbol = checker.getSymbolAtLocation(typed(node.callee));
              if (symbol?.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
              return symbol?.name;
            })(),
          ) &&
          constant(node) !== undefined
        );
      };
      const position = (node, seen = new Set()) => {
        if (!node || seen.has(node)) return false;
        seen.add(node);
        if (codecCall(node)) return true;
        if (node.type === 'ChainExpression' || node.type === 'TSAsExpression' || node.type === 'TSNonNullExpression')
          return position(node.expression, seen);
        if (
          node.type === 'CallExpression' &&
          node.callee.type === 'MemberExpression' &&
          ['indexOf', 'findIndex', 'lastIndexOf', 'findLastIndex', 'at'].includes(node.callee.property?.name) &&
          ordered(node.callee.object)
        )
          return true;
        if (
          node.type === 'CallExpression' &&
          node.callee.type === 'MemberExpression' &&
          node.callee.property?.name === 'keys' &&
          ordered(node.callee.object)
        )
          return true;
        if (
          node.type === 'CallExpression' &&
          node.callee.type === 'MemberExpression' &&
          ['call', 'apply'].includes(node.callee.property?.name) &&
          node.callee.object.type === 'MemberExpression' &&
          ['indexOf', 'findIndex', 'lastIndexOf', 'at'].includes(node.callee.object.property?.name) &&
          node.arguments.some(argument => ordered(argument))
        )
          return true;
        if (
          node.type === 'CallExpression' &&
          node.callee.type === 'MemberExpression' &&
          node.callee.property?.name === 'slice' &&
          levelIdRead(typeOf(node.callee.object)) &&
          constant(node.arguments[0]) === 1
        )
          return true;
        if (node.type === 'MemberExpression' && node.property?.name === 'length') {
          if (ordered(node.object) && !supplierSelection(node)) return true;
          const object = node.object;
          if (
            object.type === 'CallExpression' &&
            object.callee.type === 'MemberExpression' &&
            object.callee.object.name === 'Object' &&
            ['keys', 'entries', 'values'].includes(object.callee.property.name) &&
            ordered(object.arguments[0])
          )
            return true;
        }
        if (node.type === 'Identifier') {
          if (orderedCallbackIndex(node)) return true;
          const symbol = checker.getSymbolAtLocation(typed(node));
          const declaration = symbol?.valueDeclaration;
          if (declaration && ts.isBindingElement(declaration)) {
            const array = declaration.parent;
            const variable = array.parent;
            const loop = ts.isVariableDeclarationList(variable.parent) ? variable.parent.parent : variable.parent;
            const initializer = ts.isForOfStatement(loop) ? loop.expression : variable.initializer;
            if (
              ts.isArrayBindingPattern(array) &&
              array.elements[0] === declaration &&
              ts.isForOfStatement(loop) &&
              initializer &&
              ts.isCallExpression(initializer) &&
              ts.isPropertyAccessExpression(initializer.expression) &&
              initializer.expression.name.text === 'entries' &&
              ordered(services.tsNodeToESTreeNodeMap.get(initializer.expression.expression))
            )
              return true;
          }
        }
        if (levelNumber(typeOf(node))) return true;
        return node.type === 'BinaryExpression' && (position(node.left, seen) || position(node.right, seen));
      };
      const progress = node => position(node);
      const forbidden = value => typeof value === 'number';
      const numeric = node => forbidden(constant(node));
      const barePrefix = node => /^L$/i.test(String(constant(node)));
      const catalogueDecode = node =>
        context.filename.replaceAll('\\', '/').endsWith('/src/sim/level/seams.ts') &&
        context.sourceCode.getAncestors(node).some(parent => parent.type === 'FunctionDeclaration' && parent.id?.name === 'catalogueLevel');
      const report = node =>
        !catalogueDecode(node) &&
        context.report({
          node,
          message: 'Numeric or foreign level identity: use the registry type and the owning level, or a declared campaign entry.',
        });
      const own = node => {
        if (constant(node) === ownerId) return true;
        const ids = parts(typeOf(node));
        if (ids.length && ids.every(part => part.isStringLiteral?.() && part.value === ownerId)) return true;
        const type = typeOf(node),
          id = packageValue(type) && type.getProperty('id');
        const idType = id && checker.getTypeOfSymbolAtLocation(id, typed(node));
        return idType?.isStringLiteral?.() && idType.value === ownerId;
      };
      const contractSource = program.getSourceFile(path.resolve(repoRoot, 'src/sim/level/level.ts'));
      const contractModule = contractSource && checker.getSymbolAtLocation(contractSource);
      const packageSymbol = contractModule && checker.getExportsOfModule(contractModule).find(symbol => symbol.name === 'LevelPackage');
      let packageType = packageSymbol && checker.getDeclaredTypeOfSymbol(packageSymbol);
      const registrySource = program.getSourceFile(path.resolve(repoRoot, 'src/sim/level/levelRegistry.ts'));
      const registryModule = registrySource && checker.getSymbolAtLocation(registrySource);
      const supplierDeclaration =
        registryModule && checker.getExportsOfModule(registryModule).find(symbol => symbol.name === 'declaredSupplier')?.valueDeclaration;
      const supplierSelection = node => {
        for (let current = typed(node); current; current = current.parent)
          if (ts.isFunctionDeclaration(current) || ts.isFunctionExpression(current) || ts.isArrowFunction(current))
            return current === supplierDeclaration;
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
      const packageValue = type =>
        parts(type).some(part => {
          if (part.flags & ts.TypeFlags.TypeParameter) part = checker.getBaseConstraintOfType(part) ?? part;
          if (!(part.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection | ts.TypeFlags.TypeParameter)) || !packageType) return false;
          if (!packageTypes.has(part)) packageTypes.set(part, checker.isTypeAssignableTo(part, packageType));
          return packageTypes.get(part);
        });
      const identity = node => levelId(typeOf(node)) || packageValue(typeOf(node));
      const levelIdRead = type => parts(type).some(part => part.isStringLiteral?.() && /^L\d+$/.test(part.value));
      const idsSymbol = contractModule && checker.getExportsOfModule(contractModule).find(symbol => symbol.name === 'LevelId');
      const ids = idsSymbol ? registeredLevelIdValues : [];
      const levelPrefix = node => {
        const value = constant(node);
        return typeof value === 'string' && ids.some(id => id.startsWith(value));
      };
      const levelIdText = (node, seen = new Set()) => {
        if (!node || seen.has(node)) return false;
        seen.add(node);
        if (['ChainExpression', 'TSAsExpression', 'TSTypeAssertion', 'TSNonNullExpression'].includes(node.type))
          return levelIdText(node.expression, seen);
        const identityParts = parts(typeOf(node));
        if (
          levelId(typeOf(node)) ||
          (identityParts.length > 0 && identityParts.every(part => part.isStringLiteral?.() && /^L\d+$/.test(part.value)))
        )
          return true;
        if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'String')
          return node.arguments.some(argument => levelIdText(argument, seen));
        if (node.type === 'TemplateLiteral') return node.expressions.some(expression => levelIdText(expression, seen));
        return false;
      };
      const ownerId = ids.find(id => id.slice(1) === owner);
      const checkCodecImport = node => {
        if (!node.source) return;
        const filename = path.relative(repoRoot, context.filename).replaceAll('\\', '/');
        if (codecConsumers.has(filename)) return;
        if (
          filename === 'src/sim/progression/Campaign.ts' &&
          node.type === 'ImportDeclaration' &&
          node.specifiers.length > 0 &&
          node.specifiers.every(specifier => specifier.imported?.name === 'storedLevel')
        )
          return;
        const module = checker.getSymbolAtLocation(typed(node.source));
        if (
          module?.declarations?.some(declaration => declaration.getSourceFile().fileName.endsWith('/sim/progression/levelNumberCodec.ts'))
        )
          report(node);
      };
      return {
        ImportDeclaration: checkCodecImport,
        ImportExpression: checkCodecImport,
        ExportNamedDeclaration: checkCodecImport,
        ExportAllDeclaration: checkCodecImport,
        CallExpression(node) {
          const result = typeOf(node),
            args = node.arguments;
          let calleeSymbol = checker.getSymbolAtLocation(typed(node.callee));
          if (calleeSymbol?.flags & ts.SymbolFlags.Alias) calleeSymbol = checker.getAliasedSymbol(calleeSymbol);
          if (
            calleeSymbol?.name === 'catalogueLevel' &&
            args.some(numeric) &&
            !context.filename.replaceAll('\\', '/').endsWith('/src/sim/level/seams.ts')
          )
            report(node);
          const textReceiver = node.callee.type === 'MemberExpression' && node.callee.object;
          if (
            textReceiver &&
            levelIdText(textReceiver) &&
            [
              'slice',
              'substring',
              'substr',
              'at',
              'charAt',
              'endsWith',
              'startsWith',
              'includes',
              'indexOf',
              'lastIndexOf',
              'match',
              'test',
            ].includes(node.callee.property?.name)
          )
            report(node);
          if (codecCall(node)) report(node);
          if (node.callee.type === 'MemberExpression' && ordered(node.callee.object)) {
            for (const callback of args.filter(
              argument => argument.type === 'ArrowFunctionExpression' || argument.type === 'FunctionExpression',
            ))
              callback.params.forEach((parameter, index) => {
                if (index >= 1 && typeOf(parameter)?.flags & ts.TypeFlags.NumberLike) report(parameter);
              });
          }
          if (node.callee.type === 'MemberExpression' && node.callee.property?.name === 'at' && ordered(node.callee.object)) report(node);
          if (
            node.callee.type === 'MemberExpression' &&
            ['call', 'apply'].includes(node.callee.property?.name) &&
            node.callee.object.type === 'MemberExpression' &&
            ['indexOf', 'findIndex', 'lastIndexOf', 'at'].includes(node.callee.object.property?.name) &&
            args.some(argument => ordered(argument))
          )
            report(node);
          if (node.callee.type === 'MemberExpression' && node.callee.property?.name === 'keys' && ordered(node.callee.object)) report(node);
          if (typeOf(node)?.flags & ts.TypeFlags.BooleanLike && args.some(anchoredIdentity)) report(node);
          if (owner && !sourceLevelFolder && levelNumber(result)) report(node);
          if (owner && levelId(result)) report(node);
          if (node.callee.type === 'Identifier' && node.callee.name === 'Number' && args.some(argument => position(argument))) report(node);
          if (node.callee.type === 'Identifier' && node.callee.name === 'String' && args.some(argument => position(argument))) report(node);
          if (owner && collection(result)) report(node);
          if (owner && args.some(arg => collection(typeOf(arg)) || registry(typeOf(arg)))) report(node);
          if (levelNumber(result) && args.some(numeric)) report(node);
          if ((args.some(progress) || levelNumber(typeOf(node.callee.object)?.getNumberIndexType?.())) && args.some(numeric)) report(node);
          const receiver = node.callee.type === 'MemberExpression' && node.callee.object;
          if (
            receiver &&
            levelIdRead(typeOf(receiver)) &&
            args.length &&
            (levelId(typeOf(receiver)) || (node.callee.property?.name === 'startsWith' && levelPrefix(args[0])))
          )
            report(node);
          if (
            args.some(progress) &&
            ((receiver?.type === 'ArrayExpression' && receiver.elements.some(numeric)) ||
              parts(typeOf(receiver)?.getNumberIndexType?.()).some(element => element.isNumberLiteral?.() && forbidden(element.value)))
          )
            report(node);
          if (receiver && ordered(receiver) && identity(node)) {
            const parameter = checker.getResolvedSignature(typed(node))?.parameters[0];
            const target = parameter && checker.getTypeOfSymbolAtLocation(parameter, typed(node));
            if (target && target.flags & ts.TypeFlags.NumberLike) report(node);
          }
          if (
            receiver &&
            parts(result).every(part => part.flags & ts.TypeFlags.StringLike) &&
            (barePrefix(receiver) || (receiver.type === 'ArrayExpression' && receiver.elements.some(barePrefix))) &&
            args.length
          )
            report(node);
          // JS tools do not run checkJs: enforce the compiler's branded parameter assignability here.
          if (/\.[cm]?js$/.test(context.filename)) {
            const signature = checker.getResolvedSignature(typed(node));
            signature?.parameters.forEach((parameter, index) => {
              const target = checker.getTypeOfSymbolAtLocation(parameter, typed(node));
              const argument = args[index];
              if (argument && (levelNumber(target) || levelId(target)) && !checker.isTypeAssignableTo(typeOf(argument), target))
                report(argument);
            });
          }
        },
        VariableDeclarator(node) {
          if (node.id.type === 'ArrayPattern' && ordered(node.init)) report(node);
        },
        MemberExpression(node) {
          if (levelIdText(node.object) && (node.computed || node.property?.name === 'length')) report(node);
          if (node.computed && position(node.property)) report(node.property);
          if (node.computed && levelNumber(typeOf(node.property))) report(node);
          if (
            node.computed &&
            ordered(node.object) &&
            !supplierSelection(node) &&
            (numeric(node.property) || node.property.type === 'BinaryExpression')
          )
            report(node);
          // The namespace's branded progress constant is also identity when fetched without an owner.
          if (
            owner &&
            registry(typeOf(node.object)) &&
            (levelNumber(typeOf(node)) ||
              collection(typeOf(node)) ||
              typeOf(node)
                ?.getCallSignatures()
                .some(signature => collection(signature.getReturnType()) || levelId(signature.getReturnType()))) &&
            !(node.parent?.type === 'CallExpression' && node.parent.callee === node && node.parent.arguments.some(own))
          )
            report(node);
        },
        ImportSpecifier(node) {
          const filename = path.relative(repoRoot, context.filename).replaceAll('\\', '/');
          let imported = checker.getSymbolAtLocation(typed(node));
          if (imported?.flags & ts.SymbolFlags.Alias) imported = checker.getAliasedSymbol(imported);
          if (
            ['writeLevelNumber', 'writeRuntimeLevelNumber', 'readStoredLevelNumber', 'storedLevel'].includes(imported?.name ?? '') &&
            imported?.declarations?.some(declaration =>
              declaration.getSourceFile().fileName.endsWith('/sim/progression/levelNumberCodec.ts'),
            ) &&
            !codecConsumers.has(filename) &&
            !(filename === 'src/sim/progression/Campaign.ts' && imported?.name === 'storedLevel')
          )
            report(node);
          if (!/\.[cm]?js$/.test(context.filename)) return;
          const module = checker.getSymbolAtLocation(typed(node.parent.source));
          if (
            module &&
            registry(checker.getTypeOfSymbolAtLocation(module, typed(node.parent.source))) &&
            !checker.getExportsOfModule(module).some(symbol => symbol.name === (node.imported.name ?? node.imported.value))
          )
            report(node);
        },
        Identifier(node) {
          const propertyName = node.parent?.type === 'MemberExpression' && node.parent.property === node && !node.parent.computed;
          if (orderedCallbackIndex(node)) report(node);
          const symbol = checker.getSymbolAtLocation(typed(node));
          // JS is not checked by tsc: unresolved references cannot silently become an untyped identity API.
          if (/\.[cm]?js$/.test(context.filename) && !propertyName && ts.isInExpressionContext(typed(node)) && !symbol) report(node);
          if (!owner || !levelNumber(typeOf(node))) return;
          const resolved = symbol?.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
          if (resolved?.declarations?.some(declaration => declaration.getSourceFile().fileName.endsWith('/sim/level/level.ts')))
            report(node);
        },
        SpreadElement(node) {
          if (levelId(typeOf(node.argument))) report(node);
        },
        SwitchCase(node) {
          if (node.test && progress(node.parent.discriminant) && numeric(node.test)) report(node);
        },
        BinaryExpression(node) {
          if (
            ['===', '!==', '==', '!=', '>', '>=', '<', '<='].includes(node.operator) &&
            (((progress(node.left) || levelIdRead(typeOf(node.left))) && numeric(node.right)) ||
              ((progress(node.right) || levelIdRead(typeOf(node.right))) && numeric(node.left)))
          )
            report(node);
          if (
            ['+', '-', '*', '/', '%', '<<', '>>', '>>>', '&', '|', '^'].includes(node.operator) &&
            (position(node.left) || position(node.right))
          )
            report(node);
          if (node.operator === '+' && (barePrefix(node.left) || barePrefix(node.right))) report(node);
        },
        TemplateLiteral(node) {
          if (
            node.expressions.some(expression => position(expression)) &&
            node.parent?.type === 'BinaryExpression' &&
            ['===', '!==', '==', '!='].includes(node.parent.operator) &&
            ((node.parent.left === node && node.parent.right.type === 'Literal') ||
              (node.parent.right === node && node.parent.left.type === 'Literal'))
          )
            report(node);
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
});
