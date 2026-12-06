import ts from 'typescript';

const carries = (type, brand) => {
  const parts = type?.isUnion?.() ? type.types : type ? [type] : [];
  return parts.some(part => part.getProperties().some(property => property.declarations?.some(declaration =>
    declaration.getSourceFile().fileName.endsWith('/sim/level/level.ts') && ts.isPropertySignature(declaration) &&
    ts.isComputedPropertyName(declaration.name) && declaration.name.expression.getText() === brand)));
};

export const isLevelNumber = type => carries(type, 'levelNumberBrand');
export const isCampaignOrder = type => carries(type, 'levelOrderBrand');
export const isLevelIdType = type => {
  const parts = type?.isUnion?.() ? type.types : type ? [type] : [];
  return parts.length > 0 && parts.every(part => part.isStringLiteral?.() && /^L\d+$/.test(part.value));
};
export const levelIdValues = type => (type?.isUnion?.() ? type.types : type ? [type] : [])
  .filter(part => part.isStringLiteral?.() && /^L\d+$/.test(part.value))
  .map(part => part.value);
export const ownerLevel = (filename, includePrefix = false) => {
  const id = /(?:^|\/)(L(?:10|[1-9]))\//.exec(filename.replaceAll('\\', '/'))?.[1];
  return includePrefix ? id : id?.slice(1);
};
export const missingTypeInfo = context => ({ Program(node) {
  context.report({ node, message: 'Level identity rules require TypeScript type information.' });
} });
