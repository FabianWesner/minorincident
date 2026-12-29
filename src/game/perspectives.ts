import type { PerspectiveChoice, PerspectiveMode } from '../render/game/heroPose';

export const perspectiveKey = 'minor-incident.cameras.v1';
const modes: readonly PerspectiveMode[] = ['game', 'behind', 'eyes'];

/** The two extra cameras (from behind, through her eyes) are off until this browser opts in: `?cameras=1` turns them on for
 * good, `?cameras=0` off again. Undefined = off, and the game is the one without them. */
export function perspectiveChoice(params: URLSearchParams, storage?: Pick<Storage, 'getItem' | 'setItem'>): PerspectiveChoice | undefined {
  let mode: PerspectiveMode | undefined;
  try {
    const saved = JSON.parse(storage?.getItem(perspectiveKey) ?? 'null') as { mode?: PerspectiveMode } | null;
    if (saved) mode = modes.find(m => m === saved.mode) ?? 'game';
  } catch {
    /* An unreadable value means off. */
  }
  const save = (value: { mode: PerspectiveMode } | null) => {
    try {
      storage?.setItem(perspectiveKey, JSON.stringify(value));
    } catch {
      /* The choice lasts for this session. */
    }
  };
  const asked = params.get('cameras');
  if (asked === '1') save({ mode: (mode ??= 'game') });
  else if (asked === '0') {
    save(null);
    mode = undefined;
  }
  if (!mode) return undefined;
  return {
    mode,
    choose(next) {
      this.mode = next;
      save({ mode: next });
    },
  };
}
