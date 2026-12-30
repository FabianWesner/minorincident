/** The shapes of a face, in the order in which everybody hands on their weights. */
export const shapes = ['blinkL', 'blinkR', 'lookUp', 'lookDown', 'browUp', 'browDown', 'smile', 'open', 'closed', 'sneer', 'fear', 'press', 'bare', 'frown'] as const;
export type Shape = (typeof shapes)[number];
