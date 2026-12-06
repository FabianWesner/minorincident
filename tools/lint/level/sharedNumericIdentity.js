import path from 'node:path';
import ts from 'typescript';

export const sharedNumericIdentityRules = ({ repoRoot }) => ({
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
          if (element && (levelId(element) || levelObject(element) || parts(element).some(part => part.symbol?.name === 'MissionResult' && part.symbol.declarations?.some(declaration => declaration.getSourceFile().fileName.endsWith('/sim/missions/types.ts'))))) return true;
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
        const forbidden = value => typeof value === 'number' && !(owner && Math.abs(value - ownerPosition) <= 1);
        const numeric = node => forbidden(constant(node));
        const barePrefix = node => /^L$/i.test(String(constant(node)));
        const report = node => context.report({ node, message: 'Numeric or foreign level identity: use the registry type and the owning level, or a declared campaign entry.' });
        const own = node => {
          if (constant(node) === ownerId) return true;
          const ids = parts(typeOf(node));
          if (ids.length && ids.every(part => part.isStringLiteral?.() && part.value === ownerId)) return true;
          const type = typeOf(node), id = packageValue(type) && type.getProperty('id');
          const idType = id && checker.getTypeOfSymbolAtLocation(id, typed(node));
          return idType?.isStringLiteral?.() && idType.value === ownerId;
        };
        const contractSource = program.getSourceFile(path.resolve(repoRoot, 'src/sim/level/level.ts'));
        const contractModule = contractSource && checker.getSymbolAtLocation(contractSource);
        const packageSymbol = contractModule && checker.getExportsOfModule(contractModule).find(symbol => symbol.name === 'LevelPackage');
        let packageType = packageSymbol && checker.getDeclaredTypeOfSymbol(packageSymbol);
        const registrySource = program.getSourceFile(path.resolve(repoRoot, 'src/sim/level/levelRegistry.ts'));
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
        const ownerId = ids.find(id => id.slice(1) === owner);
        const ownerPosition = ids.indexOf(ownerId) + 1;
        return {
          CallExpression(node) {
            const result = typeOf(node), args = node.arguments;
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
          Identifier(node) {
            const propertyName = node.parent?.type === 'MemberExpression' && node.parent.property === node && !node.parent.computed;
            const symbol = checker.getSymbolAtLocation(typed(node));
            // JS is not checked by tsc: unresolved references cannot silently become an untyped identity API.
            if (/\.[cm]?js$/.test(context.filename) && !propertyName && ts.isInExpressionContext(typed(node)) && !symbol) report(node);
            if (!owner || !levelNumber(typeOf(node))) return;
            const resolved = symbol?.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
            if (resolved?.declarations?.some(declaration => declaration.getSourceFile().fileName.endsWith('/sim/level/level.ts'))) report(node);
          },
          SpreadElement(node) { if (levelId(typeOf(node.argument))) report(node); },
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
    }
});
