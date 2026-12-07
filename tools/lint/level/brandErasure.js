import { isCampaignOrder, missingTypeInfo } from './levelTypes.js';

export const campaignOrderRules = {
  'no-campaign-order-index': {
    meta: { type: 'problem', schema: [] },
    create(context) {
      const services = context.sourceCode.parserServices;
      const program = services?.program;
      if (!program) return missingTypeInfo(context);
      const checker = program.getTypeChecker();
      const typed = node => node && services.esTreeNodeToTSNodeMap.get(node);
      const isOrder = node => isCampaignOrder(typed(node) && checker.getTypeAtLocation(typed(node)));
      const report = node => context.report({ node, message: 'CampaignOrder may only be traversed by shared campaign helpers.' });
      return {
        CallExpression(node) {
          if (node.callee.type === 'MemberExpression' && isOrder(node.callee.object) &&
            ['indexOf', 'findIndex', 'lastIndexOf', 'slice'].includes(node.callee.property?.name)) report(node);
        },
        MemberExpression(node) {
          if (isOrder(node.object) && node.computed) report(node);
        },
      };
    },
  },
};
