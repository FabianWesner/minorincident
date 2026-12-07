import ts from 'typescript';
import { isLevelIdType, missingTypeInfo, ownerLevel } from './levelTypes.js';

export const folderPositionRules = {
    'no-level-folder-position': {
      meta: { type: 'problem', schema: [] },
      create: context => {
        const owner = ownerLevel(context.filename);
        const checkImport = node => {
            if (context.filename.replaceAll('\\', '/').includes('/src/levels/') &&
              !context.filename.replaceAll('\\', '/').endsWith('/src/levels/install.ts') &&
              /(?:^|\/)levelRegistry(?:\.js|\.ts)?$/.test(node.source.value))
              context.report({ node, message: 'Level folders cannot import levelRegistry; only src/levels/install.ts may install packages.' });
          };
        if (!owner) return { ImportDeclaration: checkImport };
        const services = context.sourceCode.parserServices;
        const program = services?.program;
        if (!program) return missingTypeInfo(context);
        const checker = program.getTypeChecker();
        const typed = node => node && services.esTreeNodeToTSNodeMap.get(node);
        const typeOf = node => typed(node) && checker.getTypeAtLocation(typed(node));
        return {
          ImportDeclaration: checkImport,
          CallExpression(node) {
            if (node.arguments.some(argument => argument.type === 'MemberExpression' && argument.property?.name === 'from' && isLevelIdType(typeOf(argument))))
              context.report({ node, message: 'A level folder cannot receive or compute another campaign level; use a declared handover or shared tooling.' });
            const type = typeOf(node);
            const parts = type?.isUnion?.() ? type.types.filter(part => !(part.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined))) : type ? [type] : [];
            if (parts.length && parts.every(part => part.isStringLiteral?.() && /^L\d+$/.test(part.value)) &&
              !parts.every(part => part.value.slice(1) === owner))
              context.report({ node, message: 'A level folder cannot compute another campaign level; receive it from shared tooling or a declared handover.' });
          },
          MemberExpression(node) {
            if (node.property?.name === 'length' && isLevelIdType(typeOf(node.object)))
              context.report({ node, message: 'A level folder cannot use campaign position or remaining-level counts.' });
            if (node.computed && ['levelIds', 'levelPackages'].includes(node.object.name) || node.property?.name === 'CampaignOrder')
              context.report({ node, message: 'Level folders must not read campaign order.' });
          },
          Identifier(node) {
            if (node.parent?.type === 'ImportSpecifier' || node.parent?.type === 'ImportClause' || node.parent?.type === 'ImportDeclaration') return;
            const symbol = checker.getSymbolAtLocation(typed(node));
            const resolved = symbol?.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
            if (['levelIds', 'levelPackages'].includes(resolved?.name))
              context.report({ node, message: 'Level folders must not read campaign order.' });
          },
          TSTypeReference(node) {
            const symbol = checker.getSymbolAtLocation(typed(node.typeName));
            const resolved = symbol?.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
            if (resolved?.name === 'CampaignOrder') context.report({ node, message: 'Level folders must not read campaign order.' });
          },
        };
      },
    }
};
