import { weaponName } from '../data/weaponNames';
import type { GameEvent } from '../sim/world/types';
type Fetched = Extract<GameEvent, { type: 'corgi.fetched' }>;
/** One-line explanation shown with the first hand-over of a campaign (PO 12-17: "I do not know why this happens"). */
export const corgiFetchHint = 'Your corgi fetches supplies you need.';
const hintKey = (seed: number) => `minor-incident.corgi-fetch-hint.${seed}`;
/** HUD toast for a corgi hand-over: what the courier received and what it did for her. */
export function corgiFetchText(event: Pick<Fetched, 'kind' | 'item' | 'healed'>): string {
  const hp = event.healed ? ` (+${Math.round(event.healed)} HP)` : '';
  switch (event.kind) {
    case 'medkit':
      return `Corgi brought you a medkit${hp}`;
    case 'soda':
      return `Corgi brought you a soda${hp}`;
    case 'energy-drink':
      return 'Corgi brought you an energy drink (speed boost)';
    case 'throwable':
      return `Corgi brought you +1 ${event.item ? weaponName(event.item) : 'throwable'}`;
    default:
      return `Corgi brought you: ${event.item ? weaponName(event.item) : 'supplies'}`;
  }
}
/** The toast text, with the explanation line the first time in this campaign (remembered per campaign seed). */
export function corgiFetchToast(event: Pick<Fetched, 'kind' | 'item' | 'healed'>, seed: number | undefined, storage?: Storage): string {
  const line = corgiFetchText(event);
  if (seed === undefined) return line;
  try {
    storage ??= globalThis.localStorage;
    if (storage?.getItem(hintKey(seed))) return line;
    storage?.setItem(hintKey(seed), '1');
  } catch {
    /* Storage unavailable: show the hint every time rather than never. */
  }
  return `${line}\n${corgiFetchHint}`;
}
