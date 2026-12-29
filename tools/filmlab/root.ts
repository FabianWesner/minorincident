// The folder of models and pictures outside git: MI_PIXAR, or its place on the Mini. serve.ts gives it to a page, which has no environment.
declare const MI_PIXAR: string | undefined;
export const pixar = typeof MI_PIXAR === 'string' ? MI_PIXAR : (globalThis.process?.env?.MI_PIXAR ?? '/Users/wesner/Workspace/mi-pixar');
