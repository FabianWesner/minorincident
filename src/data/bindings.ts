/** Physical KeyboardEvent.code / mouse button tokens, mirrored across all schemes. */
export const defaultBindings = {
  moveUp: ['KeyW'],
  moveDown: ['KeyS'],
  moveLeft: ['KeyA'],
  moveRight: ['KeyD'],
  aimUp: ['ArrowUp'],
  aimDown: ['ArrowDown'],
  aimLeft: ['ArrowLeft'],
  aimRight: ['ArrowRight'],
  left: ['Mouse0', 'KeyJ', 'Space'],
  right: ['KeyK'],
  selector: ['Mouse2', 'KeyL'],
  interact: ['Mouse1', 'KeyF', 'KeyE'],
  pause: ['Escape', 'KeyP'],
  /** Hold to walk; running is the default. */
  walk: ['KeyC', 'AltLeft', 'AltRight'],
  /** Cycle available display cameras without changing the control scheme. */
  cycleCamera: ['KeyV'],
} satisfies Record<string, string[]>;
export type Action = keyof typeof defaultBindings;
export type BindingMap = Record<Action, string[]>;
